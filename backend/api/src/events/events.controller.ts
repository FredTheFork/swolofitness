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
  Query,
  Req,
  UseInterceptors,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AppConfig } from '@swolo/platform';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import {
  AllowUnverified,
  CurrentPrincipal,
  OptionalAuth,
  RateLimit,
} from '../common/http/decorators.js';
import { IdempotencyInterceptor } from '../common/http/idempotency.interceptor.js';
import { requestOrigin } from '../common/http/origin.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { APP_CONFIG } from '../tokens.js';
import {
  EventAlbumCreateDto,
  EventAlbumItemDto,
  EventAttendanceDto,
  EventBatchQueryDto,
  EventCancelDto,
  EventCreateDto,
  EventFeedbackDto,
  EventInvitationDto,
  EventRecapDto,
  EventReportDto,
  EventRsvpDto,
  EventSearchQueryDto,
  EventSeriesCreateDto,
  EventSeriesUpdateDto,
  EventUpdateDto,
  ParticipantVisibilityDto,
} from './dto.js';
import { EventsService } from './events.service.js';

@Controller('v1/events')
export class EventsController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly events: EventsService,
  ) {}

  @OptionalAuth()
  @AllowUnverified()
  @RateLimit({ limit: 60, windowSeconds: 60 })
  @Get()
  search(@Query() query: EventSearchQueryDto, @Req() request: Request) {
    return this.events.search(
      request.principal?.userId ?? null,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Post()
  @UseInterceptors(IdempotencyInterceptor)
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: EventCreateDto,
    @Req() request: Request,
  ) {
    return this.events.create(principal.userId, dto, requestOrigin(request, this.config));
  }

  @Post('series')
  @UseInterceptors(IdempotencyInterceptor)
  @RateLimit({ limit: 10, windowSeconds: 3600 })
  createSeries(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: EventSeriesCreateDto,
    @Req() request: Request,
  ) {
    return this.events.createSeries(principal.userId, dto, requestOrigin(request, this.config));
  }

  @Post('by-ids')
  batch(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: EventBatchQueryDto,
    @Req() request: Request,
  ) {
    return this.events.batch(principal.userId, dto.ids, requestOrigin(request, this.config));
  }

  @Get('series/:seriesId')
  series(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('seriesId', UuidV7Pipe) seriesId: string,
    @Req() request: Request,
  ) {
    return this.events.seriesDetail(
      principal.userId,
      seriesId,
      requestOrigin(request, this.config),
    );
  }

  @Patch('series/:seriesId')
  updateSeries(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('seriesId', UuidV7Pipe) seriesId: string,
    @Body() dto: EventSeriesUpdateDto,
    @Req() request: Request,
  ) {
    return this.events.updateSeries(
      principal.userId,
      seriesId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Post('series/:seriesId/cancel')
  @HttpCode(204)
  async cancelSeries(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('seriesId', UuidV7Pipe) seriesId: string,
    @Body() dto: EventCancelDto,
  ): Promise<void> {
    const detail = await this.events.seriesDetail(principal.userId, seriesId, '');
    const now = Date.now();
    const future = (detail.instances as { id: string; status: string; starts_at: string }[]).find(
      (instance) => instance.status === 'published' && Date.parse(instance.starts_at) >= now,
    );
    if (!future) return;
    await this.events.cancel(principal.userId, future.id, {
      scope: 'series',
      reason: dto.reason,
    });
  }

  @OptionalAuth()
  @AllowUnverified()
  @Get(':eventId')
  detail(@Param('eventId', UuidV7Pipe) eventId: string, @Req() request: Request) {
    return this.events.detail(
      eventId,
      request.principal?.userId ?? null,
      requestOrigin(request, this.config),
    );
  }

  @Patch(':eventId')
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: EventUpdateDto,
    @Req() request: Request,
  ) {
    return this.events.update(
      principal.userId,
      eventId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Post(':eventId/rsvp')
  rsvp(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: EventRsvpDto,
  ) {
    return this.events.rsvp(
      principal.userId,
      eventId,
      dto,
    );
  }

  @Post(':eventId/rsvp/:userId/accept')
  @HttpCode(204)
  async acceptRequest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.events.respondToRequest(principal.userId, eventId, userId, true);
  }

  @Post(':eventId/rsvp/:userId/reject')
  @HttpCode(204)
  async rejectRequest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.events.respondToRequest(principal.userId, eventId, userId, false);
  }

  @Delete(':eventId/rsvp')
  @HttpCode(204)
  async withdraw(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ): Promise<void> {
    await this.events.withdraw(principal.userId, eventId);
  }

  @Post(':eventId/waitlist')
  joinWaitlist(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ) {
    return this.events.joinWaitlist(principal.userId, eventId);
  }

  @Delete(':eventId/waitlist')
  @HttpCode(204)
  async leaveWaitlist(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ): Promise<void> {
    await this.events.leaveWaitlist(principal.userId, eventId);
  }

  @Post(':eventId/cancel')
  @HttpCode(204)
  async cancel(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: EventCancelDto,
  ): Promise<void> {
    await this.events.cancel(principal.userId, eventId, dto);
  }

  @Post(':eventId/attendance')
  recordAttendance(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: EventAttendanceDto,
  ) {
    return this.events.recordAttendance(
      principal.userId,
      eventId,
      dto,
    );
  }

  @Post(':eventId/attendance/confirm')
  confirmAttendance(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ) {
    return this.events.confirmAttendance(principal.userId, eventId);
  }

  @Get(':eventId/attendance')
  attendance(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Req() request: Request,
  ) {
    return this.events.attendance(
      principal.userId,
      eventId,
      requestOrigin(request, this.config),
    );
  }

  @Get(':eventId/participants')
  participants(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Query() query: { cursor?: string; limit?: number },
    @Req() request: Request,
  ) {
    return this.events.participants(
      principal.userId,
      eventId,
      requestOrigin(request, this.config),
      query,
    );
  }

  @Patch(':eventId/visibility')
  @HttpCode(204)
  async visibility(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: ParticipantVisibilityDto,
  ): Promise<void> {
    await this.events.setVisibility(principal.userId, eventId, dto);
  }

  @Post(':eventId/recap')
  recap(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: EventRecapDto,
    @Req() request: Request,
  ) {
    return this.events.setRecap(
      principal.userId,
      eventId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Get(':eventId/albums')
  albums(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ) {
    return this.events.albums(principal.userId, eventId);
  }

  @Post(':eventId/albums')
  createAlbum(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: EventAlbumCreateDto,
  ) {
    return this.events.createAlbum(principal.userId, eventId, dto);
  }

  @Post(':eventId/albums/:albumId/items')
  addAlbumItem(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Param('albumId', UuidV7Pipe) albumId: string,
    @Body() dto: EventAlbumItemDto,
  ) {
    return this.events.addAlbumItem(principal.userId, eventId, albumId, dto);
  }

  @Post(':eventId/feedback')
  feedback(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: EventFeedbackDto,
  ) {
    return this.events.feedback(principal.userId, eventId, dto);
  }

  @Get(':eventId/feedback')
  feedbackSummary(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ) {
    return this.events.feedbackSummary(principal.userId, eventId);
  }

  @Get(':eventId/changes')
  changes(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ) {
    return this.events.changes(principal.userId, eventId);
  }

  @Post(':eventId/report')
  @HttpCode(202)
  async report(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: EventReportDto,
  ): Promise<void> {
    await this.events.report(principal.userId, eventId, dto);
  }

  @Post(':eventId/invitations')
  @HttpCode(204)
  async invite(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Body() dto: EventInvitationDto,
  ): Promise<void> {
    await this.events.invite(principal.userId, eventId, dto.invitee_id);
  }

  @Post(':eventId/invitations/accept')
  @HttpCode(204)
  async acceptInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ): Promise<void> {
    await this.events.respondToInvitation(principal.userId, eventId, true);
  }

  @Post(':eventId/invitations/decline')
  @HttpCode(204)
  async declineInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
  ): Promise<void> {
    await this.events.respondToInvitation(principal.userId, eventId, false);
  }

  @Get(':eventId/suggestions')
  suggestions(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Req() request: Request,
  ) {
    return this.events.suggestions(
      principal.userId,
      eventId,
      requestOrigin(request, this.config),
    );
  }
}
