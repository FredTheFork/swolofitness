import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../tokens.js';
import { RateLimit } from '../common/http/decorators.js';
import { requestOrigin } from '../common/http/origin.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PageQueryDto, PayoutRunDto, ProductAdminCreateDto, ProductAdminUpdateDto } from '../payments/dto.js';
import { ProfessionalService } from '../professional/professional.service.js';
import {
  ProfessionalDecisionDto,
  QualificationDecisionDto,
} from '../professional/dto.js';
import { StaffAuthGuard } from './staff-auth.guard.js';
import { requireStaff, type StaffPrincipal } from './principal.js';

function currentStaff(request: Request): StaffPrincipal {
  return requireStaff(request);
}

@UseGuards(StaffAuthGuard)
@Controller('v1/admin')
export class StaffMarketplaceController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly professional: ProfessionalService,
    private readonly payments: PaymentsService,
  ) {}

  @Get('professional-applications')
  applications(@Query() query: PageQueryDto, @Req() request: Request) {
    return this.professional.adminApplications(query, requestOrigin(request, this.config));
  }

  @Post('professional-applications/:userId/decision')
  @HttpCode(200)
  decide(
    @Req() request: Request,
    @Param('userId', UuidV7Pipe) userId: string,
    @Body() dto: ProfessionalDecisionDto,
  ) {
    return this.professional.adminDecision(currentStaff(request).staffId, userId, dto);
  }

  @Post('professional-qualifications/:qualificationId/decision')
  @HttpCode(200)
  decideQualification(
    @Req() request: Request,
    @Param('qualificationId', UuidV7Pipe) qualificationId: string,
    @Body() dto: QualificationDecisionDto,
  ) {
    return this.professional.adminQualificationDecision(
      currentStaff(request).staffId,
      qualificationId,
      dto,
    );
  }

  @Post('payouts/run')
  @HttpCode(202)
  @RateLimit({ limit: 10, windowSeconds: 3600 })
  runPayouts(@Body() dto: PayoutRunDto) {
    return this.payments.runPayouts(dto.period_start, dto.period_end);
  }

  @Get('finance/summary')
  finance() {
    return this.payments.financeSummary();
  }

  @Post('products')
  @HttpCode(201)
  createProduct(@Req() request: Request, @Body() dto: ProductAdminCreateDto) {
    return this.payments.createProduct(currentStaff(request).staffId, dto);
  }

  @Patch('products/:productId')
  updateProduct(
    @Req() request: Request,
    @Param('productId', UuidV7Pipe) productId: string,
    @Body() dto: ProductAdminUpdateDto,
  ) {
    return this.payments.updateProduct(currentStaff(request).staffId, productId, dto);
  }
}
