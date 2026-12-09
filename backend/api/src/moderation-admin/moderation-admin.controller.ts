import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Errors } from '../common/app-error.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { StaffAuthGuard } from '../staff/staff-auth.guard.js';
import { requireStaff, type StaffPrincipal, type StaffRole } from '../staff/principal.js';
import {
  AppealResolveDto,
  CaseAssignDto,
  CaseDecisionDto,
  CaseNoteDto,
  CaseQueueQueryDto,
  EnforcementRevokeDto,
  FeatureFlagUpdateDto,
  PrivacyQueueQueryDto,
  PrivacyUpdateDto,
  ReportQueueQueryDto,
  TriageReportDto,
} from './moderation-admin.dto.js';
import { ModerationAdminService } from './moderation-admin.service.js';

function staff(request: Request): StaffPrincipal {
  return requireStaff(request);
}

function requireRole(current: StaffPrincipal, roles: readonly StaffRole[]): void {
  if (!roles.includes(current.role)) {
    throw Errors.forbidden('Your staff role cannot perform this action');
  }
}

@UseGuards(StaffAuthGuard)
@Controller('v1/admin')
export class ModerationAdminController {
  constructor(@Inject(ModerationAdminService) private readonly moderation: ModerationAdminService) {}

  @Get('reports')
  reports(@Query() query: ReportQueueQueryDto, @Req() request: Request) {
    requireRole(staff(request), ['support', 'moderator', 'admin']);
    return this.moderation.listReports(query);
  }

  @Post('reports/:reportId/triage')
  @HttpCode(201)
  triage(
    @Req() request: Request,
    @Param('reportId', UuidV7Pipe) reportId: string,
    @Body() dto: TriageReportDto,
  ) {
    const current = staff(request);
    requireRole(current, ['moderator', 'admin']);
    return this.moderation.triage(current.staffId, reportId, dto);
  }

  @Get('cases')
  cases(@Query() query: CaseQueueQueryDto, @Req() request: Request) {
    requireRole(staff(request), ['support', 'moderator', 'admin']);
    return this.moderation.listCases(query);
  }

  @Get('cases/:caseId')
  caseDetail(@Req() request: Request, @Param('caseId', UuidV7Pipe) caseId: string) {
    requireRole(staff(request), ['support', 'moderator', 'admin']);
    return this.moderation.caseDetail(caseId);
  }

  @Post('cases/:caseId/assign')
  assign(
    @Req() request: Request,
    @Param('caseId', UuidV7Pipe) caseId: string,
    @Body() dto: CaseAssignDto,
  ) {
    const current = staff(request);
    requireRole(current, ['moderator', 'admin']);
    return this.moderation.assign(current.staffId, caseId, dto);
  }

  @Post('cases/:caseId/notes')
  @HttpCode(201)
  note(
    @Req() request: Request,
    @Param('caseId', UuidV7Pipe) caseId: string,
    @Body() dto: CaseNoteDto,
  ) {
    const current = staff(request);
    requireRole(current, ['moderator', 'admin']);
    return this.moderation.addNote(current.staffId, caseId, dto);
  }

  @Post('cases/:caseId/decision')
  @HttpCode(201)
  decide(
    @Req() request: Request,
    @Param('caseId', UuidV7Pipe) caseId: string,
    @Body() dto: CaseDecisionDto,
  ) {
    const current = staff(request);
    requireRole(current, ['moderator', 'admin']);
    return this.moderation.decide(current.staffId, caseId, dto);
  }

  @Post('enforcements/:enforcementId/revoke')
  revoke(
    @Req() request: Request,
    @Param('enforcementId', UuidV7Pipe) enforcementId: string,
    @Body() dto: EnforcementRevokeDto,
  ) {
    const current = staff(request);
    requireRole(current, ['admin']);
    return this.moderation.revokeEnforcement(current.staffId, enforcementId, dto.reason);
  }

  @Get('appeals')
  appeals(@Query('state') state: string | undefined, @Req() request: Request) {
    requireRole(staff(request), ['support', 'moderator', 'admin']);
    return this.moderation.listAppeals(state);
  }

  @Post('appeals/:appealId/resolve')
  @HttpCode(200)
  resolveAppeal(
    @Req() request: Request,
    @Param('appealId', UuidV7Pipe) appealId: string,
    @Body() dto: AppealResolveDto,
  ) {
    const current = staff(request);
    requireRole(current, ['moderator', 'admin']);
    return this.moderation.resolveAppeal(
      current.staffId,
      appealId,
      dto.state,
      dto.note,
    );
  }

  @Get('privacy-requests')
  privacy(@Query() query: PrivacyQueueQueryDto, @Req() request: Request) {
    requireRole(staff(request), ['support', 'admin']);
    return this.moderation.privacyQueue(query);
  }

  @Post('privacy-requests/:requestId')
  @HttpCode(200)
  updatePrivacy(
    @Req() request: Request,
    @Param('requestId', UuidV7Pipe) requestId: string,
    @Body() dto: PrivacyUpdateDto,
  ) {
    const current = staff(request);
    requireRole(current, ['support', 'admin']);
    return this.moderation.updatePrivacy(current.staffId, requestId, dto);
  }

  @Get('feature-flags')
  flags(@Req() request: Request) {
    requireRole(staff(request), ['support', 'moderator', 'admin']);
    return this.moderation.listFeatureFlags();
  }

  @Patch('feature-flags/:key')
  updateFlag(
    @Req() request: Request,
    @Param('key') key: string,
    @Body() dto: FeatureFlagUpdateDto,
  ) {
    const current = staff(request);
    requireRole(current, ['admin']);
    return this.moderation.updateFeatureFlag(current.staffId, key, dto);
  }
}
