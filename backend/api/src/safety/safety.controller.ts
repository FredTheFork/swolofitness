import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import {
  AllowRestricted,
  CurrentPrincipal,
  Public,
  RateLimit,
} from '../common/http/decorators.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import {
  AppealCreateDto,
  PrivacyRequestCreateDto,
  PublicPrivacyRequestCreateDto,
  REPORT_REASONS,
  REPORT_TARGET_TYPES,
  ReportCreateDto,
  SafetyShareCreateDto,
  TrustedContactCreateDto,
} from './safety.dto.js';
import { SafetyService } from './safety.service.js';

@Controller('v1')
export class SafetyController {
  constructor(@Inject(SafetyService) private readonly safety: SafetyService) {}

  @Post('reports')
  @RateLimit({ limit: 20, windowSeconds: 3600 })
  report(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ReportCreateDto,
  ) {
    return this.safety.report(
      principal.userId,
      dto.target_type,
      dto.target_id,
      dto.reason,
      dto.detail,
    );
  }

  /** The canonical list every report surface renders. Static route: declare it before :reportId. */
  @Get('reports/reasons')
  reasons() {
    return { reasons: REPORT_REASONS, target_types: REPORT_TARGET_TYPES };
  }

  @Get('reports/:reportId')
  get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('reportId', UuidV7Pipe) reportId: string,
  ) {
    return this.safety.get(principal.userId, reportId);
  }

  @Get('safety/trusted-contacts')
  contacts(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.safety.trustedContacts(principal.userId);
  }

  @Post('safety/trusted-contacts')
  @HttpCode(201)
  @RateLimit({ limit: 20, windowSeconds: 3600 })
  addContact(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: TrustedContactCreateDto,
  ) {
    return this.safety.createTrustedContact(principal.userId, dto);
  }

  @Delete('safety/trusted-contacts/:contactId')
  @HttpCode(204)
  async deleteContact(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('contactId', UuidV7Pipe) contactId: string,
  ): Promise<void> {
    await this.safety.deleteTrustedContact(principal.userId, contactId);
  }

  @Get('events/:eventId/safety-share')
  safetyShare(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ) {
    return this.safety.eventSafetyShare(principal.userId, eventId);
  }

  @Post('events/:eventId/safety-share')
  @HttpCode(201)
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  shareEvent(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: SafetyShareCreateDto,
  ) {
    return this.safety.shareEventSafety(
      principal.userId,
      eventId,
      dto.trusted_contact_id,
    );
  }

  @Delete('events/:eventId/safety-share')
  @HttpCode(204)
  async revokeShare(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ): Promise<void> {
    await this.safety.revokeEventSafety(principal.userId, eventId);
  }

  @AllowRestricted()
  @Get('appeals')
  appeals(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.safety.appeals(principal.userId);
  }

  @AllowRestricted()
  @Post('appeals')
  @HttpCode(201)
  @RateLimit({ limit: 5, windowSeconds: 86_400 })
  createAppeal(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: AppealCreateDto,
  ) {
    return this.safety.createAppeal(principal.userId, dto.decision_id, dto.body);
  }

  @Get('privacy/requests')
  privacyRequests(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.safety.privacyRequests(principal.userId);
  }

  @Post('privacy/requests')
  @HttpCode(202)
  @RateLimit({ limit: 10, windowSeconds: 86_400 })
  createPrivacyRequest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: PrivacyRequestCreateDto,
  ) {
    return this.safety.createPrivacyRequest(principal.userId, {
      kind: dto.kind,
      body: dto.body,
    });
  }

  @Public()
  @Post('privacy/requests/public')
  @HttpCode(202)
  @RateLimit({ limit: 5, windowSeconds: 3600 })
  createPublicPrivacyRequest(@Body() dto: PublicPrivacyRequestCreateDto) {
    return this.safety.createPrivacyRequest(null, {
      kind: dto.kind,
      body: dto.body,
      contactEmail: dto.contact_email,
    });
  }
}
