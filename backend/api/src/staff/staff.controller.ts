import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AppConfig } from '@swolo/platform';
import { RateLimit } from '../common/http/decorators.js';
import { requestOrigin } from '../common/http/origin.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { APP_CONFIG } from '../tokens.js';
import { VenueClaimListQueryDto } from '../venues/dto.js';
import { VenuesService } from '../venues/venues.service.js';
import {
  AdminVenueMergeDto,
  AdminVenueVerificationDto,
  ClaimDecisionDto,
  StaffLoginDto,
  StaffMfaActivateDto,
  StaffMfaEnrolDto,
} from './dto.js';
import { StaffAuthGuard } from './staff-auth.guard.js';
import { StaffAuthService } from './staff-auth.service.js';
import { requireStaff, type StaffPrincipal } from './principal.js';

function currentStaff(request: Request): StaffPrincipal {
  return requireStaff(request);
}

@Controller('v1/admin/auth')
export class StaffAuthController {
  constructor(private readonly auth: StaffAuthService) {}

  @Post('login')
  @HttpCode(200)
  @RateLimit({ limit: 10, windowSeconds: 900 })
  login(@Body() dto: StaffLoginDto, @Req() request: Request) {
    return this.auth.login(dto, request);
  }

  /**
   * Enrolment is a password-authenticated action, not a session action, so a
   * staff account created without an authenticator can still bootstrap one.
   * The password is re-checked and the route is rate limited.
   */
  @Post('mfa/enrol')
  @HttpCode(201)
  @RateLimit({ limit: 5, windowSeconds: 900 })
  enrolMfa(@Body() dto: StaffMfaEnrolDto, @Req() request: Request) {
    return this.auth.enrolMfa(dto, request);
  }

  @Post('mfa/activate')
  @HttpCode(200)
  @RateLimit({ limit: 10, windowSeconds: 900 })
  activateMfa(@Body() dto: StaffMfaActivateDto) {
    return this.auth.activateMfa(dto);
  }

  @UseGuards(StaffAuthGuard)
  @Get('mfa')
  mfaStatus(@Req() request: Request) {
    return this.auth.mfaStatus(currentStaff(request));
  }

  @UseGuards(StaffAuthGuard)
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request): Promise<void> {
    await this.auth.logout(currentStaff(request));
  }

  @UseGuards(StaffAuthGuard)
  @Get('me')
  me(@Req() request: Request) {
    return this.auth.me(currentStaff(request));
  }
}

@UseGuards(StaffAuthGuard)
@Controller('v1/admin')
export class StaffVenuesController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly venues: VenuesService,
  ) {}

  @Get('venue-claims')
  claims(@Query() query: VenueClaimListQueryDto, @Req() request: Request) {
    return this.venues.listClaims(query, requestOrigin(request, this.config));
  }

  @Post('venue-claims/:claimId/decision')
  decide(
    @Req() request: Request,
    @Param('claimId', UuidV7Pipe) claimId: string,
    @Body() dto: ClaimDecisionDto,
  ) {
    const staff = currentStaff(request);
    return this.venues.decideClaim(staff.staffId, claimId, dto.decision, dto.note);
  }

  @Get('venues/duplicates')
  duplicates() {
    return this.venues.duplicateCandidates();
  }

  @Post('venues/:venueId/verification')
  verify(
    @Req() request: Request,
    @Param('venueId', UuidV7Pipe) venueId: string,
    @Body() dto: AdminVenueVerificationDto,
  ) {
    const staff = currentStaff(request);
    return this.venues.setVerification(staff.staffId, venueId, dto);
  }

  @Post('venues/merge')
  merge(@Req() request: Request, @Body() dto: AdminVenueMergeDto) {
    const staff = currentStaff(request);
    return this.venues.mergeVenues(staff.staffId, dto);
  }
}
