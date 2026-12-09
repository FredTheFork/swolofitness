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
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AppConfig } from '@swolo/platform';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { CurrentPrincipal, RateLimit } from '../common/http/decorators.js';
import { requestOrigin } from '../common/http/origin.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { APP_CONFIG } from '../tokens.js';
import {
  ConnectionRequestDto,
  ConnectionRequestListQueryDto,
  PageQueryDto,
  PeopleSearchQueryDto,
} from './dto.js';
import { SocialService } from './social.service.js';

@Controller('v1')
export class SocialController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly social: SocialService,
  ) {}

  @Post('users/:userId/follow')
  async follow(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userId', UuidV7Pipe) userId: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.social.follow(principal.userId, userId);
    if (result.status === 'requested') {
      response.status(202);
      return result;
    }
    response.status(204);
    return undefined;
  }

  @Delete('users/:userId/follow')
  @HttpCode(204)
  async unfollow(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.social.unfollow(principal.userId, userId);
  }

  @Get('users/:userId/relationship')
  relationship(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userId', UuidV7Pipe) userId: string,
  ) {
    return this.social.relationship(principal.userId, userId);
  }

  @Get('me/follow-requests')
  followRequests(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: PageQueryDto,
    @Req() request: Request,
  ) {
    return this.social.incomingFollowRequests(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Post('follow-requests/:requestId/accept')
  @HttpCode(204)
  async acceptFollowRequest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('requestId', UuidV7Pipe) requestId: string,
  ): Promise<void> {
    await this.social.respondToFollowRequest(principal.userId, requestId, true);
  }

  @Post('follow-requests/:requestId/decline')
  @HttpCode(204)
  async declineFollowRequest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('requestId', UuidV7Pipe) requestId: string,
  ): Promise<void> {
    await this.social.respondToFollowRequest(principal.userId, requestId, false);
  }

  @Get('connections/requests')
  connectionRequests(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: ConnectionRequestListQueryDto,
    @Req() request: Request,
  ) {
    return this.social.listConnectionRequests(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Post('connections/requests')
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  sendConnectionRequest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ConnectionRequestDto,
    @Req() request: Request,
  ) {
    return this.social.sendConnectionRequest(
      principal.userId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Post('connections/requests/:requestId/accept')
  @HttpCode(204)
  async acceptConnectionRequest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('requestId', UuidV7Pipe) requestId: string,
  ): Promise<void> {
    await this.social.acceptConnectionRequest(principal.userId, requestId);
  }

  @Post('connections/requests/:requestId/decline')
  @HttpCode(204)
  async declineConnectionRequest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('requestId', UuidV7Pipe) requestId: string,
  ): Promise<void> {
    await this.social.declineConnectionRequest(principal.userId, requestId);
  }

  @Get('connections')
  connections(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: PageQueryDto,
    @Req() request: Request,
  ) {
    return this.social.connections(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Delete('connections/:userId')
  @HttpCode(204)
  async removeConnection(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.social.removeConnection(principal.userId, userId);
  }

  @Get('connections/:userId/mutual')
  mutual(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userId', UuidV7Pipe) userId: string,
    @Req() request: Request,
  ) {
    return this.social.mutualConnections(
      principal.userId,
      userId,
      requestOrigin(request, this.config),
    );
  }

  @Get('connections/:userId/shared')
  shared(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userId', UuidV7Pipe) userId: string,
    @Req() request: Request,
  ) {
    return this.social.sharedContext(
      principal.userId,
      userId,
      requestOrigin(request, this.config),
    );
  }

  @Get('me/blocks')
  blocked(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Req() request: Request,
  ) {
    return this.social.blockedMembers(
      principal.userId,
      requestOrigin(request, this.config),
    );
  }

  @Post('blocks/:userId')
  @HttpCode(204)
  async block(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.social.block(principal.userId, userId);
  }

  @Delete('blocks/:userId')
  @HttpCode(204)
  async unblock(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.social.unblock(principal.userId, userId);
  }

  @Post('mutes/:userId')
  @HttpCode(204)
  async mute(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.social.mute(principal.userId, userId);
  }

  @Delete('mutes/:userId')
  @HttpCode(204)
  async unmute(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.social.unmute(principal.userId, userId);
  }

  @Get('people')
  @RateLimit({ limit: 60, windowSeconds: 60 })
  people(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: PeopleSearchQueryDto,
    @Req() request: Request,
  ) {
    return this.social.people(
      principal.userId,
      query,
      requestOrigin(request, this.config),
    );
  }
}
