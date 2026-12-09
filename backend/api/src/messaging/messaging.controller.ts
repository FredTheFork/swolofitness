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
  Query,
} from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { CurrentPrincipal, RateLimit } from '../common/http/decorators.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import {
  ArchiveDto,
  ConversationCreateDto,
  ConversationInviteDto,
  ConversationListQueryDto,
  ConversationMemberDto,
  ConversationRoleDto,
  ConversationUpdateDto,
  DeliveredStateDto,
  MessageCreateDto,
  MessageEditDto,
  MessageQueryDto,
  MuteDto,
  MuteLegacyDto,
  ReactionDto,
  ReactionStateDto,
  ReadStateDto,
  RequestListQueryDto,
} from './dto.js';
import { MessagingService } from './messaging.service.js';

@Controller('v1')
export class MessagingController {
  constructor(@Inject(MessagingService) private readonly messaging: MessagingService) {}

  @Get('conversations')
  list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: ConversationListQueryDto,
  ) {
    return this.messaging.list(principal.userId, query);
  }

  @Post('conversations')
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: ConversationCreateDto,
  ) {
    return this.messaging.create(principal.userId, dto);
  }

  @Get('conversation-invites')
  invites(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.messaging.incomingInvites(principal.userId);
  }

  @Get('message-requests')
  requests(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: RequestListQueryDto,
  ) {
    return this.messaging.requests(principal.userId, query);
  }

  @Post('message-requests/:requestId/accept')
  @HttpCode(204)
  async acceptRequest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('requestId', UuidV7Pipe) requestId: string,
  ): Promise<void> {
    await this.messaging.acceptRequest(principal.userId, requestId);
  }

  @Post('message-requests/:requestId/decline')
  @HttpCode(204)
  async declineRequest(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('requestId', UuidV7Pipe) requestId: string,
  ): Promise<void> {
    await this.messaging.declineRequest(principal.userId, requestId);
  }

  @Get('conversations/:conversationId')
  get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
  ) {
    return this.messaging.get(principal.userId, conversationId);
  }

  @Patch('conversations/:conversationId')
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Body() dto: ConversationUpdateDto,
  ) {
    return this.messaging.update(principal.userId, conversationId, dto);
  }

  @Get('conversations/:conversationId/messages')
  messages(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Query() query: MessageQueryDto,
  ) {
    return this.messaging.messages(principal.userId, conversationId, query);
  }

  @Post('conversations/:conversationId/messages')
  @RateLimit({ limit: 120, windowSeconds: 60 })
  send(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Body() dto: MessageCreateDto,
  ) {
    return this.messaging.send(principal.userId, conversationId, dto);
  }

  @Post('conversations/:conversationId/read')
  @HttpCode(204)
  read(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Body() dto: ReadStateDto,
  ) {
    return this.messaging.read(principal.userId, conversationId, dto.last_read_seq);
  }

  @Post('conversations/:conversationId/delivered')
  @HttpCode(200)
  delivered(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Body() dto: DeliveredStateDto,
  ) {
    return this.messaging.delivered(principal.userId, conversationId, dto.last_delivered_seq);
  }

  @Post('conversations/:conversationId/mute')
  muteLegacy(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Body() dto: MuteLegacyDto,
  ) {
    const minutes = dto.until
      ? Math.max(0, Math.min(43_200, Math.ceil((Date.parse(dto.until) - Date.now()) / 60_000)))
      : undefined;
    return this.messaging.mute(principal.userId, conversationId, {
      muted: dto.muted,
      ...(minutes !== undefined ? { minutes } : {}),
    });
  }

  @Patch('conversations/:conversationId/mute')
  mute(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Body() dto: MuteDto,
  ) {
    return this.messaging.mute(principal.userId, conversationId, dto);
  }

  @Post('conversations/:conversationId/archive')
  @HttpCode(204)
  async archive(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Body() dto: ArchiveDto,
  ): Promise<void> {
    await this.messaging.archive(principal.userId, conversationId, dto.archived);
  }

  @Get('conversations/:conversationId/members')
  members(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
  ) {
    return this.messaging.members(principal.userId, conversationId);
  }

  @Post('conversations/:conversationId/members')
  @HttpCode(204)
  async addMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Body() dto: ConversationMemberDto,
  ): Promise<void> {
    await this.messaging.addMember(principal.userId, conversationId, dto);
  }

  @Patch('conversations/:conversationId/members/:userId')
  @HttpCode(204)
  async setRole(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Param('userId', UuidV7Pipe) userId: string,
    @Body() dto: ConversationRoleDto,
  ): Promise<void> {
    await this.messaging.setRole(principal.userId, conversationId, userId, dto.role);
  }

  @Delete('conversations/:conversationId/members/:userId')
  @HttpCode(204)
  async removeMember(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Param('userId', UuidV7Pipe) userId: string,
  ): Promise<void> {
    await this.messaging.removeMember(principal.userId, conversationId, userId);
  }

  @Post('conversations/:conversationId/invites')
  invite(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
    @Body() dto: ConversationInviteDto,
  ) {
    return this.messaging.invite(principal.userId, conversationId, dto);
  }

  @Post('conversation-invites/:inviteId/accept')
  acceptInvite(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('inviteId', UuidV7Pipe) inviteId: string,
  ) {
    return this.messaging.acceptInvite(principal.userId, inviteId);
  }

  @Post('conversation-invites/:inviteId/decline')
  @HttpCode(204)
  async declineInvite(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('inviteId', UuidV7Pipe) inviteId: string,
  ): Promise<void> {
    await this.messaging.declineInvite(principal.userId, inviteId);
  }

  @Post('conversations/:conversationId/leave')
  @HttpCode(204)
  async leave(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('conversationId', UuidV7Pipe) conversationId: string,
  ): Promise<void> {
    await this.messaging.leave(principal.userId, conversationId);
  }

  @Patch('messages/:messageId')
  edit(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('messageId', UuidV7Pipe) messageId: string,
    @Body() dto: MessageEditDto,
  ) {
    return this.messaging.edit(principal.userId, messageId, dto);
  }

  @Delete('messages/:messageId')
  @HttpCode(204)
  async delete(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('messageId', UuidV7Pipe) messageId: string,
  ): Promise<void> {
    await this.messaging.delete(principal.userId, messageId);
  }

  @Post('messages/:messageId/reactions')
  @HttpCode(204)
  async setReaction(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('messageId', UuidV7Pipe) messageId: string,
    @Body() dto: ReactionStateDto,
  ): Promise<void> {
    if (dto.active) await this.messaging.react(principal.userId, messageId, dto.reaction);
    else await this.messaging.unreact(principal.userId, messageId, dto.reaction);
  }

  @Patch('messages/:messageId/reactions')
  @HttpCode(204)
  async addReaction(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('messageId', UuidV7Pipe) messageId: string,
    @Body() dto: ReactionDto,
  ): Promise<void> {
    await this.messaging.react(principal.userId, messageId, dto.reaction);
  }

  @Delete('messages/:messageId/reactions/:reaction')
  @HttpCode(204)
  async removeReaction(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('messageId', UuidV7Pipe) messageId: string,
    @Param('reaction') reaction: string,
  ): Promise<void> {
    await this.messaging.unreact(principal.userId, messageId, reaction);
  }
}
