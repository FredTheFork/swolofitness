import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseInterceptors,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AppConfig } from '@swolo/platform';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import {
  AllowUnverified,
  CurrentPrincipal,
  OptionalAuth,
  RateLimit,
} from '../common/http/decorators.js';
import { IdempotencyInterceptor } from '../common/http/idempotency.interceptor.js';
import { requestOrigin } from '../common/http/origin.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { APP_CONFIG } from '../tokens.js';
import { ClubsService } from './clubs.service.js';
import { CrewsService } from './crews.service.js';
import {
  ChannelMessageCreateDto,
  ClubChannelCreateDto,
  ClubCreateDto,
  ClubInvitationDto,
  ClubMemberRoleDto,
  ClubPermissionsUpdateDto,
  ClubSearchQueryDto,
  ClubUpdateDto,
  CommentCreateDto,
  CommunityPostCreateDto,
  CrewAvailabilityDto,
  CrewCreateDto,
  CrewInvitationDto,
  CrewSearchQueryDto,
  CrewUpdateDto,
  NewcomerBuddyDto,
  PageQueryDto,
  ReactionDto,
} from './dto.js';

@Controller('v1')
export class CommunitiesController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly clubs: ClubsService,
    private readonly crews: CrewsService,
  ) {}

  // ------------------------------------------------------------------ Clubs

  @OptionalAuth()
  @AllowUnverified()
  @RateLimit({ limit: 60, windowSeconds: 60 })
  @Get('clubs')
  searchClubs(
    @Query() query: ClubSearchQueryDto,
    @Req() request: Request,
  ) {
    return this.clubs.search(
      request.principal?.userId ?? null,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Post('clubs')
  @UseInterceptors(IdempotencyInterceptor)
  @RateLimit({ limit: 10, windowSeconds: 3600 })
  createClub(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ClubCreateDto,
    @Req() request: Request,
  ) {
    return this.clubs.create(principal.userId, dto, requestOrigin(request, this.config));
  }

  @OptionalAuth()
  @AllowUnverified()
  @Get('clubs/:clubId')
  clubDetail(
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Req() request: Request,
  ) {
    return this.clubs.detail(
      clubId,
      request.principal?.userId ?? null,
      requestOrigin(request, this.config),
    );
  }

  @Patch('clubs/:clubId')
  updateClub(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Body() dto: ClubUpdateDto,
    @Req() request: Request,
  ) {
    return this.clubs.update(principal.userId, clubId, dto, requestOrigin(request, this.config));
  }

  @Post('clubs/:clubId/join')
  @HttpCode(202)
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  joinClub(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
  ) {
    return this.clubs.join(principal.userId, clubId);
  }

  @Post('clubs/:clubId/archive')
  @HttpCode(204)
  @RateLimit({ limit: 10, windowSeconds: 3600 })
  async archiveClub(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
  ): Promise<void> {
    await this.clubs.archive(principal.userId, clubId);
  }

  @Post('clubs/:clubId/leave')
  @HttpCode(204)
  async leaveClub(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
  ): Promise<void> {
    await this.clubs.leave(principal.userId, clubId);
  }

  @OptionalAuth()
  @Get('clubs/:clubId/members')
  members(
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Query() query: PageQueryDto & { role?: string; status?: string },
    @Req() request: Request,
  ) {
    return this.clubs.members(
      request.principal?.userId ?? null,
      clubId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Get('clubs/:clubId/members/requests')
  membershipRequests(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Req() request: Request,
  ) {
    return this.clubs.membershipRequests(
      principal.userId,
      clubId,
      requestOrigin(request, this.config),
    );
  }

  @Post('clubs/:clubId/members/:userId/accept')
  @HttpCode(204)
  async acceptMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.clubs.respondToRequest(principal.userId, clubId, userId, true);
  }

  @Post('clubs/:clubId/members/:userId/reject')
  @HttpCode(204)
  async rejectMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.clubs.respondToRequest(principal.userId, clubId, userId, false);
  }

  @Delete('clubs/:clubId/members/:userId')
  @HttpCode(204)
  async removeMemberByDelete(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.clubs.removeMember(principal.userId, clubId, userId, 'remove');
  }

  @Post('clubs/:clubId/members/:userId/suspend')
  @HttpCode(204)
  async suspendMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.clubs.removeMember(principal.userId, clubId, userId, 'suspend');
  }

  @Post('clubs/:clubId/members/:userId/ban')
  @HttpCode(204)
  async banMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.clubs.removeMember(principal.userId, clubId, userId, 'ban');
  }

  @Post('clubs/:clubId/members/:userId/reinstate')
  @HttpCode(204)
  async reinstateMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.clubs.removeMember(principal.userId, clubId, userId, 'reinstate');
  }

  @Put('clubs/:clubId/members/:userId/role')
  @HttpCode(204)
  async replaceRole(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Param('userId', UuidV7Pipe) userId: string,
    @Body() dto: ClubMemberRoleDto,
  ): Promise<void> {
    await this.clubs.setRole(principal.userId, clubId, userId, dto);
  }

  @Patch('clubs/:clubId/members/:userId/role')
  @HttpCode(204)
  async setRole(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Param('userId', UuidV7Pipe) userId: string,
    @Body() dto: ClubMemberRoleDto,
  ): Promise<void> {
    await this.clubs.setRole(principal.userId, clubId, userId, dto);
  }

  @Post('clubs/:clubId/members/:userId/buddy')
  @HttpCode(204)
  async setBuddy(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Param('userId', UuidV7Pipe) userId: string,
    @Body() dto: NewcomerBuddyDto,
  ): Promise<void> {
    await this.clubs.setBuddy(principal.userId, clubId, userId, dto);
  }

  @Post('clubs/:clubId/invitations')
  inviteToClub(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Body() dto: ClubInvitationDto,
    @Req() request: Request,
  ) {
    return this.clubs.invite(
      principal.userId,
      clubId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Get('me/club-invitations')
  myClubInvitations(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Req() request: Request,
  ) {
    return this.clubs.myInvitations(principal.userId, requestOrigin(request, this.config));
  }

  @Post('club-invitations/:invitationId/accept')
  @HttpCode(204)
  async acceptClubInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('invitationId', UuidV7Pipe) invitationId: string,
  ): Promise<void> {
    await this.clubs.respondToInvitation(principal.userId, invitationId, true);
  }

  @Post('club-invitations/:invitationId/decline')
  @HttpCode(204)
  async declineClubInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('invitationId', UuidV7Pipe) invitationId: string,
  ): Promise<void> {
    await this.clubs.respondToInvitation(principal.userId, invitationId, false);
  }

  @Get('clubs/:clubId/permissions')
  permissions(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
  ) {
    return this.clubs.permissions(principal.userId, clubId);
  }

  @Put('clubs/:clubId/permissions')
  @HttpCode(204)
  async updatePermissions(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Body() dto: ClubPermissionsUpdateDto,
  ): Promise<void> {
    await this.clubs.updatePermissions(principal.userId, clubId, dto);
  }

  @Get('clubs/:clubId/channels')
  channels(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
  ) {
    return this.clubs.channels(principal.userId, clubId);
  }

  @Post('clubs/:clubId/channels')
  createChannel(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Body() dto: ClubChannelCreateDto,
  ) {
    return this.clubs.createChannel(principal.userId, clubId, dto);
  }

  @Get('community-channels/:channelId/messages')
  messages(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('channelId', UuidV7Pipe) channelId: string,
    @Query() query: { before_seq?: number; limit?: number },
    @Req() request: Request,
  ) {
    return this.clubs.messages(
      principal.userId,
      channelId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Post('community-channels/:channelId/messages')
  postMessage(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('channelId', UuidV7Pipe) channelId: string,
    @Body() dto: ChannelMessageCreateDto,
    @Req() request: Request,
  ) {
    return this.clubs.postMessage(
      principal.userId,
      channelId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Get('clubs/:clubId/posts')
  posts(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Query() query: PageQueryDto,
    @Req() request: Request,
  ) {
    return this.clubs.posts(
      principal.userId,
      clubId,
      query,
      requestOrigin(request, this.config),
    );
  }

  @Post('clubs/:clubId/posts')
  createPost(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Body() dto: CommunityPostCreateDto,
    @Req() request: Request,
  ) {
    return this.clubs.createPost(
      principal.userId,
      clubId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Get('posts/:postId/comments')
  comments(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
    @Req() request: Request,
  ) {
    return this.clubs.comments(principal.userId, postId, requestOrigin(request, this.config));
  }

  @Post('posts/:postId/comments')
  @UseInterceptors(IdempotencyInterceptor)
  addComment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
    @Body() dto: CommentCreateDto,
    @Req() request: Request,
  ) {
    return this.clubs.addComment(
      principal.userId,
      postId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Post('posts/:postId/reactions')
  @HttpCode(204)
  async react(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
    @Body() dto: ReactionDto,
  ): Promise<void> {
    await this.clubs.react(principal.userId, postId, dto);
  }

  @Delete('posts/:postId/reactions/:reactionType')
  @HttpCode(204)
  async unreact(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
    @Param('reactionType') reactionType: string,
  ): Promise<void> {
    await this.clubs.unreact(principal.userId, postId, reactionType);
  }

  @OptionalAuth()
  @Get('clubs/:clubId/milestones')
  milestones(
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Req() request: Request,
  ) {
    return this.clubs.milestones(clubId, request.principal?.userId ?? null);
  }

  // ------------------------------------------------------------------ Crews

  @Get('crews')
  searchCrews(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: CrewSearchQueryDto,
    @Req() request: Request,
  ) {
    return this.crews.search(principal.userId, query, requestOrigin(request, this.config));
  }

  @Post('crews')
  @UseInterceptors(IdempotencyInterceptor)
  @RateLimit({ limit: 20, windowSeconds: 3600 })
  createCrew(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: CrewCreateDto,
    @Req() request: Request,
  ) {
    return this.crews.create(principal.userId, dto, requestOrigin(request, this.config));
  }

  @Get('crews/:crewId')
  crewDetail(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
    @Req() request: Request,
  ) {
    return this.crews.detail(crewId, principal.userId, requestOrigin(request, this.config));
  }

  @Patch('crews/:crewId')
  updateCrew(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
    @Body() dto: CrewUpdateDto,
    @Req() request: Request,
  ) {
    return this.crews.update(principal.userId, crewId, dto, requestOrigin(request, this.config));
  }

  @Post('crews/:crewId/join')
  @HttpCode(202)
  joinCrew(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
  ) {
    return this.crews.join(principal.userId, crewId);
  }

  @Post('crews/:crewId/leave')
  @HttpCode(204)
  async leaveCrew(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
  ): Promise<void> {
    await this.crews.leave(principal.userId, crewId);
  }

  @Get('crews/:crewId/members')
  crewMembers(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
    @Req() request: Request,
  ) {
    return this.crews.members(principal.userId, crewId, requestOrigin(request, this.config));
  }

  @Get('crews/:crewId/requests')
  crewRequests(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
    @Req() request: Request,
  ) {
    return this.crews.requests(principal.userId, crewId, requestOrigin(request, this.config));
  }

  @Post('crews/:crewId/members/:userId/accept')
  @HttpCode(204)
  async acceptCrewMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.crews.respondToRequest(principal.userId, crewId, userId, true);
  }

  @Post('crews/:crewId/members/:userId/reject')
  @HttpCode(204)
  async rejectCrewMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.crews.respondToRequest(principal.userId, crewId, userId, false);
  }

  @Delete('crews/:crewId/members/:userId')
  @HttpCode(204)
  async removeCrewMemberByDelete(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.crews.removeMember(principal.userId, crewId, userId);
  }

  @Post('crews/:crewId/invitations')
  inviteToCrew(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
    @Body() dto: CrewInvitationDto,
    @Req() request: Request,
  ) {
    return this.crews.invite(
      principal.userId,
      crewId,
      dto,
      requestOrigin(request, this.config),
    );
  }

  @Get('me/crew-invitations')
  myCrewInvitations(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Req() request: Request,
  ) {
    return this.crews.myInvitations(principal.userId, requestOrigin(request, this.config));
  }

  @Post('crew-invitations/:invitationId/accept')
  @HttpCode(204)
  async acceptCrewInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('invitationId', UuidV7Pipe) invitationId: string,
  ): Promise<void> {
    await this.crews.respondToInvitation(principal.userId, invitationId, true);
  }

  @Post('crew-invitations/:invitationId/decline')
  @HttpCode(204)
  async declineCrewInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('invitationId', UuidV7Pipe) invitationId: string,
  ): Promise<void> {
    await this.crews.respondToInvitation(principal.userId, invitationId, false);
  }

  @Get('crews/:crewId/channels')
  crewChannels(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
  ) {
    return this.crews.channels(principal.userId, crewId);
  }

  @Get('crews/:crewId/availability')
  crewAvailability(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
  ) {
    return this.crews.availability(principal.userId, crewId);
  }

  @Put('crews/:crewId/availability')
  crewAvailabilityUpdate(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
    @Body() dto: CrewAvailabilityDto,
  ) {
    return this.crews.replaceAvailability(principal.userId, crewId, dto);
  }
}
