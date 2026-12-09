import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { AllowUnverified, CurrentPrincipal } from '../common/http/decorators.js';
import { AuthService } from '../auth/auth.service.js';
import { RegisterDeviceDto } from '../auth/dto.js';

@Controller('v1/devices')
export class DevicesController {
  constructor(private readonly auth: AuthService) {}

  @AllowUnverified()
  @Post()
  @HttpCode(200)
  async register(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: RegisterDeviceDto,
  ): Promise<{ device_id: string }> {
    return { device_id: await this.auth.registerDevice(principal.userId, dto) };
  }
}
