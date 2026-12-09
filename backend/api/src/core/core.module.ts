import { Global, Module, type DynamicModule } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Cache, Database, HealthService, LocalStore, type AppConfig } from '@swolo/platform';
import { AuditService } from '../common/audit/audit.service.js';
import { FeatureFlagsService } from '../common/features/feature-flags.service.js';
import { IdempotencyInterceptor } from '../common/http/idempotency.interceptor.js';
import { BullJobQueue, JOB_QUEUE } from '../common/jobs/job-queue.js';
import { OutboxService } from '../common/outbox/outbox.service.js';
import { ModerationService } from '../common/moderation/moderation.service.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import { RealtimePublisher } from '../common/realtime/realtime.publisher.js';
import { PlatformLifecycle } from '../platform-lifecycle.js';
import { APP_CONFIG } from '../tokens.js';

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
        useFactory: () => {
          // Fail closed rather than hand out /_local URLs that the storage
          // route will refuse. The S3 adapter is not implemented yet.
          if (config.storageDriver !== 'local') {
            throw new Error(
              'STORAGE_DRIVER=s3 requires the object-storage adapter, which is not implemented; use STORAGE_DRIVER=local',
            );
          }
          return new LocalStore(
            { media: config.localMediaRoot, exports: config.localExportRoot },
            config.jwtSigningKey,
          );
        },
      },
      { provide: JOB_QUEUE, useClass: BullJobQueue },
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
