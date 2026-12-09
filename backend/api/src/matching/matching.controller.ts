import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AppConfig } from '@swolo/platform';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { CurrentPrincipal, RateLimit } from '../common/http/decorators.js';
import { requestOrigin } from '../common/http/origin.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { APP_CONFIG } from '../tokens.js';
import {
  GroupRecommendationDto,
  InvitationListQueryDto,
  PartnerInvitationDto,
  PartnerSearchQueryDto,
  RecommendationFeedbackDto,
  RecommendationQueryDto,
} from './dto.js';
import { MatchingService } from './matching.service.js';

@Controller('v1')
export class MatchingController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly matching: MatchingService,
  ) {}

  @Get('recommendations/people')
  @RateLimit({ limit: 60, windowSeconds: 60 })
  recommendations(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: RecommendationQueryDto,
    @Req() request: Request,
  ) {
    return this.matching.recommendations(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Post('recommendations/:recommendationId/feedback')
  @HttpCode(204)
  @RateLimit({ limit: 60, windowSeconds: 3600 })
  async feedback(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('recommendationId', UuidV7Pipe) recommendationId: string,
    @Body() dto: RecommendationFeedbackDto,
  ): Promise<void> {
    await this.matching.feedback(principal.userId, recommendationId, dto.kind);
  }

  @Get('partner-search')
  @RateLimit({ limit: 60, windowSeconds: 60 })
  partners(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: PartnerSearchQueryDto,
    @Req() request: Request,
  ) {
    return this.matching.partnerSearch(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Post('recommendations/groups')
  @HttpCode(200)
  @RateLimit({ limit: 30, windowSeconds: 60 })
  groups(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: GroupRecommendationDto,
    @Req() request: Request,
  ) {
    return this.matching.groupRecommendations(
      principal.userId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Get('partner-invitations')
  @RateLimit({ limit: 60, windowSeconds: 60 })
  invitations(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: InvitationListQueryDto,
    @Req() request: Request,
  ) {
    return this.matching.invitations(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Post('partner-invitations')
  @RateLimit({ limit: 20, windowSeconds: 3600 })
  createInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: PartnerInvitationDto,
    @Req() request: Request,
  ) {
    return this.matching.createInvitation(
      principal.userId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Post('partner-invitations/:invitationId/accept')
  @HttpCode(204)
  async accept(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('invitationId', UuidV7Pipe) invitationId: string,
  ): Promise<void> {
    await this.matching.respondInvitation(principal.userId, invitationId, true);
  }

  @Post('partner-invitations/:invitationId/decline')
  @HttpCode(204)
  async decline(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('invitationId', UuidV7Pipe) invitationId: string,
  ): Promise<void> {
    await this.matching.respondInvitation(principal.userId, invitationId, false);
  }

  @Delete('partner-invitations/:invitationId')
  @HttpCode(204)
  async withdraw(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('invitationId', UuidV7Pipe) invitationId: string,
  ): Promise<void> {
    await this.matching.withdrawInvitation(principal.userId, invitationId);
  }
}
