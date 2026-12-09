import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import {
  AllowUnverified,
  CurrentPrincipal,
  OptionalAuth,
  RateLimit,
} from '../common/http/decorators.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import {
  ActiveStatusDto,
  CheckinCreateDto,
  CheckinListQueryDto,
} from './checkins.dto.js';
import { CheckInsService } from './checkins.service.js';

@Controller('v1')
export class CheckInsController {
  constructor(@Inject(CheckInsService) private readonly checkins: CheckInsService) {}

  @Post('checkins')
  @RateLimit({ limit: 10, windowSeconds: 3600 })
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: CheckinCreateDto,
  ) {
    return this.checkins.create(principal.userId, dto);
  }

  @Get('checkins/me')
  mine(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: CheckinListQueryDto,
  ) {
    return this.checkins.mine(principal.userId, query);
  }

  @OptionalAuth()
  @AllowUnverified()
  @Get('checkins/venue/:venueId')
  atVenue(
    @Param('venueId', UuidV7Pipe) venueId: string,
    @Req() request: Request,
  ) {
    return this.checkins.atVenue(request.principal?.userId ?? null, venueId);
  }

  @Delete('checkins/:checkinId')
  @HttpCode(204)
  async cancel(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('checkinId', UuidV7Pipe) checkinId: string,
  ): Promise<void> {
    await this.checkins.cancel(principal.userId, checkinId);
  }

  @Delete('checkins/:checkinId/history')
  @HttpCode(204)
  async deleteHistory(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('checkinId', UuidV7Pipe) checkinId: string,
  ): Promise<void> {
    await this.checkins.deleteHistory(principal.userId, checkinId);
  }

  @Put('me/active-status')
  setStatus(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ActiveStatusDto,
  ) {
    return this.checkins.setActiveStatus(principal.userId, dto);
  }

  @Get('me/active-status')
  myStatus(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.checkins.getActiveStatus(principal.userId, principal.userId);
  }

  @Delete('me/active-status')
  @HttpCode(204)
  async clearStatus(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    await this.checkins.clearActiveStatus(principal.userId);
  }

  @OptionalAuth()
  @AllowUnverified()
  @Get('users/:userId/active-status')
  status(
    @Param('userId', UuidV7Pipe) userId: string,
    @Req() request: Request,
  ) {
    return this.checkins.getActiveStatus(request.principal?.userId ?? null, userId);
  }
}
