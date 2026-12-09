import { Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { CurrentPrincipal } from '../common/http/decorators.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import { PageQueryDto } from '../messaging/dto.js';

@Controller('v1/notifications')
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: PageQueryDto,
  ) {
    return this.notifications.list(principal.userId, Math.min(query.limit ?? 30, 50), query.cursor);
  }

  @Get('unread-count')
  unread(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.notifications.unreadCount(principal.userId);
  }

  @Get(':notificationId/deliveries')
  deliveries(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('notificationId', UuidV7Pipe) notificationId: string,
  ) {
    return this.notifications.deliveries(principal.userId, notificationId);
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    await this.notifications.markAllRead(principal.userId);
  }

  @Post(':notificationId/read')
  @HttpCode(204)
  async read(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('notificationId', UuidV7Pipe) notificationId: string,
  ): Promise<void> {
    await this.notifications.markRead(principal.userId, notificationId);
  }
}
