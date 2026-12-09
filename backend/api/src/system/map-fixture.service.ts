import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  MapFixtureUnavailableError,
  readMapFixtureStyle,
  type AppConfig,
} from '@swolo/platform';
import { APP_CONFIG } from '../tokens.js';

@Injectable()
export class MapFixtureService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async readStyle(): Promise<Buffer> {
    if (this.config.isProduction) {
      throw new NotFoundException('Map fixture not available');
    }

    try {
      return await readMapFixtureStyle(this.config.localMapFixtures);
    } catch (error) {
      if (error instanceof MapFixtureUnavailableError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
