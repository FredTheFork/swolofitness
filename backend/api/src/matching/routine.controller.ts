import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
} from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { CurrentPrincipal, RateLimit } from '../common/http/decorators.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { RoutineUpdateDto } from './dto.js';
import { RoutineService } from './routine.service.js';

@Controller('v1/me/routine')
export class RoutineController {
  constructor(private readonly routine: RoutineService) {}

  @Get()
  get(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.routine.get(principal.userId);
  }

  @Patch()
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  update(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: RoutineUpdateDto,
  ) {
    return this.routine.update(principal.userId, dto);
  }

  @Delete()
  @HttpCode(204)
  async reset(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<void> {
    await this.routine.reset(principal.userId);
  }

  @Delete('signals/:signalId')
  @HttpCode(204)
  async remove(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('signalId', UuidV7Pipe) signalId: string,
  ): Promise<void> {
    await this.routine.removeSignal(principal.userId, signalId);
  }
}
