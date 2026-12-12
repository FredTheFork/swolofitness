import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { BookingExpiryScheduler } from './booking-expiry.scheduler.js';
import { ProfessionalController } from './professional.controller.js';
import { ProfessionalService } from './professional.service.js';

@Module({
  imports: [MediaModule, ProfilesModule, PaymentsModule],
  controllers: [ProfessionalController],
  providers: [ProfessionalService, BookingExpiryScheduler],
  exports: [ProfessionalService],
})
export class ProfessionalModule {}
