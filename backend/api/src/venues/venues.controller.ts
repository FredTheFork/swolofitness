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
import { APP_CONFIG } from '../tokens.js';
import {
  VenueAnnouncementDto,
  VenueClaimDto,
  VenueCreateDto,
  VenueReportDto,
  VenueSearchQueryDto,
  VenueUpdateDto,
} from './dto.js';
import { VenuesService } from './venues.service.js';

@Controller('v1/venues')
export class VenuesController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly venues: VenuesService,
  ) {}

  @OptionalAuth()
  @AllowUnverified()
  @RateLimit({ limit: 60, windowSeconds: 60 })
  @Get()
  search(
    @Query() query: VenueSearchQueryDto,
    @Req() request: Request,
  ) {
    return this.venues.search(query, request.principal?.userId ?? null);
  }

  @OptionalAuth()
  @AllowUnverified()
  @Get(':venueId')
  detail(@Param('venueId') venueId: string, @Req() request: Request) {
    return this.venues.getById(
      venueId,
      request.principal?.userId ?? null,
      requestOrigin(request, this.config),
    );
  }

  @Post()
  @UseInterceptors(IdempotencyInterceptor)
  @RateLimit({ limit: 10, windowSeconds: 3600 })
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: VenueCreateDto,
    @Req() request: Request,
  ) {
    return this.venues.create(principal.userId, dto, requestOrigin(request, this.config));
  }

  @Patch(':venueId')
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('venueId') venueId: string,
    @Body() dto: VenueUpdateDto,
    @Req() request: Request,
  ) {
    return this.venues.update(
      principal.userId,
      venueId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Post(':venueId/claim')
  @HttpCode(202)
  @RateLimit({ limit: 5, windowSeconds: 3600 })
  claim(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('venueId') venueId: string,
    @Body() dto: VenueClaimDto,
  ) {
    return this.venues.claim(principal.userId, venueId, dto);
  }

  @Post(':venueId/report')
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  report(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('venueId') venueId: string,
    @Body() dto: VenueReportDto,
  ) {
    return this.venues.report(principal.userId, venueId, dto);
  }

  @Post(':venueId/announcements')
  @RateLimit({ limit: 20, windowSeconds: 3600 })
  announce(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('venueId') venueId: string,
    @Body() dto: VenueAnnouncementDto,
  ) {
    return this.venues.addAnnouncement(principal.userId, venueId, dto);
  }
}
