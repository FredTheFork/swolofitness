import { Controller, Get, Query } from '@nestjs/common';
import { RateLimit } from '../common/http/decorators.js';
import { PlaceSearchQueryDto, ReverseGeocodeQueryDto } from './dto.js';
import { PlacesService } from './places.service.js';

@Controller('v1/places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @RateLimit({ limit: 60, windowSeconds: 60 })
  @Get('search')
  async search(@Query() query: PlaceSearchQueryDto) {
    const data = await this.places.search({
      query: query.q,
      ...(query.country_code ? { countryCode: query.country_code } : {}),
      ...(query.latitude !== undefined ? { latitude: query.latitude } : {}),
      ...(query.longitude !== undefined ? { longitude: query.longitude } : {}),
    });
    return { data };
  }

  @RateLimit({ limit: 60, windowSeconds: 60 })
  @Get('reverse')
  reverse(@Query() query: ReverseGeocodeQueryDto) {
    return this.places.reverse(query.latitude, query.longitude);
  }
}
