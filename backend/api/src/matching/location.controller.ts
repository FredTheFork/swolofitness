import { Body, Controller, Delete, Get, HttpCode, Put } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { CurrentPrincipal, RateLimit } from '../common/http/decorators.js';
import { LocationUpdateDto } from './dto.js';
import { LocationService } from './location.service.js';

@Controller('v1/me/location')
export class LocationController {
  constructor(private readonly location: LocationService) {}

  @Get()
  async get(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    const stored = await this.location.get(principal.userId);
    return (
      stored ?? {
        city: null,
        region: null,
        country_code: null,
        source: null,
        accuracy_metres: null,
        has_coordinates: false,
        updated_at: null,
      }
    );
  }

  @Put()
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  set(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: LocationUpdateDto,
  ) {
    return this.location.set(principal.userId, dto);
  }

  @Delete()
  @HttpCode(204)
  async clear(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    await this.location.clear(principal.userId);
  }
}
