import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { ProfessionalModule } from '../professional/professional.module.js';
import { VenuesModule } from '../venues/venues.module.js';
import { StaffAuthGuard } from './staff-auth.guard.js';
import { StaffAuthService } from './staff-auth.service.js';
import { StaffMarketplaceController } from './staff-marketplace.controller.js';
import { StaffAuthController, StaffVenuesController } from './staff.controller.js';

@Module({
  imports: [VenuesModule, PaymentsModule, ProfessionalModule],
  controllers: [StaffAuthController, StaffVenuesController, StaffMarketplaceController],
  providers: [StaffAuthService, StaffAuthGuard],
  exports: [StaffAuthGuard],
})
export class StaffModule {}
