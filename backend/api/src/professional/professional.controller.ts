import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseInterceptors,
} from '@nestjs/common';
import type { Request } from 'express';
import { Inject } from '@nestjs/common';
import type { AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../tokens.js';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { CurrentPrincipal, Idempotent, RateLimit } from '../common/http/decorators.js';
import { IdempotencyInterceptor } from '../common/http/idempotency.interceptor.js';
import { requestOrigin } from '../common/http/origin.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import {
  AttendanceDto,
  AvailabilityExceptionDto,
  AvailabilityQueryDto,
  AvailabilityReplaceDto,
  BookingCreateDto,
  BookingQueryDto,
  BookingRescheduleDto,
  BookingReviewDto,
  PageQueryDto,
  PhotoAttachDto,
  ProfessionalApplicationDto,
  ProfessionalProfileUpdateDto,
  ProfessionalSearchQueryDto,
  ProfessionalServiceCreateDto,
  ProfessionalServiceUpdateDto,
  QualificationInputDto,
  ReasonDto,
  SessionCreateDto,
  SessionQueryDto,
} from './dto.js';
import { ProfessionalService } from './professional.service.js';

function platform(request: Request): string | undefined {
  const value = request.header('x-client-platform');
  return value === 'ios' || value === 'android' ? value : undefined;
}

