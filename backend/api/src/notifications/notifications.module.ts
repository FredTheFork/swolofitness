import { Module } from '@nestjs/common';
import { EngagementScheduler } from '../common/notifications/engagement.scheduler.js';
import { NotificationsController } from './notifications.controller.js';

@Module({
  controllers: [NotificationsController],
  providers: [EngagementScheduler],
})
export class NotificationsModule {}
