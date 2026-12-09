import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { ClubsService } from './clubs.service.js';
import { CommunitiesController } from './communities.controller.js';
import { CommunityAccessService } from './community-access.service.js';
import { CrewsService } from './crews.service.js';

@Module({
  imports: [ProfilesModule, MediaModule],
  controllers: [CommunitiesController],
  providers: [CommunityAccessService, ClubsService, CrewsService],
  exports: [CommunityAccessService, ClubsService, CrewsService],
})
export class CommunitiesModule {}
