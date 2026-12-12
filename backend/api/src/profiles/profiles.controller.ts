import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Put,
  Req,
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
import { requestOrigin } from '../common/http/origin.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { APP_CONFIG } from '../tokens.js';
import { ProfilesService } from './profiles.service.js';
import {
  ActivitiesDto,
  AvailabilityDto,
  FavouriteVenuesDto,
  PrivacyDto,
  ProfileUpdateDto,
  TrainingPreferencesDto,
  UsernameDto,
} from './dto.js';

@Controller('v1')
export class ProfilesController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly profiles: ProfilesService,
  ) {}

  @OptionalAuth()
  @AllowUnverified()
  @Get('profiles/:handle')
  getProfile(@Param('handle') handle: string, @Req() request: Request) {
    return this.profiles.getByHandle(
      handle,
      request.principal?.userId ?? null,
      requestOrigin(request, this.config),
    );
  }

  /**
   * Deep links carry a member id, not a username. This route resolves the id
   * through the same privacy and block rules as the username lookup.
   */
  @OptionalAuth()
  @AllowUnverified()
  @Get('profiles/id/:userId')
  getProfileById(
    @Param('userId', UuidV7Pipe) userId: string,
    @Req() request: Request,
  ) {
    return this.profiles.getById(
      userId,
      request.principal?.userId ?? null,
      requestOrigin(request, this.config),
    );
  }

  @Patch('me/profile')
  updateProfile(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ProfileUpdateDto,
    @Req() request: Request,
  ) {
    return this.profiles.updateProfile(
      principal.userId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @RateLimit({ limit: 5, windowSeconds: 3600 })
  @Put('me/username')
  changeUsername(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: UsernameDto,
    @Req() request: Request,
  ) {
    return this.profiles.changeUsername(
      principal.userId,
      dto.username,
      requestOrigin(request, this.config),
    );
  }

  @Get('me/privacy')
  getPrivacy(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.profiles.getPrivacy(principal.userId);
  }

  @Put('me/privacy')
  setPrivacy(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: PrivacyDto,
  ) {
    return this.profiles.setPrivacy(principal.userId, dto);
  }

  @Get('me/activities')
  getActivities(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.profiles.getActivities(principal.userId);
  }

  @Put('me/activities')
  setActivities(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ActivitiesDto,
  ) {
    return this.profiles.setActivities(principal.userId, dto);
  }

  @Get('me/preferences')
  getPreferences(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.profiles.getPreferences(principal.userId);
  }

  @Put('me/preferences')
  setPreferences(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: TrainingPreferencesDto,
  ) {
    return this.profiles.setPreferences(principal.userId, dto);
  }

  @Get('me/availability')
  getAvailability(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.profiles.getAvailability(principal.userId);
  }

  @Put('me/availability')
  setAvailability(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: AvailabilityDto,
  ) {
    return this.profiles.setAvailability(principal.userId, dto);
  }

  @Get('me/favourite-venues')
  getFavourites(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.profiles.getFavouriteVenues(principal.userId);
  }

  @Put('me/favourite-venues')
  @HttpCode(204)
  async setFavourites(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: FavouriteVenuesDto,
  ) {
    await this.profiles.setFavouriteVenues(principal.userId, dto);
  }
}
