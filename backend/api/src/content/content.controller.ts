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
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import {
  AllowUnverified,
  CurrentPrincipal,
  OptionalAuth,
  RateLimit,
} from '../common/http/decorators.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import {
  CommentCreateDto,
  FeedQueryDto,
  PostCreateDto,
  PostEditDto,
  ReactionCreateDto,
  ShareCreateDto,
} from './content.dto.js';
import { ContentService } from './content.service.js';

@Controller('v1')
export class ContentController {
  constructor(@Inject(ContentService) private readonly content: ContentService) {}

  @Get('feed/home')
  home(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Query() query: FeedQueryDto) {
    return this.content.home(principal.userId, query);
  }

  @Get('feed/following')
  following(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Query() query: FeedQueryDto) {
    return this.content.following(principal.userId, query);
  }

  @Get('feed/clubs/:clubId')
  club(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('clubId', UuidV7Pipe) clubId: string,
    @Query() query: FeedQueryDto,
  ) {
    return this.content.club(principal.userId, clubId, query);
  }

  @Get('feed/crews/:crewId')
  crew(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('crewId', UuidV7Pipe) crewId: string,
    @Query() query: FeedQueryDto,
  ) {
    return this.content.crew(principal.userId, crewId, query);
  }

  @OptionalAuth()
  @AllowUnverified()
  @Get('feed/venues/:venueId')
  venue(
    @Param('venueId', UuidV7Pipe) venueId: string,
    @Query() query: FeedQueryDto,
    @Req() request: Request,
  ) {
    return this.content.venue(request.principal?.userId ?? null, venueId, query);
  }

  @OptionalAuth()
  @AllowUnverified()
  @Get('feed/users/:userId')
  profile(
    @Param('userId', UuidV7Pipe) userId: string,
    @Query() query: FeedQueryDto,
    @Req() request: Request,
  ) {
    return this.content.profile(request.principal?.userId ?? null, userId, query);
  }

  @Get('feed/events/:eventId')
  event(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('eventId', UuidV7Pipe) eventId: string,
    @Query() query: FeedQueryDto,
  ) {
    return this.content.event(principal.userId, eventId, query);
  }

  @OptionalAuth()
  @AllowUnverified()
  @Get('content/saved')
  saved(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Query() query: FeedQueryDto) {
    return this.content.saved(principal.userId, query);
  }

  /** Canonical feed-scoped alias; both paths return the same list. */
  @OptionalAuth()
  @AllowUnverified()
  @Get('feed/saved')
  savedFromFeed(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: FeedQueryDto,
  ) {
    return this.content.saved(principal.userId, query);
  }

  @OptionalAuth()
  @AllowUnverified()
  @Get('hashtags/:slug')
  hashtag(
    @Param('slug') slug: string,
    @Query() query: FeedQueryDto,
    @Req() request: Request,
  ) {
    return this.content.hashtag(request.principal?.userId ?? null, slug, query);
  }

  @Post('posts')
  @RateLimit({ limit: 20, windowSeconds: 3600 })
  create(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() dto: PostCreateDto) {
    return this.content.create(principal.userId, dto);
  }

  @OptionalAuth()
  @AllowUnverified()
  @Get('posts/:postId')
  get(
    @Param('postId', UuidV7Pipe) postId: string,
    @Req() request: Request,
  ) {
    return this.content.get(request.principal?.userId ?? null, postId);
  }

  @Patch('posts/:postId')
  edit(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
    @Body() dto: PostEditDto,
  ) {
    return this.content.edit(principal.userId, postId, dto);
  }

  @Delete('posts/:postId')
  @HttpCode(204)
  async delete(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
  ): Promise<void> {
    await this.content.delete(principal.userId, postId);
  }

  @Get('posts/:postId/comments')
  comments(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
  ) {
    return this.content.comments(principal.userId, postId);
  }

  @Post('posts/:postId/comments')
  createComment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
    @Body() dto: CommentCreateDto,
  ) {
    return this.content.comment(principal.userId, postId, dto);
  }

  @Delete('comments/:commentId')
  @HttpCode(204)
  async deleteComment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('commentId', UuidV7Pipe) commentId: string,
  ): Promise<void> {
    await this.content.deleteComment(principal.userId, commentId);
  }

  @Post('posts/:postId/reactions')
  @HttpCode(204)
  async react(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
    @Body() dto: ReactionCreateDto,
  ): Promise<void> {
    await this.content.react(principal.userId, postId, dto.reaction_type);
  }

  @Delete('posts/:postId/reactions/:reactionType')
  @HttpCode(204)
  async unreact(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
    @Param('reactionType') reactionType: string,
  ): Promise<void> {
    await this.content.unreact(principal.userId, postId, reactionType);
  }

  @Post('posts/:postId/save')
  @HttpCode(204)
  async save(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
  ): Promise<void> {
    await this.content.save(principal.userId, postId);
  }

  @Delete('posts/:postId/save')
  @HttpCode(204)
  async unsave(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
  ): Promise<void> {
    await this.content.unsave(principal.userId, postId);
  }

  @Post('posts/:postId/hide')
  @HttpCode(204)
  async hide(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
  ): Promise<void> {
    await this.content.hide(principal.userId, postId);
  }

  @Post('posts/:postId/share')
  share(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('postId', UuidV7Pipe) postId: string,
    @Body() dto: ShareCreateDto,
  ) {
    return this.content.share(principal.userId, postId, dto);
  }
}
