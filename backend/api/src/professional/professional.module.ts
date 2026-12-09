import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { ProfessionalController } from './professional.controller.js';
import { ProfessionalService } from './professional.service.js';

@Module({
  imports: [MediaModule, ProfilesModule, PaymentsModule],
  controllers: [ProfessionalController],
  providers: [ProfessionalService],
  exports: [ProfessionalService],
})
export class ProfessionalModule {}
