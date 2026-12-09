import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const REPORT_STATUSES = ['open', 'triaged', 'resolved', 'dismissed'] as const;
export const CASE_STATES = [
  'open',
  'investigating',
  'awaiting_information',
  'resolved',
  'closed',
] as const;
export const DECISIONS = [
  'no_action',
  'remove_content',
  'warn',
  'restrict',
  'suspend',
  'ban',
  'reinstate',
] as const;
export const ENFORCEMENT_KINDS = [
  'warning',
  'content_removal',
  'restriction',
  'suspension',
  'ban',
] as const;

export class ReportQueueQueryDto {
  @IsOptional()
  @IsIn(REPORT_STATUSES)
  status?: (typeof REPORT_STATUSES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(40)
  target_type?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CaseQueueQueryDto {
  @IsOptional()
  @IsIn(CASE_STATES)
  state?: (typeof CASE_STATES)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  priority?: number;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class TriageReportDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  priority?: number;

  @IsOptional()
  @IsUUID()
  subject_user_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  summary?: string;
}

export class CaseNoteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;
}

export class CaseAssignDto {
  @IsOptional()
  @IsUUID()
  staff_id?: string;
}

export class CaseDecisionDto {
  @IsIn(DECISIONS)
  decision!: (typeof DECISIONS)[number];

  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  reason!: string;

  @IsOptional()
  @IsUUID()
  target_user_id?: string;

  @IsOptional()
  @IsIn([
    'user',
    'profile',
    'post',
    'comment',
    'message',
    'moment',
    'club',
    'crew',
    'event',
    'venue',
    'professional',
    'booking_review',
  ])
  content_target_type?: string;

  @IsOptional()
  @IsUUID()
  content_target_id?: string;

  @IsOptional()
  @IsIn(['account', 'messaging', 'content', 'events', 'professional'])
  scope?: string;

  @IsOptional()
  @IsDateString()
  ends_at?: string;

  @IsOptional()
  @IsBoolean()
  notify?: boolean;
}

export class EnforcementRevokeDto {
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  reason!: string;
}

export class AppealResolveDto {
  @IsIn(['granted', 'denied'])
  state!: 'granted' | 'denied';

  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  note!: string;
}

export class PrivacyQueueQueryDto {
  @IsOptional()
  @IsIn(['open', 'verifying', 'in_progress', 'resolved', 'rejected'])
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class PrivacyUpdateDto {
  @IsIn(['verifying', 'in_progress', 'resolved', 'rejected'])
  status!: 'verifying' | 'in_progress' | 'resolved' | 'rejected';

  @IsOptional()
  @IsUUID()
  assigned_staff_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  resolution?: string;
}

export class FeatureFlagUpdateDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  rollout_percent?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  owner?: string;
}

export class BulkFeatureFlagDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => FeatureFlagItemDto)
  flags!: FeatureFlagItemDto[];
}

export class FeatureFlagItemDto {
  @Matches(/^[a-z0-9]+(\.[a-z0-9_]+)+$/)
  key!: string;

  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  rollout_percent?: number;
}
