import type { AppConfig } from '@swolo/platform';
import type { Request } from 'express';

/**
 * Production always uses the configured public origin. Local and closed-test
 * keep the request origin so an emulator, simulator or LAN device receives an
 * address it can actually reach.
 */
export function requestOrigin(request: Request, config: AppConfig): string {
  if (config.isProduction) {
    return new URL(config.appOrigin).origin;
  }
  const forwardedProto = request.header('x-forwarded-proto');
  const protocol = forwardedProto === 'https' ? 'https' : request.protocol;
  return `${protocol}://${request.get('host') ?? new URL(config.appOrigin).host}`;
}
