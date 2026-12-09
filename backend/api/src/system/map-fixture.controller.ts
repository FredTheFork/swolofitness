import { Controller, Get, Inject, NotFoundException, Res } from '@nestjs/common';
import type { AppConfig } from '@swolo/platform';
import type { Response } from 'express';
import { Public } from '../common/http/decorators.js';
import { APP_CONFIG } from '../tokens.js';
import { MapFixtureService } from './map-fixture.service.js';

@Public()
@Controller('v1/map')
export class MapFixtureController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(MapFixtureService) private readonly fixtures: MapFixtureService,
  ) {}

  @Get('style.json')
  async style(@Res() response: Response): Promise<void> {
    if (this.config.isProduction) {
      throw new NotFoundException('Map fixture not available');
    }
    const body = await this.fixtures.readStyle();
    response.type('application/json').set('Cache-Control', 'no-store').send(body);
  }
}