@Controller('v1')
export class ProfessionalController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly professional: ProfessionalService,
  ) {}

  @Post('professional/apply')
  @HttpCode(202)
  @Idempotent()
  @RateLimit({ limit: 5, windowSeconds: 86_400 })
  @UseInterceptors(IdempotencyInterceptor)
  apply(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ProfessionalApplicationDto,
    @Req() request: Request,
  ) {
    return this.professional.apply(principal.userId, dto, requestOrigin(request, this.config));
  }

  @Get('professional/me')
  getMine(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Req() request: Request) {
    return this.professional.getMine(principal.userId, requestOrigin(request, this.config));
  }

  @Patch('professional/me')
  updateMine(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ProfessionalProfileUpdateDto,
    @Req() request: Request,
  ) {
    return this.professional.updateProfile(
      principal.userId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Post('professional/me/photos')
  @HttpCode(201)
  addPhoto(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: PhotoAttachDto,
    @Req() request: Request,
  ) {
    return this.professional.addPhoto(
      principal.userId,
      dto.media_id,
      requestOrigin(request, this.config),
    );
  }

  @Delete('professional/me/photos/:photoId')
  @HttpCode(204)
  removePhoto(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('photoId', UuidV7Pipe) photoId: string,
  ) {
    return this.professional.removePhoto(principal.userId, photoId);
  }

  @Post('professional/qualifications')
  @HttpCode(201)
  submitQualification(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: QualificationInputDto,
  ) {
    return this.professional.submitQualification(principal.userId, dto);
  }

  @Get('professional/services')
  listMyServices(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Req() request: Request,
  ) {
    return this.professional.listMyServices(
      principal.userId,
      requestOrigin(request, this.config),
      platform(request),
    );
  }

  @Post('professional/services')
  @HttpCode(201)
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  createService(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ProfessionalServiceCreateDto,
    @Req() request: Request,
  ) {
    return this.professional.createService(
      principal.userId,
      dto,
      requestOrigin(request, this.config),
      platform(request),
    );
  }

  @Patch('professional/services/:serviceId')
  updateService(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('serviceId', UuidV7Pipe) serviceId: string,
    @Body() dto: ProfessionalServiceUpdateDto,
    @Req() request: Request,
  ) {
    return this.professional.updateService(
      principal.userId,
      serviceId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Delete('professional/services/:serviceId')
  @HttpCode(204)
  deleteService(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('serviceId', UuidV7Pipe) serviceId: string,
  ) {
    return this.professional.deleteService(principal.userId, serviceId);
  }

  @Get('professional/availability')
  getAvailability(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.professional.getAvailability(principal.userId);
  }

  @Put('professional/availability')
  replaceAvailability(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: AvailabilityReplaceDto,
  ) {
    return this.professional.replaceAvailability(principal.userId, dto);
  }

  @Post('professional/availability/exceptions')
  @HttpCode(201)
  addException(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: AvailabilityExceptionDto,
  ) {
    return this.professional.addAvailabilityException(principal.userId, dto);
  }

  @Delete('professional/availability/exceptions/:exceptionId')
  @HttpCode(204)
  deleteException(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('exceptionId', UuidV7Pipe) exceptionId: string,
  ) {
    return this.professional.deleteAvailabilityException(principal.userId, exceptionId);
  }

  @Get('professional/sessions')
  listSessions(@Query() query: SessionQueryDto) {
    return this.professional.listSessions(query);
  }

  @Post('professional/sessions')
  @HttpCode(201)
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  createSessions(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: SessionCreateDto,
  ) {
    return this.professional.createSessions(principal.userId, dto);
  }

  @Post('professional/sessions/:sessionId/cancel')
  @HttpCode(200)
  cancelSession(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('sessionId', UuidV7Pipe) sessionId: string,
    @Body() dto: ReasonDto,
  ) {
    return this.professional.cancelSession(principal.userId, sessionId, dto.reason);
  }

  @Get('trainers')
  search(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: ProfessionalSearchQueryDto,
    @Req() request: Request,
  ) {
    return this.professional.searchTrainers(
      query,
      principal.userId,
      requestOrigin(request, this.config),
      platform(request),
    );
  }

  @Get('professional/me/bookings')
  listMyBookings(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: BookingQueryDto,
    @Req() request: Request,
  ) {
    return this.professional.listBookings(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Get('bookings')
  listBookings(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: BookingQueryDto,
    @Req() request: Request,
  ) {
    return this.professional.listBookings(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Post('bookings')
  @HttpCode(201)
  @Idempotent()
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  @UseInterceptors(IdempotencyInterceptor)
  createBooking(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: BookingCreateDto,
    @Req() request: Request,
  ) {
    return this.professional.createBooking(
      principal.userId,
      dto,
      requestOrigin(request, this.config),
      platform(request),
    );
  }

  @Post('bookings/:bookingId/accept')
  @HttpCode(200)
  accept(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('bookingId', UuidV7Pipe) bookingId: string,
    @Req() request: Request,
  ) {
    return this.professional.acceptBooking(
      principal.userId,
      bookingId,
      requestOrigin(request, this.config),
    );
  }

  @Post('bookings/:bookingId/decline')
  @HttpCode(200)
  decline(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('bookingId', UuidV7Pipe) bookingId: string,
    @Body() dto: ReasonDto,
  ) {
    return this.professional.declineBooking(principal.userId, bookingId, dto.reason);
  }

  @Post('bookings/:bookingId/cancel')
  @HttpCode(200)
  cancel(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('bookingId', UuidV7Pipe) bookingId: string,
    @Body() dto: ReasonDto,
    @Req() request: Request,
  ) {
    return this.professional.cancelBooking(
      principal.userId,
      bookingId,
      dto.reason,
      requestOrigin(request, this.config),
    );
  }

  @Post('bookings/:bookingId/reschedule')
  @HttpCode(200)
  reschedule(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('bookingId', UuidV7Pipe) bookingId: string,
    @Body() dto: BookingRescheduleDto,
    @Req() request: Request,
  ) {
    return this.professional.rescheduleBooking(
      principal.userId,
      bookingId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Post('bookings/:bookingId/attendance')
  @HttpCode(204)
  attendance(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('bookingId', UuidV7Pipe) bookingId: string,
    @Body() dto: AttendanceDto,
  ) {
    return this.professional.markAttendance(principal.userId, bookingId, dto.status);
  }

  @Post('bookings/:bookingId/review')
  @HttpCode(201)
  review(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('bookingId', UuidV7Pipe) bookingId: string,
    @Body() dto: BookingReviewDto,
    @Req() request: Request,
  ) {
    return this.professional.reviewBooking(
      principal.userId,
      bookingId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Get('trainers/:handle/availability')
  availability(
    @Param('handle') handle: string,
    @Query() query: AvailabilityQueryDto,
  ) {
    return this.professional.publicAvailability(handle, query.service_id, query.days ?? 14);
  }

  @Get('trainers/:handle/reviews')
  reviews(
    @Param('handle') handle: string,
    @Query() query: PageQueryDto,
  ) {
    return this.professional.listReviews(handle, query);
  }

  @Get('trainers/:handle')
  getPublic(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('handle') handle: string,
    @Req() request: Request,
  ) {
    return this.professional.getPublic(
      handle,
      principal.userId,
      requestOrigin(request, this.config),
      platform(request),
    );
  }
}
