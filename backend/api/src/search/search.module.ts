import { Module } from '@nestjs/common';
import { MatchingModule } from '../matching/matching.module.js';
import { MediaModule } from '../media/media.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { DiscoveryService } from './discovery.service.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';

@Module({
  imports: [ProfilesModule, MediaModule, MatchingModule],
  controllers: [SearchController],
  providers: [SearchService, DiscoveryService],
  exports: [SearchService, DiscoveryService],
})
export class SearchModule {}
