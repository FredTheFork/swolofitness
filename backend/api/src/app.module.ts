import { Module, type DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { AppConfig } from '@swolo/platform';
import { AccountModule } from './account/account.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AuthGuard } from './common/auth/auth.guard.js';
import { RateLimitGuard } from './common/http/rate-limit.guard.js';
import { buildCoreModule } from './core/core.module.js';
import { buildGeolocationModule } from './geolocation/geolocation.module.js';
import { buildLoggerModule } from './logging.js';
import { CommunitiesModule } from './communities/communities.module.js';
import { CheckInsModule } from './checkins/checkins.module.js';
import { ContentModule } from './content/content.module.js';
import { EventsModule } from './events/events.module.js';
import { MatchingModule } from './matching/matching.module.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { MomentsModule } from './moments/moments.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { ProfessionalModule } from './professional/professional.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ModerationAdminModule } from './moderation-admin/moderation-admin.module.js';
import { SearchModule } from './search/search.module.js';
import { SafetyModule } from './safety/safety.module.js';
import { MediaModule } from './media/media.module.js';
import { ProfilesModule } from './profiles/profiles.module.js';
import { SocialModule } from './social/social.module.js';
import { StaffModule } from './staff/staff.module.js';
import { VenuesModule } from './venues/venues.module.js';
import { ClientConfigController } from './system/config.controller.js';
import { AdminHealthController, HealthController } from './system/health.controller.js';
import { LocalStorageController } from './system/local-storage.controller.js';
import { MapFixtureController } from './system/map-fixture.controller.js';
import { MapFixtureService } from './system/map-fixture.service.js';

@Module({})
export class AppModule {}

@Module({})
export class AdminAppModule {}

export function buildAppModule(config: AppConfig): DynamicModule {
  return {
    module: AppModule,
    imports: [
      buildLoggerModule(config),
      buildCoreModule(config),
      AuthModule,
      AccountModule,
      ProfilesModule,
      MediaModule,
      VenuesModule,
      SocialModule,
      buildGeolocationModule(),
      MatchingModule,
      CommunitiesModule,
      EventsModule,
      MessagingModule,
      ContentModule,
      CheckInsModule,
      MomentsModule,
      NotificationsModule,
      SearchModule,
      SafetyModule,
      PaymentsModule,
      ProfessionalModule,
    ],
    controllers: [
      HealthController,
      ClientConfigController,
      MapFixtureController,
      LocalStorageController,
    ],
    providers: [
      MapFixtureService,
      { provide: APP_GUARD, useClass: AuthGuard },
      { provide: APP_GUARD, useClass: RateLimitGuard },
    ],
  };
}

export function buildAdminModule(config: AppConfig): DynamicModule {
  return {
    module: AdminAppModule,
    imports: [buildLoggerModule(config), buildCoreModule(config), StaffModule, ModerationAdminModule],
    controllers: [AdminHealthController],
    providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }],
  };
}
