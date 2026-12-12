import 'reflect-metadata';
import { ValidationPipe, type DynamicModule } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { loadConfig, type AppConfig } from '@swolo/platform';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { buildAdminModule, buildAppModule } from './app.module.js';
import { validationExceptionFactory } from './common/http/validation.js';
import { ProblemDetailsFilter } from './system/problem-details.filter.js';

/**
 * Applies the same middleware in tests and in production. Integration tests
 * call this rather than assembling a divergent application.
 */
export function configureApp(app: NestExpressApplication, config: AppConfig): void {
  app.useLogger(app.get(Logger));
  app.flushLogs();
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
      strictTransportSecurity: config.isProduction
        ? { maxAge: 31_536_000, includeSubDomains: true, preload: true }
        : false,
    }),
  );
  app.useBodyParser('json', { limit: '1mb' });
  // Local storage receives raw upload bytes through a signed, single-use URL.
  // The parser is scoped to that one path: a large image content type sent to
  // any other route is not buffered before the auth guard runs. Webhooks use
  // the framework's rawBody capture, not this parser.
  const rawUpload = express.raw({
    type: [
      'application/octet-stream',
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/heic',
      'video/mp4',
      'video/quicktime',
      'video/webm',
    ],
    limit: '150mb',
  });
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (request.path.startsWith('/_local/storage/')) {
      rawUpload(request, response, next);
      return;
    }
    next();
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      exceptionFactory: validationExceptionFactory,
    }),
  );
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();
  app.disable('x-powered-by');
  // Native clients send no Origin. A local tunnel terminates TLS on loopback;
  // no browser origin is granted API access.
  app.set('trust proxy', config.isProduction ? false : 'loopback');
}

async function start(
  module: DynamicModule,
  config: AppConfig,
  port: number,
  bind: string,
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(module, {
    bufferLogs: true,
    // Stripe signs the exact request bytes. Without this, signature checks use
    // a re-serialised body and reject valid webhook deliveries.
    rawBody: true,
  });
  configureApp(app, config);
  await app.listen(port, bind);
  return app;
}

export async function bootstrap(): Promise<void> {
  const config = loadConfig();
  let api: NestExpressApplication | undefined;
  let admin: NestExpressApplication | undefined;

  try {
    api = await start(buildAppModule(config), config, config.apiPort, config.apiBind);
    admin = await start(
      buildAdminModule(config),
      config,
      config.adminPort,
      config.adminBind,
    );

    api.get(Logger).log(
      {
        api: `${config.apiBind}:${String(config.apiPort)}`,
        admin: `${config.adminBind}:${String(config.adminPort)}`,
      },
      'SWOLO api ready (member and staff listeners)',
    );
  } catch (error) {
    await Promise.allSettled([api?.close(), admin?.close()]);
    throw error;
  }
}
