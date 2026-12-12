import { Module } from '@nestjs/common';
import { ProfessionalModule } from '../professional/professional.module.js';
import { StaffModule } from '../staff/staff.module.js';
import { VenuesModule } from '../venues/venues.module.js';
import { StaffConsoleController } from './console/console.controller.js';
import { ModerationAdminController } from './moderation-admin.controller.js';
import { ModerationAdminService } from './moderation-admin.service.js';

@Module({
  imports: [StaffModule, ProfessionalModule, VenuesModule],
  controllers: [ModerationAdminController, StaffConsoleController],
  providers: [ModerationAdminService],
  exports: [ModerationAdminService],
})
export class ModerationAdminModule {}
