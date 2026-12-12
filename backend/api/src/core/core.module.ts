import { Global, Module, type DynamicModule } from '@nestjs/common';
import { APP_INTERCEPTOR, Reflector } from '@nestjs/core';
import {
  Cache,
  Database,
  HealthService,
  LocalStore,
  S3Store,
  type AppConfig,
} from '@swolo/platform';
import { AuditService } from '../common/audit/audit.service.js';
import { FeatureFlagsService } from '../common/features/feature-flags.service.js';
import { IdempotencyInterceptor } from '../common/http/idempotency.interceptor.js';
import { BullJobQueue, JOB_QUEUE } from '../common/jobs/job-queue.js';
import { SqsJobQueue } from '../common/jobs/sqs-job-queue.js';
import { OutboxService } from '../common/outbox/outbox.service.js';
import { ModerationService } from '../common/moderation/moderation.service.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import { RealtimePublisher } from '../common/realtime/realtime.publisher.js';
import { PlatformLifecycle } from '../platform-lifecycle.js';
import { APP_CONFIG } from '../tokens.js';
import { HttpMetricsInterceptor, MetricsController } from './metrics.js';

@Global()
@Module({})
export class CoreModule {}

/**
 * Infrastructure shared by every feature module. Feature modules never
 * construct their own pool, Redis client or storage adapter.
 */
export function buildCoreModule(config: AppConfig): DynamicModule {
  return {
    module: CoreModule,
    global: true,
    controllers: [MetricsController],
    providers: [
      Reflector,
      { provide: APP_CONFIG, useValue: config },
      {
        provide: Database,
        useFactory: () =>
          new Database({
            connectionString: config.databaseUrl,
            applicationName: 'swolo-api',
          }),
      },
      {
        provide: Cache,
        useFactory: () =>
          new Cache({
            url: config.redisUrl,
            connectionName: 'swolo-api',
          }),
      },
      {
        provide: HealthService,
        useFactory: (database: Database, cache: Cache) =>
          new HealthService({ database, redis: cache }),
        inject: [Database, Cache],
      },
      {
        provide: LocalStore,
        useFactory: async () => {
          if (config.storageDriver === 's3') {
            // Fail closed at boot when the bucket, region or credentials are
            // unusable, rather than at the first upload.
            const store = new S3Store(config);
            await store.init();
            return store;
          }
          return new LocalStore(
            { media: config.localMediaRoot, exports: config.localExportRoot },
            config.jwtSigningKey,
          );
        },
      },
      {
        provide: JOB_QUEUE,
        useFactory: () =>
          config.queueDriver === 'sqs' ? new SqsJobQueue(config) : new BullJobQueue(config),
      },
      { provide: APP_INTERCEPTOR, useClass: HttpMetricsInterceptor },
      AuditService,
      FeatureFlagsService,
      OutboxService,
      RealtimePublisher,
      NotificationsService,
      ModerationService,
      IdempotencyInterceptor,
      PlatformLifecycle,
    ],
    exports: [
      Reflector,
      APP_CONFIG,
      Database,
      Cache,
      HealthService,
      LocalStore,
      JOB_QUEUE,
      AuditService,
      FeatureFlagsService,
      OutboxService,
      RealtimePublisher,
      NotificationsService,
      ModerationService,
      IdempotencyInterceptor,
      PlatformLifecycle,
    ],
  };
}
