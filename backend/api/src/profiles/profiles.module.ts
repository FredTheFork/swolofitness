import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { PrivacyService } from './privacy.service.js';
import { ProfileSectionsService } from './profile-sections.service.js';
import { ProfileSummaryService } from './profile-summary.service.js';
import { ProfilesController } from './profiles.controller.js';
import { ProfilesService } from './profiles.service.js';
import { TaxonomyController } from './taxonomy.controller.js';

@Module({
  imports: [MediaModule],
  controllers: [ProfilesController, TaxonomyController],
  providers: [ProfilesService, PrivacyService, ProfileSectionsService, ProfileSummaryService],
  exports: [ProfilesService, PrivacyService, ProfileSectionsService, ProfileSummaryService],
})
export class ProfilesModule {}
