import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import type { AppConfig } from '@swolo/platform';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { FeatureFlagsService } from '../common/features/feature-flags.service.js';
import { CurrentPrincipal, RateLimit } from '../common/http/decorators.js';
import { requestOrigin } from '../common/http/origin.js';
import { APP_CONFIG } from '../tokens.js';
import { ActivitySearchQueryDto, DiscoveryQueryDto, SearchQueryDto } from './search.dto.js';
import { DiscoveryService } from './discovery.service.js';
import { SearchService } from './search.service.js';

@Controller('v1')
export class SearchController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly searchService: SearchService,
    private readonly discovery: DiscoveryService,
    private readonly flags: FeatureFlagsService,
  ) {}

  @Get('search')
  @RateLimit({ limit: 120, windowSeconds: 60 })
  async search(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: SearchQueryDto,
    @Req() request: Request,
  ) {
    await this.flags.assertEnabled('search.central', principal.userId);
    return this.searchService.search(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Get('search/activities')
  @RateLimit({ limit: 120, windowSeconds: 60 })
  async activities(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: ActivitySearchQueryDto,
  ) {
    await this.flags.assertEnabled('search.central', principal.userId);
    return this.searchService.activitySuggestions(query);
  }

  @Get('discover')
  @RateLimit({ limit: 60, windowSeconds: 60 })
  async discover(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: DiscoveryQueryDto,
    @Req() request: Request,
  ) {
    await this.flags.assertEnabled('discovery.personalised', principal.userId);
    return this.discovery.discover(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }
}
