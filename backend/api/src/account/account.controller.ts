import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseInterceptors,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AppConfig } from '@swolo/platform';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import {
  AllowUnverified,
  CurrentPrincipal,
  RateLimit,
} from '../common/http/decorators.js';
import { IdempotencyInterceptor } from '../common/http/idempotency.interceptor.js';
import { requestOrigin } from '../common/http/origin.js';
import { APP_CONFIG } from '../tokens.js';
import { AuthService } from '../auth/auth.service.js';
import {
  ConsentDto,
  EmailChangeDto,
  UpdateMeDto,
} from '../auth/dto.js';
import { AccountDeletionDto } from './account-deletion.dto.js';
import { AccountService } from './account.service.js';

@Controller('v1/me')
export class AccountController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly account: AccountService,
    private readonly auth: AuthService,
  ) {}

  @AllowUnverified()
  @Get()
  me(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Req() request: Request) {
    return this.account.me(principal.userId, requestOrigin(request, this.config));
  }

  @Patch()
  async updateMe(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: UpdateMeDto,
  ) {
    await this.account.updateMe(principal.userId, dto);
    return this.account.me(principal.userId);
  }

  @Patch('email')
  @HttpCode(202)
  async updateEmail(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: EmailChangeDto,
  ): Promise<void> {
    await this.auth.requestEmailChange(principal.userId, dto);
  }

  @AllowUnverified()
  @Get('sessions')
  sessions(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.account.sessions(principal.userId, principal.sessionId);
  }

  @AllowUnverified()
  @Delete('sessions/:sessionId')
  @HttpCode(204)
  async revoke(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('sessionId') sessionId: string,
  ): Promise<void> {
    await this.account.revokeSession(principal.userId, sessionId);
  }

  @AllowUnverified()
  @Delete('devices/:deviceId')
  @HttpCode(204)
  async removeDevice(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('deviceId') deviceId: string,
  ): Promise<void> {
    await this.account.removeDevice(principal.userId, deviceId);
  }

  @AllowUnverified()
  @Post('deactivate')
  @HttpCode(204)
  async deactivate(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    await this.account.deactivate(principal.userId);
  }

  @AllowUnverified()
  @Post('delete')
  @HttpCode(202)
  @RateLimit({ limit: 5, windowSeconds: 3600 })
  @UseInterceptors(IdempotencyInterceptor)
  deleteAccount(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: AccountDeletionDto,
  ) {
    return this.account.deleteAccount(principal.userId, dto);
  }

  @AllowUnverified()
  @Post('export')
  @HttpCode(202)
  @RateLimit({ limit: 3, windowSeconds: 3600 })
  @UseInterceptors(IdempotencyInterceptor)
  requestExport(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.account.requestExport(principal.userId);
  }

  @AllowUnverified()
  @Get('export/:exportId')
  getExport(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('exportId') exportId: string,
  ) {
    return this.account.getExport(principal.userId, exportId);
  }

  @AllowUnverified()
  @Get('consents')
  async getConsents(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    const rows = await this.account.consents(principal.userId);
    return {
      data: rows.map((row) => ({
        consent_type: row.consent_type,
        version: row.version,
        granted: row.granted,
        recorded_at: row.recorded_at.toISOString(),
      })),
    };
  }

  @AllowUnverified()
  @Put('consents')
  async setConsent(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ConsentDto,
  ) {
    const rows = await this.auth.setConsent(principal.userId, dto);
    return {
      data: rows.map((row) => ({
        consent_type: row.consent_type,
        version: row.version,
        granted: row.granted,
        recorded_at: row.recorded_at.toISOString(),
      })),
    };
  }
}
