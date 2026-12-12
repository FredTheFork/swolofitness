import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MediaModule } from '../media/media.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';
import { DeletionScheduler } from './deletion.scheduler.js';
import { DeletionService } from './deletion.service.js';
import { DevicesController } from './devices.controller.js';
import { ExportService } from './export.service.js';
import { ExternalDeletionController } from './external-deletion.controller.js';
import { LegalController } from './legal.controller.js';
import { NotificationPreferencesController } from './notification-preferences.controller.js';

@Module({
  imports: [AuthModule, MediaModule],
  controllers: [
    AccountController,
    DevicesController,
    ExternalDeletionController,
    LegalController,
    NotificationPreferencesController,
  ],
  providers: [AccountService, DeletionService, ExportService, DeletionScheduler],
  exports: [AccountService, DeletionService, ExportService],
})
export class AccountModule {}
