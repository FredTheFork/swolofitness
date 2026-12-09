import { Controller, Get, Inject, Req } from '@nestjs/common';
import {
  CLIENT_LIMITS,
  resolveMapStyleUrl,
  resolveRealtimeUrl,
  type AppConfig,
  type ClientConfig,
} from '@swolo/platform';
import type { Request } from 'express';
import { Public } from '../common/http/decorators.js';
import { APP_CONFIG } from '../tokens.js';

@Public()
@Controller('v1')
export class ClientConfigController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Get('config')
  getConfig(@Req() request: Request): ClientConfig {
    const host = request.get('host') ?? new URL(this.config.appOrigin).host;
    // Production is always addressed through its configured public origin; the
    // Host header (and an untrusted proxy's proto) must not rewrite a URL the
    // native clients fetch. Local/tunnel development keeps the request origin
    // so a simulator or emulator receives a reachable address.
    const requestOrigin = this.config.isProduction
      ? new URL(this.config.appOrigin).origin
      : `${request.protocol}://${host}`;

    return {
      min_supported_version: {
        ios: this.config.minIosVersion,
        android: this.config.minAndroidVersion,
      },
      capabilities: { ...this.config.capabilities },
      limits: { ...CLIENT_LIMITS },
      realtime_url: resolveRealtimeUrl(this.config.realtimeUrl, requestOrigin),
      map_style_url: resolveMapStyleUrl(this.config.mapStyleUrl, requestOrigin),
      locales: [...this.config.supportedLocales],
    };
  }
}
