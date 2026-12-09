import { Module } from '@nestjs/common';
import { StaffModule } from '../staff/staff.module.js';
import { ModerationAdminController } from './moderation-admin.controller.js';
import { ModerationAdminService } from './moderation-admin.service.js';

@Module({
  imports: [StaffModule],
  controllers: [ModerationAdminController],
  providers: [ModerationAdminService],
  exports: [ModerationAdminService],
})
export class ModerationAdminModule {}
