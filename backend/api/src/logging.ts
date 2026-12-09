import { LoggerModule } from 'nestjs-pino';
import type { AppConfig } from '@swolo/platform';

const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'req.body.password',
  'req.body.refresh_token',
  'req.body.access_token',
  'req.body.date_of_birth',
  'req.body.email',
];

export function buildLoggerModule(config: AppConfig) {
  return LoggerModule.forRoot({
    pinoHttp: {
      level: config.logLevel,
      redact: { paths: REDACTED_PATHS, censor: '[REDACTED]' },
      autoLogging: {
        ignore: (request) =>
          request.url === '/health/live' || request.url === '/v1/health',
      },
      customProps: () => ({
        service: config.otelServiceName,
        environment: config.appEnv,
        version: config.appVersion,
      }),
    },
  });
}
