import { Module, type DynamicModule } from '@nestjs/common';
import { createPlacesProvider, type AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../tokens.js';
import { PlacesController } from './places.controller.js';
import { PlacesService } from './places.service.js';
import { PLACES_PROVIDER } from './tokens.js';

@Module({})
export class GeolocationModule {}

export function buildGeolocationModule(): DynamicModule {
  return {
    module: GeolocationModule,
    global: true,
    controllers: [PlacesController],
    providers: [
      PlacesService,
      {
        provide: PLACES_PROVIDER,
        useFactory: (config: AppConfig) =>
          createPlacesProvider({
            driver: config.placesDriver,
            ...(config.placesApiKey ? { apiKey: config.placesApiKey } : {}),
          }),
        inject: [APP_CONFIG],
      },
    ],
    exports: [PlacesService],
  };
}
