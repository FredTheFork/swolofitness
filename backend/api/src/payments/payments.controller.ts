import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseInterceptors,
} from '@nestjs/common';
import { uuidv7 } from '@swolo/platform';
import type { Request } from 'express';
import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import { CurrentPrincipal, Idempotent, Public, RateLimit } from '../common/http/decorators.js';
import { IdempotencyInterceptor } from '../common/http/idempotency.interceptor.js';
import { UuidV7Pipe } from '../common/http/uuid.pipe.js';
import {
  OrderCreateDto,
  PageQueryDto,
  ProductQueryDto,
  RefundRequestDto,
  StoreVerifyDto,
  SubscriptionCancelDto,
} from './dto.js';
import { PaymentsService } from './payments.service.js';

function platformHeader(request: Request): string | undefined {
  const value = request.header('x-client-platform');
  return value === 'ios' || value === 'android' ? value : undefined;
}

@Controller('v1')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('products')
  listProducts(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: ProductQueryDto,
    @Req() request: Request,
  ) {
    return this.payments.listProducts(
      principal.userId,
      query.platform ?? platformHeader(request),
      query.kind,
    );
  }

  @Get('products/:productId')
  getProduct(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('productId', UuidV7Pipe) productId: string,
    @Query() query: ProductQueryDto,
    @Req() request: Request,
  ) {
    return this.payments.getProduct(
      principal.userId,
      productId,
      query.platform ?? platformHeader(request),
    );
  }

  @Post('orders')
  @HttpCode(201)
  @Idempotent()
  @RateLimit({ limit: 30, windowSeconds: 3600 })
  @UseInterceptors(IdempotencyInterceptor)
  createOrder(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: OrderCreateDto,
    @Req() request: Request,
  ) {
    return this.payments.createOrder(
      principal.userId,
      dto,
      request.header('idempotency-key') ?? uuidv7(),
      platformHeader(request),
    );
  }

  @Get('orders/:orderId')
  getOrder(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('orderId', UuidV7Pipe) orderId: string,
  ) {
    return this.payments.getOrder(principal.userId, orderId);
  }

  @Post('store/verify')
  @HttpCode(200)
  @RateLimit({ limit: 60, windowSeconds: 3600 })
  verifyStore(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: StoreVerifyDto,
  ) {
    return this.payments.verifyStorePurchase(principal.userId, dto);
  }

  @Get('orders/:orderId/receipt')
  getReceipt(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('orderId', UuidV7Pipe) orderId: string,
  ) {
    return this.payments.receipt(principal.userId, orderId);
  }

  @Post('orders/:orderId/receipt/email')
  @HttpCode(202)
  @RateLimit({ limit: 5, windowSeconds: 3600 })
  emailReceipt(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('orderId', UuidV7Pipe) orderId: string,
  ) {
    return this.payments.emailReceipt(principal.userId, orderId);
  }

  @Get('subscriptions/me')
  getSubscription(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.payments.entitlementState(principal.userId);
  }

  @Post('subscriptions/me/cancel')
  @HttpCode(200)
  cancelSubscription(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: SubscriptionCancelDto,
  ) {
    return this.payments.cancelSubscription(principal.userId, dto.immediate === true);
  }

  @Get('payments/:paymentId')
  getPayment(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('paymentId', UuidV7Pipe) paymentId: string,
  ) {
    return this.payments.getPayment(principal.userId, paymentId);
  }

  @Post('payments/:paymentId/refund')
  @HttpCode(202)
  @Idempotent()
  @RateLimit({ limit: 20, windowSeconds: 3600 })
  @UseInterceptors(IdempotencyInterceptor)
  refund(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('paymentId', UuidV7Pipe) paymentId: string,
    @Body() dto: RefundRequestDto,
  ) {
    return this.payments.refund(principal.userId, paymentId, dto);
  }

  @Get('payouts')
  payouts(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() query: PageQueryDto,
  ) {
    return this.payments.payouts(principal.userId, query);
  }

  @Get('professional/me/connect')
  getConnect(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.payments.connectStatus(principal.userId);
  }

  @Post('professional/me/connect')
  @HttpCode(201)
  @Idempotent()
  @UseInterceptors(IdempotencyInterceptor)
  connect(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.payments.connect(principal.userId);
  }

  @Public()
  @Post('webhooks/stripe')
  @HttpCode(200)
  stripeWebhook(@Req() request: Request & { rawBody?: Buffer }) {
    return this.payments.handleStripeWebhook(
      request.rawBody ?? Buffer.from(JSON.stringify(request.body)),
      request.header('stripe-signature'),
    );
  }

  @Public()
  @Post('webhooks/apple')
  @HttpCode(200)
  appleWebhook(@Body() body: unknown) {
    return this.payments.handleAppleNotification(body);
  }

  @Public()
  @Post('webhooks/google')
  @HttpCode(200)
  googleWebhook(@Body() body: unknown, @Req() request: Request) {
    const queryToken =
      typeof request.query.token === 'string' ? request.query.token : undefined;
    return this.payments.handleGoogleNotification(
      body,
      request.header('x-swolo-rtdn-token') ?? queryToken,
    );
  }
}
