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
  MomentCommentDto,
  MomentCreateDto,
  MomentListQueryDto,
  MomentReactionDto,
  MomentReactionStateDto,
} from './moments.dto.js';
import { MomentsService } from './moments.service.js';

@Controller('v1')
export class MomentsController {
  constructor(@Inject(MomentsService) private readonly moments: MomentsService) {}

  @Get('moments')
  list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: MomentListQueryDto,
  ) {
    return this.moments.list(principal.userId, query);
  }

  @Post('moments')
  @RateLimit({ limit: 20, windowSeconds: 3600 })
  create(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: MomentCreateDto,
  ) {
    return this.moments.create(principal.userId, dto);
  }

  @Get('moments/prompt')
  prompt(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query('club_id') clubId?: string,
  ) {
    return this.moments.prompt(principal.userId, clubId);
  }

  @Get('moments/:momentId')
  get(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('momentId', UuidV7Pipe) momentId: string,
  ) {
    return this.moments.get(principal.userId, momentId);
  }

  @Delete('moments/:momentId')
  @HttpCode(204)
  async delete(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('momentId', UuidV7Pipe) momentId: string,
  ): Promise<void> {
    await this.moments.delete(principal.userId, momentId);
  }

  @Get('moments/:momentId/comments')
  comments(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('momentId', UuidV7Pipe) momentId: string,
  ) {
    return this.moments.comments(principal.userId, momentId);
  }

  @Post('moments/:momentId/comments')
  comment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('momentId', UuidV7Pipe) momentId: string,
    @Body() dto: MomentCommentDto,
  ) {
    return this.moments.comment(principal.userId, momentId, dto);
  }

  @Delete('moment-comments/:commentId')
  @HttpCode(204)
  async deleteComment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('commentId', UuidV7Pipe) commentId: string,
  ): Promise<void> {
    await this.moments.deleteComment(principal.userId, commentId);
  }

  @Post('moments/:momentId/reactions')
  @HttpCode(204)
  async setReaction(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('momentId', UuidV7Pipe) momentId: string,
    @Body() dto: MomentReactionStateDto,
  ): Promise<void> {
    if (dto.active) await this.moments.react(principal.userId, momentId, dto.reaction);
    else await this.moments.unreact(principal.userId, momentId, dto.reaction);
  }

  @Patch('moments/:momentId/reactions')
  @HttpCode(204)
  async react(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('momentId', UuidV7Pipe) momentId: string,
    @Body() dto: MomentReactionDto,
  ): Promise<void> {
    await this.moments.react(principal.userId, momentId, dto.reaction_type);
  }

  @Delete('moments/:momentId/reactions/:reactionType')
  @HttpCode(204)
  async unreact(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('momentId', UuidV7Pipe) momentId: string,
    @Param('reactionType') reactionType: string,
  ): Promise<void> {
    await this.moments.unreact(principal.userId, momentId, reactionType);
  }
}
