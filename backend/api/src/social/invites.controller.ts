import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { AllowUnverified, CurrentPrincipal, Public, RateLimit } from '../common/http/decorators.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { InviteAcceptDto, InviteCreateDto } from './dto.js';
import { InvitesService } from './invites.service.js';

@Controller('v1/invites')
export class InvitesController {
  constructor(@Inject(InvitesService) private readonly invites: InvitesService) {}

  @AllowUnverified()
  @Post()
  @RateLimit({ limit: 10, windowSeconds: 3600 })
  create(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() dto: InviteCreateDto) {
    return this.invites.create(principal.userId, {
      max_uses: dto.max_uses ?? 1,
      expires_in_days: dto.expires_in_days ?? 30,
    });
  }

  @AllowUnverified()
  @Get('me')
  list(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.invites.list(principal.userId);
  }

  @AllowUnverified()
  @Post('accept')
  @HttpCode(200)
  @RateLimit({ limit: 20, windowSeconds: 3600 })
  accept(@CurrentPrincipal() principal: AuthenticatedPrincipal, @Body() dto: InviteAcceptDto) {
    return this.invites.accept(principal.userId, dto.code);
  }

  @Public()
  @Get(':code')
  preview(@Param('code') code: string) {
    return this.invites.preview(code);
  }

  @AllowUnverified()
  @Delete(':inviteId')
  @HttpCode(204)
  async revoke(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('inviteId', UuidV7Pipe) inviteId: string,
  ): Promise<void> {
    await this.invites.revoke(principal.userId, inviteId);
  }
}
