import {
  Body,
  Controller,
  Get,
  Inject,
  Put,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  ValidateNested,
} from 'class-validator';
import { Database } from '@swolo/platform';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { CurrentPrincipal } from '../common/http/decorators.js';
import { AuditService } from '../common/audit/audit.service.js';
import { Errors } from '../common/app-error.js';

const CATEGORIES = [
  'social',
  'communities',
  'events',
  'messages',
  'trainers',
  'marketing',
  'safety',
  'matching',
] as const;

class CategoryPreferenceDto {
  @IsIn(CATEGORIES)
  category!: (typeof CATEGORIES)[number];

  @IsBoolean()
  push!: boolean;

  @IsBoolean()
  email!: boolean;

  @IsBoolean()
  in_app!: boolean;

  @IsOptional()
  @IsIn(['instant', 'daily', 'weekly'])
  frequency?: 'instant' | 'daily' | 'weekly';
}

class QuietHoursDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/)
  start_local_time?: string;

  @IsOptional()
  @IsString()
  @Matches(/^([01][0-9]|2[0-3]):[0-5][0-9]$/)
  end_local_time?: string;

  @IsString()
  timezone!: string;
}

class NotificationPreferencesDto {
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => CategoryPreferenceDto)
  categories!: CategoryPreferenceDto[];

  @ValidateNested()
  @Type(() => QuietHoursDto)
  quiet_hours!: QuietHoursDto;

  @IsOptional()
  @IsBoolean()
  push_preview?: boolean;
}

@Controller('v1/notifications')
export class NotificationPreferencesController {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  @Get('preferences')
  async get(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.read(principal.userId);
  }

  @Put('preferences')
  async set(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: NotificationPreferencesDto,
  ) {
    const seen = new Set<string>();
    for (const item of dto.categories) {
      if (seen.has(item.category)) {
        throw Errors.validation([
          { field: 'categories', code: 'duplicate', message: `contains ${item.category} twice` },
        ]);
      }
      seen.add(item.category);
    }
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: dto.quiet_hours.timezone }).format(new Date());
    } catch {
      throw Errors.validation([
        { field: 'quiet_hours.timezone', code: 'invalid_value', message: 'must be an IANA time zone' },
      ]);
    }
    if (
      dto.quiet_hours.enabled &&
      dto.quiet_hours.start_local_time &&
      dto.quiet_hours.start_local_time === dto.quiet_hours.end_local_time
    ) {
      throw Errors.validation([
        {
          field: 'quiet_hours',
          code: 'invalid_value',
          message: 'must start and end at different times',
        },
      ]);
    }

    await this.database.transaction(async (client) => {
      await client.query('DELETE FROM notification_preference WHERE user_id = $1', [
        principal.userId,
      ]);
      for (const item of dto.categories) {
        await client.query(
          `INSERT INTO notification_preference
             (user_id, category, push_enabled, email_enabled, in_app_enabled,
              quiet_hours_start, quiet_hours_end, timezone, push_preview, frequency)
           VALUES ($1, $2, $3, $4, $5, $6::time, $7::time, $8, $9, $10)`,
          [
            principal.userId,
            item.category,
            item.push,
            item.email,
            item.in_app,
            dto.quiet_hours.enabled ? (dto.quiet_hours.start_local_time ?? null) : null,
            dto.quiet_hours.enabled ? (dto.quiet_hours.end_local_time ?? null) : null,
            dto.quiet_hours.timezone,
            dto.push_preview ?? true,
            item.frequency ?? 'instant',
          ],
        );
      }
    });
    await this.audit.record({
      actorType: 'member',
      actorId: principal.userId,
      action: 'notifications.preferences_updated',
      targetType: 'notification_preference',
      targetId: principal.userId,
      after: dto,
    });
    return this.read(principal.userId);
  }

  private async read(userId: string) {
    const result = await this.database.query<{
      category: string;
      push_enabled: boolean;
      email_enabled: boolean;
      in_app_enabled: boolean;
      quiet_start: string | null;
      quiet_end: string | null;
      timezone: string;
      push_preview: boolean;
      frequency: string;
    }>(
      `SELECT category, push_enabled, email_enabled, in_app_enabled,
              to_char(quiet_hours_start, 'HH24:MI') AS quiet_start,
              to_char(quiet_hours_end, 'HH24:MI') AS quiet_end,
              timezone, push_preview, frequency
         FROM notification_preference
        WHERE user_id = $1
        ORDER BY category`,
      [userId],
    );
    const first = result.rows[0];
    return {
      categories: result.rows.map((row) => ({
        category: row.category,
        push: row.push_enabled,
        email: row.email_enabled,
        in_app: row.in_app_enabled,
        frequency: row.frequency,
      })),
      quiet_hours: {
        enabled: Boolean(first?.quiet_start || first?.quiet_end),
        start_local_time: first?.quiet_start ?? '22:00',
        end_local_time: first?.quiet_end ?? '07:00',
        timezone: first?.timezone ?? 'UTC',
      },
      push_preview: first?.push_preview ?? true,
    };
  }
}
