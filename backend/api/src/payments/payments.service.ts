import { timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7, type AppConfig } from '@swolo/platform';
import { AuditService } from '../common/audit/audit.service.js';
import { Errors } from '../common/app-error.js';
import { clampLimit, decodeCursor, encodeCursor, page } from '../common/http/pagination.js';
import { JOB_QUEUE, type JobQueue } from '../common/jobs/job-queue.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import { APP_CONFIG } from '../tokens.js';
import type {
  OrderCreateDto,
  PageQueryDto,
  RefundRequestDto,
  StoreVerifyDto,
} from './dto.js';
import {
  createPaymentProvider,
  FakePaymentProvider,
  StripePaymentProvider,
  type PaymentProvider,
} from './payment-provider.js';
import {
  createStoreBillingProvider,
  StoreBillingProviderRouter,
  type StoreNotification,
  type StorePurchase,
} from './store-billing.js';

type Rail = 'external' | 'storekit' | 'play_billing' | 'free';
type Platform = 'ios' | 'android';

interface ProductRow {
  id: string;
  owner_type: string;
  owner_id: string;
  kind: string;
  name: string;
  amount_minor: string;
  currency_code: string;
  store_product_id: string | null;
  entitlement_key: string | null;
  is_active: boolean;
}

interface OrderRow {
  id: string;
  buyer_id: string;
  product_id: string;
  booking_id: string | null;
  amount_minor: string;
  currency_code: string;
  rail: string;
  state: string;
  platform: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
}

interface PaymentRow {
  id: string;
  order_id: string;
  provider: string;
  provider_reference: string;
  amount_minor: string;
  currency_code: string;
  state: string;
  captured_at: Date | null;
  created_at: Date;
}

const DEFAULT_SUBSCRIPTION_DAYS = 30;

function money(amountMinor: string | number, currency: string) {
  return { amount_minor: Number(amountMinor), currency };
}

function timingSafeStringEqual(provided: string, expected: string): boolean {
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function formatMoney(amountMinor: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(
      amountMinor / 100,
    );
  } catch {
    return `${(amountMinor / 100).toFixed(2)} ${currency}`;
  }
}

function validPlatform(value: string | undefined): Platform | undefined {
  return value === 'ios' || value === 'android' ? value : undefined;
}

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(JOB_QUEUE) private readonly jobs: JobQueue,
  ) {}

  private paymentProvider(providerName?: string): PaymentProvider {
    if (providerName === 'fake') return new FakePaymentProvider();
    if (providerName === 'stripe') return new StripePaymentProvider(this.config);
    return createPaymentProvider(this.config);
  }

  private async productRow(productId: string): Promise<ProductRow> {
    const result = await this.database.query<ProductRow>(
      `SELECT id, owner_type, owner_id, kind, name, amount_minor::text,
              currency_code, store_product_id, entitlement_key, is_active
         FROM product WHERE id = $1`,
      [productId],
    );
    const row = result.rows[0];
    if (!row || !row.is_active) throw Errors.notFound('Product not found');
    return row;
  }

  private async assertPurchasable(product: ProductRow): Promise<void> {
    if (product.owner_type !== 'service') return;
    const service = await this.database.query(
      `SELECT 1
         FROM professional_service s
         JOIN professional_profile p ON p.user_id = s.user_id
        WHERE s.product_id = $1
          AND s.is_active = true
          AND p.status = 'verified'
          AND (p.verified_until IS NULL OR p.verified_until > now())`,
      [product.id],
    );
    if (!service.rows[0]) throw Errors.notFound('Product not found');
  }

  private async railFor(
    userId: string,
    productKind: string,
    platform: Platform | undefined,
  ): Promise<Rail> {
    const country = await this.database.query<{ country_code: string | null }>(
      `SELECT p.country_code FROM profile p WHERE p.user_id = $1`,
      [userId],
    );
    const region = country.rows[0]?.country_code?.toUpperCase();
    const result = await this.database.query<{ rail: string }>(
      `SELECT rail
         FROM purchase_classification
        WHERE product_kind = $1
          AND (region = $2 OR region = 'GLOBAL')
          AND valid_from <= now()
          AND (valid_to IS NULL OR valid_to > now())
        ORDER BY (region = $2) DESC, valid_from DESC
        LIMIT 1`,
      [productKind, region ?? 'GLOBAL'],
    );
    const rail = result.rows[0]?.rail;
    if (!rail) throw Errors.conflict('purchase_rail_missing', 'No billing rail is configured for this product');
    if (rail === 'free' || rail === 'offline') return 'free';
    if (rail === 'external' || rail === 'stripe') return 'external';
    if (rail === 'play_billing') return 'play_billing';
    if (rail === 'store_iap') {
      if (!platform) {
        throw Errors.validation([
          {
            field: 'platform',
            code: 'required',
            message: 'platform is required to resolve store billing',
          },
        ]);
      }
      return platform === 'android' ? 'play_billing' : 'storekit';
    }
    return 'external';
  }

  async railForProduct(
    viewerId: string,
    productKind: string,
    platform?: 'ios' | 'android',
    ownerId?: string,
  ): Promise<Rail> {
    if (ownerId) {
      const owner = await this.database.query('SELECT 1 FROM professional_profile WHERE user_id = $1', [
        ownerId,
      ]);
      if (!owner.rows[0]) throw Errors.notFound('Professional not found');
    }
    return this.railFor(viewerId, productKind, platform);
  }

  /**
   * The purchasable catalogue. A client lists products here, then maps each
   * `store_product_id` to the store's own product before starting a purchase.
   * Retired and unverified-professional products are excluded.
   */
  async listProducts(userId: string, platformValue?: string, kind?: string) {
    const platform = validPlatform(platformValue);
    const result = await this.database.query<ProductRow>(
      `SELECT id, owner_type, owner_id, kind, name, amount_minor::text,
              currency_code, store_product_id, entitlement_key, is_active
         FROM product
        WHERE is_active = true
          AND ($1::text IS NULL OR kind = $1)
        ORDER BY kind, name, id
        LIMIT 100`,
      [kind ?? null],
    );
    const items = [];
    for (const product of result.rows) {
      try {
        await this.assertPurchasable(product);
        items.push({
          id: product.id,
          owner_type: product.owner_type,
          owner_id: product.owner_id,
          kind: product.kind,
          name: product.name,
          price: money(product.amount_minor, product.currency_code),
          purchase_rail: await this.railFor(userId, product.kind, platform),
          store_product_id: product.store_product_id,
          entitlement_key: product.entitlement_key,
          is_active: product.is_active,
        });
      } catch {
        // A product whose service or professional is no longer purchasable is
        // omitted rather than failed, so one stale row cannot break the list.
      }
    }
    return { items };
  }

  async getProduct(userId: string, productId: string, platformValue?: string) {
    const platform = validPlatform(platformValue);
    const product = await this.productRow(productId);
    await this.assertPurchasable(product);
    return {
      id: product.id,
      owner_type: product.owner_type,
      owner_id: product.owner_id,
      kind: product.kind,
      name: product.name,
      price: money(product.amount_minor, product.currency_code),
      purchase_rail: await this.railFor(userId, product.kind, platform),
      store_product_id: product.store_product_id,
      is_active: product.is_active,
    };
  }

  private async orderRow(orderId: string): Promise<OrderRow> {
    const result = await this.database.query<OrderRow>(
      `SELECT id, buyer_id, product_id, booking_id, amount_minor::text, currency_code,
              rail, state, platform, metadata, created_at
         FROM payment_order WHERE id = $1`,
      [orderId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Order not found');
    return row;
  }

  private async latestPayment(orderId: string): Promise<PaymentRow | null> {
    const result = await this.database.query<PaymentRow>(
      `SELECT id, order_id, provider, provider_reference, amount_minor::text,
              currency_code, state, captured_at, created_at
         FROM payment WHERE order_id = $1
         ORDER BY created_at DESC LIMIT 1`,
      [orderId],
    );
    return result.rows[0] ?? null;
  }

  private async orderResponse(order: OrderRow) {
    const payment = await this.latestPayment(order.id);
    return {
      id: order.id,
      product_id: order.product_id,
      booking_id: order.booking_id,
      amount: money(order.amount_minor, order.currency_code),
      state: order.state,
      purchase_rail:
        order.rail === 'store_iap'
          ? order.platform === 'android'
            ? 'play_billing'
            : 'storekit'
          : order.rail,
      platform: order.platform,
      provider_payload:
        order.state === 'pending' && payment
          ? {
              provider: payment.provider,
              provider_reference: payment.provider_reference,
              payment_id: payment.id,
            }
          : {},
      created_at: order.created_at.toISOString(),
    };
  }

  async getOrder(userId: string, orderId: string) {
    const order = await this.orderRow(orderId);
    if (order.buyer_id !== userId) throw Errors.notFound('Order not found');
    return this.orderResponse(order);
  }

  private async insertLedger(
    query: { query: (text: string, values?: readonly unknown[]) => Promise<unknown> },
    input: {
      referenceType: 'payment' | 'refund' | 'payout' | 'adjustment';
      referenceId: string;
      account: string;
      direction: 'debit' | 'credit';
      amountMinor: number;
      currency: string;
      description: string;
    },
  ): Promise<void> {
    if (input.amountMinor <= 0) return;
    await query.query(
      `INSERT INTO ledger_entry
         (reference_type, reference_id, account, direction, amount_minor, currency_code, description)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        input.referenceType,
        input.referenceId,
        input.account,
        input.direction,
        input.amountMinor,
        input.currency,
        input.description,
      ],
    );
  }

  private async activateSubscription(
    client: { query: (text: string, values?: readonly unknown[]) => Promise<unknown> },
    input: {
      userId: string;
      product: ProductRow;
      provider: string;
      providerReference: string;
      currentPeriodEnd?: string;
    },
  ): Promise<void> {
    const periodEnd = input.currentPeriodEnd ?? new Date(Date.now() + DEFAULT_SUBSCRIPTION_DAYS * 86_400_000).toISOString();
    const subscriptionId = uuidv7();
    await client.query(
      `INSERT INTO subscription
         (id, user_id, product_id, provider, provider_reference, state, current_period_end)
       VALUES ($1, $2, $3, $4, $5, 'active', $6)
       ON CONFLICT (provider, provider_reference) DO UPDATE
         SET state = 'active', current_period_end = EXCLUDED.current_period_end,
             cancel_at_period_end = false, updated_at = now()`,
      [subscriptionId, input.userId, input.product.id, input.provider, input.providerReference, periodEnd],
    );
    const inserted = await client.query(
      `SELECT id FROM subscription WHERE provider = $1 AND provider_reference = $2`,
      [input.provider, input.providerReference],
    ) as { rows: { id: string }[] };
    const sourceId = inserted.rows[0]?.id;
    if (!sourceId) throw new Error('Subscription upsert returned no row');
    await client.query(
      `INSERT INTO entitlement
         (id, user_id, key, source_type, source_id, starts_at, ends_at)
       VALUES ($1, $2, $3, 'subscription', $4, now(), $5)
       ON CONFLICT (user_id, key, source_type, source_id) DO UPDATE
         SET ends_at = EXCLUDED.ends_at, revoked_at = NULL`,
      [
        uuidv7(),
        input.userId,
        input.product.entitlement_key ?? 'premium',
        sourceId,
        periodEnd,
      ],
    );
  }

  private async settleOrder(input: {
    order: OrderRow;
    product: ProductRow;
    provider: string;
    providerReference: string;
    currentPeriodEnd?: string;
  }): Promise<void> {
    await this.database.transaction(async (client) => {
      // Serialise duplicate webhook/store deliveries for the same order so
      // only one payment, entitlement and ledger entry can be written.
      await client.query('SELECT 1 FROM payment_order WHERE id = $1 FOR UPDATE', [
        input.order.id,
      ]);
      const existing = await client.query<PaymentRow>(
        `SELECT id, order_id, provider, provider_reference, amount_minor::text, currency_code,
                state, captured_at, created_at
           FROM payment WHERE provider = $1 AND provider_reference = $2`,
        [input.provider, input.providerReference],
      );
      if (existing.rows[0]?.state === 'captured') return;
      const paymentId = existing.rows[0]?.id ?? uuidv7();
      if (existing.rows[0]) {
        await client.query(
          `UPDATE payment SET state = 'captured', captured_at = now(), updated_at = now()
            WHERE id = $1`,
          [paymentId],
        );
      } else {
        await client.query(
          `INSERT INTO payment
             (id, order_id, provider, provider_reference, amount_minor, currency_code,
              state, captured_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'captured', now())`,
          [
            paymentId,
            input.order.id,
            input.provider,
            input.providerReference,
            input.order.amount_minor,
            input.order.currency_code,
          ],
        );
      }
      await client.query(
        `UPDATE payment_order SET state = 'paid', updated_at = now() WHERE id = $1`,
        [input.order.id],
      );
      if (input.order.booking_id) {
        await client.query(
          `UPDATE booking SET status = 'pending', updated_at = now()
            WHERE id = $1 AND status = 'pending_payment'`,
          [input.order.booking_id],
        );
      }
      if (input.product.kind === 'subscription') {
        await this.activateSubscription(client, {
          userId: input.order.buyer_id,
          product: input.product,
          provider: input.provider,
          providerReference: input.providerReference,
          ...(input.currentPeriodEnd ? { currentPeriodEnd: input.currentPeriodEnd } : {}),
        });
      }
      const gross = Number(input.order.amount_minor);
      await this.insertLedger(client, {
        referenceType: 'payment',
        referenceId: paymentId,
        account: `buyer:${input.order.buyer_id}`,
        direction: 'debit',
        amountMinor: gross,
        currency: input.order.currency_code,
        description: `Order ${input.order.id}`,
      });
      if (input.product.owner_type === 'service') {
        const commission = Math.round(
          (gross * this.config.platformCommissionBasisPoints) / 10_000,
        );
        const owner = await client.query<{ user_id: string }>(
          `SELECT user_id FROM professional_service WHERE id = $1`,
          [input.product.owner_id],
        );
        await this.insertLedger(client, {
          referenceType: 'payment',
          referenceId: paymentId,
          account: `professional:${owner.rows[0]?.user_id ?? 'unknown'}`,
          direction: 'credit',
          amountMinor: gross - commission,
          currency: input.order.currency_code,
          description: `Professional earnings for order ${input.order.id}`,
        });
        await this.insertLedger(client, {
          referenceType: 'payment',
          referenceId: paymentId,
          account: 'platform:commission',
          direction: 'credit',
          amountMinor: commission,
          currency: input.order.currency_code,
          description: `Commission for order ${input.order.id}`,
        });
      } else {
        await this.insertLedger(client, {
          referenceType: 'payment',
          referenceId: paymentId,
          account: 'platform:revenue',
          direction: 'credit',
          amountMinor: gross,
          currency: input.order.currency_code,
          description: `Order ${input.order.id}`,
        });
      }
      await this.audit.record(
        {
          actorType: 'system',
          action: 'payment.captured',
          targetType: 'payment',
          targetId: paymentId,
          after: { order_id: input.order.id, provider: input.provider },
        },
        client,
      );
    });
  }

  async createOrder(
    userId: string,
    dto: OrderCreateDto,
    idempotencyKey: string,
    platformValue?: string,
  ) {
    const platform = validPlatform(platformValue) ?? dto.platform;
    const product = await this.productRow(dto.product_id);
    await this.assertPurchasable(product);
    const rail = await this.railFor(userId, product.kind, platform);
    if (dto.booking_id) {
      const booking = await this.database.query<{
        client_id: string;
        service_id: string;
        order_id: string | null;
      }>('SELECT client_id, service_id, order_id FROM booking WHERE id = $1', [dto.booking_id]);
      const row = booking.rows[0];
      if (!row || row.client_id !== userId) throw Errors.notFound('Booking not found');
      if (product.owner_type !== 'service' || row.service_id !== product.owner_id) {
        throw Errors.validation([
          { field: 'booking_id', code: 'invalid_value', message: 'booking does not use this product' },
        ]);
      }
      if (row.order_id) return this.orderResponse(await this.orderRow(row.order_id));
    }
    const existing = await this.database.query<OrderRow>(
      `SELECT id, buyer_id, product_id, booking_id, amount_minor::text, currency_code,
              rail, state, platform, metadata, created_at
         FROM payment_order WHERE buyer_id = $1 AND idempotency_key = $2`,
      [userId, idempotencyKey],
    );
    if (existing.rows[0]) return this.orderResponse(existing.rows[0]);

    const orderId = uuidv7();
    const storedRail = rail === 'storekit' ? 'store_iap' : rail;
    await this.database.query(
      `INSERT INTO payment_order
         (id, buyer_id, product_id, booking_id, idempotency_key, amount_minor,
          currency_code, rail, state, platform, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9, $10)`,
      [
        orderId,
        userId,
        product.id,
        dto.booking_id ?? null,
        idempotencyKey,
        product.amount_minor,
        product.currency_code,
        storedRail,
        platform ?? null,
        JSON.stringify(dto.context ?? {}),
      ],
    );
    if (dto.booking_id) {
      await this.database.query(
        `UPDATE booking SET order_id = $2, updated_at = now() WHERE id = $1`,
        [dto.booking_id, orderId],
      );
    }
    const order = await this.orderRow(orderId);
    if (rail === 'free') {
      await this.database.query(
        `UPDATE payment_order SET state = 'paid', updated_at = now() WHERE id = $1`,
        [orderId],
      );
      if (dto.booking_id) {
        await this.database.query(
          `UPDATE booking SET status = 'pending', updated_at = now() WHERE id = $1`,
          [dto.booking_id],
        );
      }
      return this.orderResponse(await this.orderRow(orderId));
    }
    if (rail === 'external') {
      if (this.config.paymentDriver === 'fake') {
        const provider = this.paymentProvider('fake');
        const intent = await provider.createIntent({
          orderId,
          amountMinor: Number(product.amount_minor),
          currency: product.currency_code,
          description: product.name,
          metadata: { product_id: product.id, buyer_id: userId },
        });
        await this.settleOrder({
          order,
          product,
          provider: 'fake',
          providerReference: intent.providerReference,
        });
        return this.orderResponse(await this.orderRow(orderId));
      }
      const provider = this.paymentProvider('stripe');
      const intent = await provider.createIntent({
        orderId,
        amountMinor: Number(product.amount_minor),
        currency: product.currency_code,
        description: product.name,
        metadata: { product_id: product.id, buyer_id: userId },
      });
      await this.database.transaction(async (client) => {
        await client.query(
          `INSERT INTO payment
             (id, order_id, provider, provider_reference, amount_minor, currency_code, state)
           VALUES ($1, $2, 'stripe', $3, $4, $5, 'pending')`,
          [uuidv7(), orderId, intent.providerReference, product.amount_minor, product.currency_code],
        );
        await client.query(
          `INSERT INTO payment_attempt (id, order_id, provider, state)
           VALUES ($1, $2, 'stripe', 'started')`,
          [uuidv7(), orderId],
        );
      });
      return {
        ...(await this.orderResponse(await this.orderRow(orderId))),
        provider_payload: {
          client_secret: intent.clientSecret ?? null,
          provider_reference: intent.providerReference,
        },
      };
    }
    return this.orderResponse(await this.orderRow(orderId));
  }

  async verifyStorePurchase(userId: string, dto: StoreVerifyDto) {
    if (this.config.isProduction && this.config.storeBillingDriver !== 'store') {
      throw Errors.providerNotConfigured('Store billing');
    }
    if (!dto.product_id) {
      throw Errors.validation([
        { field: 'product_id', code: 'required', message: 'product_id is required' },
      ]);
    }
    const product = await this.productRow(dto.product_id);
    await this.assertPurchasable(product);
    const platform: Platform = dto.provider === 'apple' ? 'ios' : 'android';
    const rail = await this.railFor(userId, product.kind, platform);
    if (rail !== 'storekit' && rail !== 'play_billing') {
      throw Errors.validation([
        { field: 'product_id', code: 'invalid_value', message: 'this product is not sold through the store' },
      ]);
    }
    if (!product.store_product_id) {
      throw Errors.validation([
        {
          field: 'product_id',
          code: 'invalid_value',
          message: 'this product is not configured for store billing',
        },
      ]);
    }
    const provider = createStoreBillingProvider(this.config);
    const purchase = await provider.verify({
      provider: dto.provider,
      receipt: dto.receipt,
      storeProductId: product.store_product_id,
      kind: product.kind,
    });
    if (product.kind === 'subscription' && !purchase.currentPeriodEnd) {
      throw Errors.validation([
        {
          field: 'receipt',
          code: 'invalid_value',
          message: 'the receipt has no paid-through date',
        },
      ]);
    }

    // A store purchase belongs to one member. A token replayed by another
    // account is refused before any order or entitlement is written.
    const providerName = dto.provider === 'apple' ? 'apple_iap' : 'google_play';
    const claimedPayment = await this.database.query<{ buyer_id: string }>(
      `SELECT o.buyer_id
         FROM payment p JOIN payment_order o ON o.id = p.order_id
        WHERE p.provider = $1 AND p.provider_reference = $2`,
      [providerName, purchase.providerReference],
    );
    if (claimedPayment.rows[0] && claimedPayment.rows[0].buyer_id !== userId) {
      throw Errors.conflict(
        'receipt_already_used',
        'This purchase is already linked to another account',
      );
    }
    const claimedSubscription = await this.database.query<{ user_id: string }>(
      `SELECT user_id FROM subscription WHERE provider = $1 AND provider_reference = $2`,
      [providerName, purchase.providerReference],
    );
    if (claimedSubscription.rows[0] && claimedSubscription.rows[0].user_id !== userId) {
      throw Errors.conflict(
        'receipt_already_used',
        'This purchase is already linked to another account',
      );
    }

    // A purchase completes the order the client already holds: a booking hold
    // or an event place. Creating a detached order would charge the member and
    // leave the original hold to expire.
    let order: OrderRow | undefined;
    if (dto.order_id) {
      order = await this.orderRow(dto.order_id);
      if (order.buyer_id !== userId) throw Errors.notFound('Order not found');
      if (order.product_id !== product.id) {
        throw Errors.conflict('receipt_product_mismatch', 'The order is for a different product');
      }
      if (order.state === 'refunded') {
        throw Errors.conflict('order_refunded', 'This order was refunded');
      }
    }
    const orderKey = `store:${String(dto.provider)}:${purchase.providerReference}`.slice(0, 128);
    if (!order) {
      const existing = await this.database.query<OrderRow>(
        `SELECT id, buyer_id, product_id, booking_id, amount_minor::text, currency_code,
                rail, state, platform, metadata, created_at
           FROM payment_order WHERE buyer_id = $1 AND idempotency_key = $2`,
        [userId, orderKey],
      );
      order = existing.rows[0];
    }
    if (!order) {
      const orderId = uuidv7();
      await this.database.query(
        `INSERT INTO payment_order
           (id, buyer_id, product_id, idempotency_key, amount_minor, currency_code,
            rail, state, platform)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', $8)`,
        [
          orderId,
          userId,
          product.id,
          orderKey,
          product.amount_minor,
          product.currency_code,
          rail === 'storekit' ? 'store_iap' : rail,
          platform,
        ],
      );
      order = await this.orderRow(orderId);
    }
    if (purchase.state === 'active') {
      await this.settleOrder({
        order,
        product,
        provider: providerName,
        providerReference: purchase.providerReference,
        ...(purchase.currentPeriodEnd ? { currentPeriodEnd: purchase.currentPeriodEnd } : {}),
      });
      return this.entitlementState(userId);
    }
    if (product.kind === 'subscription') {
      await this.database.query(
        `UPDATE subscription SET state = $2, updated_at = now()
          WHERE provider = $1 AND provider_reference = $3`,
        [providerName, purchase.state === 'cancelled' ? 'cancelled' : 'expired', purchase.providerReference],
      );
    }
    return this.entitlementState(userId);
  }

  private storeRouter(): StoreBillingProviderRouter {
    const provider = createStoreBillingProvider(this.config);
    if (!(provider instanceof StoreBillingProviderRouter)) {
      // Store webhooks in a local build have nothing to verify. Fail closed
      // rather than accept an unverified notification.
      throw Errors.providerNotConfigured('Store billing');
    }
    return provider;
  }

  async handleAppleNotification(body: unknown): Promise<Record<string, unknown>> {
    const router = this.storeRouter();
    const signedPayload =
      typeof body === 'object' && body !== null
        ? (body as Record<string, unknown>).signedPayload
        : undefined;
    const notification = router.verifyAppleNotification(signedPayload);
    return this.applyStoreNotification(notification);
  }

  async handleGoogleNotification(
    body: unknown,
    verificationToken: string | undefined,
  ): Promise<Record<string, unknown>> {
    const expected = this.config.googlePubsubVerificationToken;
    if (!expected) throw Errors.providerNotConfigured('Google Play notifications');
    if (!verificationToken || !timingSafeStringEqual(verificationToken, expected)) {
      throw Errors.forbidden('Invalid notification token');
    }
    const router = this.storeRouter();
    const notification = router.verifyGoogleNotification(body);
    if (!notification.token) {
      return this.applyStoreNotification(notification);
    }
    const purchase = await router.verify({
      provider: 'google',
      receipt: notification.token,
      ...(notification.productId ? { storeProductId: notification.productId } : {}),
      kind: notification.productKind === 'subscription' ? 'subscription' : 'store_item',
    });
    const forced: StoreNotification = {
      ...notification,
      purchase,
      ...(notification.kind === 'refund' || notification.kind === 'revoked'
        ? { kind: notification.kind }
        : purchase.state === 'expired'
          ? { kind: 'expired' }
          : {}),
    };
    return this.applyStoreNotification(forced);
  }

  private async applyStoreNotification(
    notification: StoreNotification,
  ): Promise<Record<string, unknown>> {
    const inserted = await this.database.query<{ id: string }>(
      `INSERT INTO store_notification
         (id, provider, provider_notification_id, kind, payload)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (provider, provider_notification_id) DO NOTHING
       RETURNING id`,
      [
        uuidv7(),
        notification.provider,
        notification.id.slice(0, 300),
        notification.kind,
        JSON.stringify(notification),
      ],
    );
    let rowId = inserted.rows[0]?.id;
    if (!rowId) {
      const prior = await this.database.query<{ id: string; processed_at: Date | null }>(
        `SELECT id, processed_at FROM store_notification
          WHERE provider = $1 AND provider_notification_id = $2`,
        [notification.provider, notification.id.slice(0, 300)],
      );
      const existing = prior.rows[0];
      if (!existing || existing.processed_at !== null) {
        return { received: true, duplicate: true };
      }
      rowId = existing.id;
    }
    let matched = false;
    if (notification.purchase) {
      matched = await this.applyStorePurchase(notification);
    }
    await this.database.query(
      `UPDATE store_notification SET processed_at = now(), attempts = attempts + 1
        WHERE id = $1`,
      [rowId],
    );
    return { received: true, matched };
  }

  private providerName(notification: StoreNotification): 'apple_iap' | 'google_play' {
    return notification.provider === 'apple' ? 'apple_iap' : 'google_play';
  }

  private async applyStorePurchase(notification: StoreNotification): Promise<boolean> {
    const purchase = notification.purchase as StorePurchase;
    const providerName = this.providerName(notification);
    const subscription = await this.database.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM subscription
        WHERE provider = $1 AND provider_reference = $2`,
      [providerName, purchase.providerReference],
    );
    const subscriptionRow = subscription.rows[0];
    if (subscriptionRow) {
      const revoked = notification.kind === 'refund' || notification.kind === 'revoked';
      const expired = notification.kind === 'expired' || purchase.state === 'expired';
      const cancelled = purchase.state === 'cancelled';
      await this.database.transaction(async (client) => {
        if (revoked) {
          await client.query(
            `UPDATE subscription SET state = 'cancelled', cancel_at_period_end = true,
                updated_at = now() WHERE id = $1`,
            [subscriptionRow.id],
          );
          await client.query(
            `UPDATE entitlement SET revoked_at = now()
              WHERE source_type = 'subscription' AND source_id = $1 AND revoked_at IS NULL`,
            [subscriptionRow.id],
          );
        } else if (expired || cancelled) {
          await client.query(
            `UPDATE subscription SET state = $2, updated_at = now(),
                current_period_end = COALESCE($3::timestamptz, current_period_end)
              WHERE id = $1`,
            [
              subscriptionRow.id,
              cancelled ? 'cancelled' : 'expired',
              purchase.currentPeriodEnd ?? null,
            ],
          );
        } else {
          await client.query(
            `UPDATE subscription SET state = 'active', cancel_at_period_end = $2,
                current_period_end = GREATEST(
                  COALESCE(current_period_end, now()),
                  COALESCE($3::timestamptz, current_period_end, now())
                ), updated_at = now()
              WHERE id = $1`,
            [
              subscriptionRow.id,
              notification.kind === 'cancel_scheduled',
              purchase.currentPeriodEnd ?? null,
            ],
          );
          if (purchase.currentPeriodEnd) {
            await client.query(
              `UPDATE entitlement
                  SET ends_at = GREATEST(COALESCE(ends_at, now()), $2::timestamptz),
                      revoked_at = NULL
                WHERE source_type = 'subscription' AND source_id = $1`,
              [subscriptionRow.id, purchase.currentPeriodEnd],
            );
          }
        }
        await this.audit.record(
          {
            actorType: 'system',
            action: 'store.notification',
            targetType: 'subscription',
            targetId: subscriptionRow.id,
            after: { provider: providerName, kind: notification.kind },
          },
          client,
        );
      });
      return true;
    }

    // One-time purchases: the payment row is the link. A refund updates the
    // payment and order; a renewal without a subscription row is ignored.
    const payment = await this.database.query<{
      id: string;
      order_id: string;
      buyer_id: string;
      amount_minor: string;
      currency_code: string;
      state: string;
    }>(
      `SELECT p.id, p.order_id, o.buyer_id, p.amount_minor::text, p.currency_code, p.state
         FROM payment p JOIN payment_order o ON o.id = p.order_id
        WHERE p.provider = $1 AND p.provider_reference = $2`,
      [providerName, purchase.providerReference],
    );
    const paymentRow = payment.rows[0];
    if (!paymentRow) return false;
    if (notification.kind === 'refund' && paymentRow.state !== 'refunded') {
      await this.database.transaction(async (client) => {
        await client.query(
          `INSERT INTO refund
             (id, payment_id, provider, provider_reference, amount_minor, currency_code,
              state, reason)
           VALUES ($1, $2, $3, $4, $5, $6, 'succeeded', 'store_refund')
           ON CONFLICT (provider, provider_reference) DO NOTHING`,
          [
            uuidv7(),
            paymentRow.id,
            providerName,
            `store_refund:${purchase.transactionReference}`.slice(0, 200),
            paymentRow.amount_minor,
            paymentRow.currency_code,
          ],
        );
        await client.query(
          `UPDATE payment SET state = 'refunded', updated_at = now() WHERE id = $1`,
          [paymentRow.id],
        );
        await client.query(
          `UPDATE payment_order SET state = 'refunded', updated_at = now() WHERE id = $1`,
          [paymentRow.order_id],
        );
      });
      await this.notifications.notify({
        recipientIds: [paymentRow.buyer_id],
        type: 'payment.refunded',
        subjectType: 'payment',
        subjectId: paymentRow.id,
        category: 'trainers',
        payload: { payment_id: paymentRow.id },
        preview: 'The store refunded your purchase',
      });
    }
    return true;
  }

  async receipt(userId: string, orderId: string) {
    const order = await this.orderRow(orderId);
    if (order.buyer_id !== userId) throw Errors.notFound('Order not found');
    const existing = await this.database.query<{ document: Record<string, unknown> }>(
      'SELECT document FROM order_receipt WHERE order_id = $1',
      [order.id],
    );
    const prior = existing.rows[0]?.document;
    if (prior) return prior;
    const product = await this.productRow(order.product_id);
    const payment = await this.latestPayment(order.id);
    const issuedAt = new Date();
    const receiptNumber = `SW-${issuedAt
      .toISOString()
      .slice(0, 10)
      .replaceAll('-', '')}-${order.id.slice(0, 8).toUpperCase()}`;
    const document = {
      receipt_number: receiptNumber,
      issued_at: issuedAt.toISOString(),
      order: {
        id: order.id,
        state: order.state,
        created_at: order.created_at.toISOString(),
        platform: order.platform,
        rail: order.rail,
      },
      product: { id: product.id, name: product.name, kind: product.kind },
      seller: { type: product.owner_type, id: product.owner_id },
      buyer_id: order.buyer_id,
      amount: money(order.amount_minor, order.currency_code),
      payment:
        payment === null
          ? null
          : {
              provider: payment.provider,
              provider_reference: payment.provider_reference,
              state: payment.state,
              captured_at: payment.captured_at?.toISOString() ?? null,
            },
      tax: null,
      tax_note:
        'Tax is calculated and collected by the applicable payment provider and is shown on their receipt.',
      currency: order.currency_code,
    };
    await this.database.query(
      `INSERT INTO order_receipt (id, order_id, receipt_number, document)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (order_id) DO NOTHING`,
      [uuidv7(), order.id, receiptNumber, JSON.stringify(document)],
    );
    const stored = await this.database.query<{ document: Record<string, unknown> }>(
      'SELECT document FROM order_receipt WHERE order_id = $1',
      [order.id],
    );
    return stored.rows[0]?.document ?? document;
  }

  async emailReceipt(userId: string, orderId: string): Promise<{ queued: boolean }> {
    const receipt = await this.receipt(userId, orderId);
    const order = await this.orderRow(orderId);
    const product = await this.productRow(order.product_id);
    const buyer = await this.database.query<{ email: string | null; display_name: string }>(
      `SELECT u.email::text AS email, p.display_name
         FROM app_user u LEFT JOIN profile p ON p.user_id = u.id
        WHERE u.id = $1`,
      [userId],
    );
    const email = buyer.rows[0]?.email;
    if (!email) throw Errors.validation([
      { field: 'email', code: 'required', message: 'add an email address before requesting a receipt' },
    ]);
    const amount = receipt.amount as { amount_minor: number; currency: string };
    const receiptNumber =
      typeof receipt.receipt_number === 'string' ? receipt.receipt_number : '';
    const issuedAt =
      typeof receipt.issued_at === 'string' ? receipt.issued_at : new Date().toISOString();
    const text = [
      `SWOLO receipt ${receiptNumber}`,
      '',
      `Product: ${product.name}`,
      `Amount: ${formatMoney(amount.amount_minor, amount.currency)}`,
      `Order: ${order.id}`,
      `Issued: ${issuedAt}`,
      '',
      'This receipt was requested from the SWOLO app.',
    ].join('\n');
    await this.jobs.enqueue('email.send', {
      to: email,
      subject: `SWOLO receipt ${receiptNumber}`,
      text,
    });
    return { queued: true };
  }

  async entitlementState(userId: string) {
    const subscription = await this.database.query<{
      product_id: string;
      state: string;
      current_period_end: Date | null;
    }>(
      `SELECT s.product_id, s.state, s.current_period_end
         FROM subscription s
        WHERE s.user_id = $1 AND s.state IN ('active', 'grace', 'past_due')
        ORDER BY s.created_at DESC LIMIT 1`,
      [userId],
    );
    const entitlements = await this.database.query<{
      key: string;
      starts_at: Date;
      ends_at: Date | null;
      revoked_at: Date | null;
    }>(
      `SELECT key, starts_at, ends_at, revoked_at
         FROM entitlement
        WHERE user_id = $1 AND revoked_at IS NULL
          AND (ends_at IS NULL OR ends_at > now())
        ORDER BY starts_at`,
      [userId],
    );
    const row = subscription.rows[0];
    return {
      ...(row
        ? {
            subscription: {
              product_id: row.product_id,
              state: row.state,
              current_period_end: row.current_period_end?.toISOString() ?? null,
            },
          }
        : {}),
      entitlements: entitlements.rows.map((entitlement) => ({
        key: entitlement.key,
        active: true,
        starts_at: entitlement.starts_at.toISOString(),
        ends_at: entitlement.ends_at?.toISOString() ?? null,
      })),
    };
  }

  async cancelSubscription(userId: string, immediate: boolean) {
    const active = await this.database.query<{ id: string; current_period_end: Date | null }>(
      `SELECT id, current_period_end FROM subscription
        WHERE user_id = $1 AND state IN ('active', 'grace', 'past_due')
        ORDER BY created_at DESC LIMIT 1`,
      [userId],
    );
    const subscription = active.rows[0];
    if (!subscription) throw Errors.notFound('No active subscription');
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE subscription
            SET cancel_at_period_end = $2, state = $3, updated_at = now()
          WHERE id = $1`,
        [subscription.id, !immediate, immediate ? 'cancelled' : 'active'],
      );
      if (immediate) {
        await client.query(
          `UPDATE entitlement SET revoked_at = now()
            WHERE source_type = 'subscription' AND source_id = $1 AND revoked_at IS NULL`,
          [subscription.id],
        );
      }
    });
    return this.entitlementState(userId);
  }

  private async paymentContext(paymentId: string): Promise<{
    payment: PaymentRow;
    order: OrderRow;
    ownerId: string;
    ownerType: string;
  }> {
    const result = await this.database.query<
      PaymentRow & {
        buyer_id: string;
        product_id: string;
        booking_id: string | null;
        order_state: string;
        order_amount: string;
        order_currency: string;
        rail: string;
        platform: string | null;
        metadata: Record<string, unknown>;
        order_created_at: Date;
        owner_type: string;
        owner_id: string;
      }
    >(
      `SELECT pay.id, pay.order_id, pay.provider, pay.provider_reference,
              pay.amount_minor::text, pay.currency_code, pay.state, pay.captured_at,
              pay.created_at, o.buyer_id, o.product_id, o.booking_id,
              o.state AS order_state, o.amount_minor::text AS order_amount,
              o.currency_code AS order_currency, o.rail, o.platform, o.metadata,
              o.created_at AS order_created_at, p.owner_type, p.owner_id
         FROM payment pay
         JOIN payment_order o ON o.id = pay.order_id
         JOIN product p ON p.id = o.product_id
        WHERE pay.id = $1`,
      [paymentId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Payment not found');
    return {
      payment: {
        id: row.id,
        order_id: row.order_id,
        provider: row.provider,
        provider_reference: row.provider_reference,
        amount_minor: row.amount_minor,
        currency_code: row.currency_code,
        state: row.state,
        captured_at: row.captured_at,
        created_at: row.created_at,
      },
      order: {
        id: row.order_id,
        buyer_id: row.buyer_id,
        product_id: row.product_id,
        booking_id: row.booking_id,
        amount_minor: row.order_amount,
        currency_code: row.order_currency,
        rail: row.rail,
        state: row.order_state,
        platform: row.platform,
        metadata: row.metadata,
        created_at: row.order_created_at,
      },
      ownerId: row.owner_id,
      ownerType: row.owner_type,
    };
  }

  async getPayment(userId: string, paymentId: string) {
    const context = await this.paymentContext(paymentId);
    let allowed = context.order.buyer_id === userId;
    if (!allowed && context.ownerType === 'service') {
      const owner = await this.database.query<{ user_id: string }>(
        'SELECT user_id FROM professional_service WHERE id = $1',
        [context.ownerId],
      );
      allowed = owner.rows[0]?.user_id === userId;
    }
    if (!allowed) throw Errors.notFound('Payment not found');
    return {
      id: context.payment.id,
      order_id: context.payment.order_id,
      provider: context.payment.provider,
      provider_reference: context.payment.provider_reference,
      amount: money(context.payment.amount_minor, context.payment.currency_code),
      state: context.payment.state,
      captured_at: context.payment.captured_at?.toISOString() ?? null,
    };
  }

  async refund(userId: string, paymentId: string, dto: RefundRequestDto) {
    const context = await this.paymentContext(paymentId);
    let allowed = context.order.buyer_id === userId;
    if (!allowed && context.ownerType === 'service') {
      const owner = await this.database.query<{ user_id: string }>(
        'SELECT user_id FROM professional_service WHERE id = $1',
        [context.ownerId],
      );
      allowed = owner.rows[0]?.user_id === userId;
    }
    if (!allowed) throw Errors.notFound('Payment not found');
    if (context.payment.state !== 'captured') {
      throw Errors.conflict('payment_not_captured', 'Only captured payments can be refunded');
    }
    const refunded = await this.database.query<{ total: string }>(
      `SELECT COALESCE(sum(amount_minor), 0)::text AS total
         FROM refund WHERE payment_id = $1 AND state = 'succeeded'`,
      [paymentId],
    );
    const already = Number(refunded.rows[0]?.total ?? 0);
    const captured = Number(context.payment.amount_minor);
    if (dto.amount_minor > captured - already) {
      throw Errors.validation([
        { field: 'amount_minor', code: 'invalid_value', message: 'refund exceeds the captured amount' },
      ]);
    }
    const adapter = this.paymentProvider(context.payment.provider);
    if (context.payment.provider === 'apple_iap' || context.payment.provider === 'google_play') {
      throw Errors.providerNotConfigured('Store refunds must be initiated by the store provider');
    }
    const result = await adapter.refund({
      providerReference: context.payment.provider_reference,
      amountMinor: dto.amount_minor,
      currency: context.payment.currency_code,
    });
    if (result.state !== 'succeeded') throw Errors.dependency('The provider did not complete the refund');
    const refundId = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query('SELECT 1 FROM payment_order WHERE id = $1 FOR UPDATE', [
        context.order.id,
      ]);
      await client.query(
        `INSERT INTO refund
           (id, payment_id, provider, provider_reference, amount_minor, currency_code,
            state, reason)
         VALUES ($1, $2, $3, $4, $5, $6, 'succeeded', $7)`,
        [
          refundId,
          paymentId,
          context.payment.provider,
          result.providerReference,
          dto.amount_minor,
          context.payment.currency_code,
          dto.reason,
        ],
      );
      const full = already + dto.amount_minor >= captured;
      await client.query(
        `UPDATE payment SET state = $2, updated_at = now() WHERE id = $1`,
        [paymentId, full ? 'refunded' : 'captured'],
      );
      await client.query(
        `UPDATE payment_order SET state = $2, updated_at = now() WHERE id = $1`,
        [context.order.id, full ? 'refunded' : 'partially_refunded'],
      );
      if (context.order.booking_id) {
        await client.query(
          `UPDATE booking SET status = 'cancelled', cancelled_by = 'system',
             cancellation_reason = $2, updated_at = now()
            WHERE id = $1 AND status NOT IN ('completed', 'cancelled')`,
          [context.order.booking_id, dto.reason],
        );
      }
      if (full) {
        await client.query(
          `UPDATE subscription SET state = 'cancelled', updated_at = now()
            WHERE user_id = $1 AND state IN ('active', 'grace', 'past_due')`,
          [context.order.buyer_id],
        );
        await client.query(
          `UPDATE entitlement SET revoked_at = now()
            WHERE user_id = $1 AND source_type = 'subscription' AND revoked_at IS NULL`,
          [context.order.buyer_id],
        );
      }
      await this.insertLedger(client, {
        referenceType: 'refund',
        referenceId: refundId,
        account: 'platform:refunds',
        direction: 'debit',
        amountMinor: dto.amount_minor,
        currency: context.payment.currency_code,
        description: `Refund for payment ${paymentId}`,
      });
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'payment.refund',
          targetType: 'refund',
          targetId: refundId,
          after: { payment_id: paymentId, amount_minor: dto.amount_minor, reason: dto.reason },
        },
        client,
      );
    });
    await this.notifications.notify({
      recipientIds: [context.order.buyer_id],
      type: 'payment.refunded',
      subjectType: 'refund',
      subjectId: refundId,
      category: 'trainers',
      payload: { payment_id: paymentId, amount_minor: dto.amount_minor },
      preview: 'Your payment was refunded',
    });
    return {
      id: refundId,
      payment_id: paymentId,
      amount: money(dto.amount_minor, context.payment.currency_code),
      state: 'succeeded',
    };
  }

  async createProduct(
    staffId: string,
    dto: {
      owner_type: string;
      owner_id: string;
      kind: string;
      name: string;
      amount_minor: number;
      currency: string;
      store_product_id?: string;
      entitlement_key?: string;
      is_active?: boolean;
    },
  ) {
    const productId = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO product
           (id, owner_type, owner_id, kind, name, amount_minor, currency_code,
            store_product_id, entitlement_key, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          productId,
          dto.owner_type,
          dto.owner_id,
          dto.kind,
          dto.name,
          dto.amount_minor,
          dto.currency,
          dto.store_product_id ?? null,
          dto.entitlement_key ?? null,
          dto.is_active ?? true,
        ],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'product.create',
          targetType: 'product',
          targetId: productId,
          after: dto,
        },
        client,
      );
    });
    const product = await this.productRow(productId);
    return {
      id: product.id,
      owner_type: product.owner_type,
      owner_id: product.owner_id,
      kind: product.kind,
      name: product.name,
      price: money(product.amount_minor, product.currency_code),
      store_product_id: product.store_product_id,
      entitlement_key: product.entitlement_key,
      is_active: product.is_active,
    };
  }

  async updateProduct(
    staffId: string,
    productId: string,
    dto: {
      name?: string;
      amount_minor?: number;
      currency?: string;
      store_product_id?: string;
      entitlement_key?: string;
      is_active?: boolean;
    },
  ) {
    await this.database.transaction(async (client) => {
      const updated = await client.query(
        `UPDATE product
            SET name = COALESCE($2, name),
                amount_minor = COALESCE($3, amount_minor),
                currency_code = COALESCE($4, currency_code),
                store_product_id = COALESCE($5, store_product_id),
                entitlement_key = COALESCE($6, entitlement_key),
                is_active = COALESCE($7, is_active),
                updated_at = now()
          WHERE id = $1
          RETURNING id`,
        [
          productId,
          dto.name ?? null,
          dto.amount_minor ?? null,
          dto.currency ?? null,
          dto.store_product_id ?? null,
          dto.entitlement_key ?? null,
          dto.is_active ?? null,
        ],
      );
      if (!updated.rows[0]) throw Errors.notFound('Product not found');
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'product.update',
          targetType: 'product',
          targetId: productId,
          after: dto,
        },
        client,
      );
    });
    const product = await this.productRow(productId);
    return {
      id: product.id,
      owner_type: product.owner_type,
      owner_id: product.owner_id,
      kind: product.kind,
      name: product.name,
      price: money(product.amount_minor, product.currency_code),
      store_product_id: product.store_product_id,
      entitlement_key: product.entitlement_key,
      is_active: product.is_active,
    };
  }

  async handleStripeWebhook(rawBody: Buffer, signature: string | undefined) {
    const provider = this.paymentProvider('stripe');
    const verified = provider.verifyWebhook(rawBody, signature) as {
      id?: unknown;
      type?: unknown;
      data?: { object?: Record<string, unknown> };
    };
    if (typeof verified.id !== 'string' || typeof verified.type !== 'string') {
      throw Errors.validation([
        { field: 'event', code: 'invalid_value', message: 'webhook event shape is invalid' },
      ]);
    }
    const inserted = await this.database.query<{ id: string }>(
      `INSERT INTO payment_webhook_event
         (id, provider, provider_event_id, payload)
       VALUES ($1, 'stripe', $2, $3)
       ON CONFLICT (provider, provider_event_id) DO NOTHING
       RETURNING id`,
      [uuidv7(), verified.id, JSON.stringify(verified)],
    );
    let event = verified;
    let webhookId = inserted.rows[0]?.id;
    if (!webhookId) {
      const existing = await this.database.query<{
        id: string;
        payload: typeof verified;
        processed_at: Date | null;
      }>(
        `SELECT id, payload, processed_at FROM payment_webhook_event
          WHERE provider = 'stripe' AND provider_event_id = $1`,
        [verified.id],
      );
      const prior = existing.rows[0];
      // A processed event is a genuine duplicate. An unprocessed row is a
      // provider retry after a failed attempt and must be processed again;
      // returning "duplicate" there would permanently lose the event.
      if (!prior || prior.processed_at !== null) return { received: true, duplicate: true };
      webhookId = prior.id;
      event = prior.payload;
    }
    try {
      const object = event.data?.object ?? {};
      if (event.type === 'payment_intent.succeeded') {
        const metadata = (object.metadata ?? {}) as Record<string, unknown>;
        const orderId = typeof metadata.order_id === 'string' ? metadata.order_id : undefined;
        if (orderId) {
          const order = await this.orderRow(orderId);
          const product = await this.productRow(order.product_id);
          const reference = typeof object.id === 'string' ? object.id : undefined;
          const metadataBuyer =
            typeof metadata.buyer_id === 'string' ? metadata.buyer_id : undefined;
          if (metadataBuyer && metadataBuyer !== order.buyer_id) {
            throw Errors.conflict(
              'payment_buyer_mismatch',
              'The payment intent does not belong to this order buyer',
            );
          }
          if (
            typeof object.amount !== 'number' ||
            object.amount !== Number(order.amount_minor) ||
            typeof object.currency !== 'string' ||
            object.currency.toUpperCase() !== order.currency_code
          ) {
            throw Errors.conflict(
              'payment_amount_mismatch',
              'The captured amount or currency does not match the order',
            );
          }
          if (reference) {
            await this.settleOrder({
              order,
              product,
              provider: 'stripe',
              providerReference: reference,
            });
          }
        }
      } else if (event.type === 'payment_intent.payment_failed') {
        const metadata = (object.metadata ?? {}) as Record<string, unknown>;
        const orderId = typeof metadata.order_id === 'string' ? metadata.order_id : undefined;
        if (orderId) {
          await this.database.query(
            `UPDATE payment_order SET state = 'failed', updated_at = now()
              WHERE id = $1 AND state = 'pending'`,
            [orderId],
          );
          await this.database.query(
            `UPDATE payment SET state = 'failed', updated_at = now()
              WHERE order_id = $1 AND provider = 'stripe' AND state = 'pending'`,
            [orderId],
          );
        }
      } else if (event.type === 'account.updated') {
        const accountId = typeof object.id === 'string' ? object.id : undefined;
        if (accountId) {
          const requirements = (object.requirements ?? {}) as {
            currently_due?: unknown;
          };
          await this.database.query(
            `UPDATE connected_account
                SET payouts_enabled = $2, kyc_status = $3,
                    requirements_due = $4, updated_at = now()
              WHERE provider_account_id = $1`,
            [
              accountId,
              object.payouts_enabled === true,
              object.charges_enabled === true && object.payouts_enabled === true
                ? 'verified'
                : 'pending',
              JSON.stringify(
                Array.isArray(requirements.currently_due) ? requirements.currently_due : [],
              ),
            ],
          );
        }
      }
      await this.database.query(
        `UPDATE payment_webhook_event
            SET processed_at = now(), attempts = attempts + 1
          WHERE id = $1`,
        [webhookId],
      );
      return { received: true };
    } catch (error) {
      await this.database.query(
        `UPDATE payment_webhook_event
            SET attempts = attempts + 1, last_error = $2
          WHERE id = $1`,
        [webhookId, error instanceof Error ? error.message.slice(0, 500) : 'unknown error'],
      );
      throw error;
    }
  }

  async connectStatus(userId: string) {
    const existing = await this.database.query<{
      provider: string;
      provider_account_id: string;
      kyc_status: string;
      payouts_enabled: boolean;
      requirements_due: string[];
    }>(
      `SELECT provider, provider_account_id, kyc_status, payouts_enabled, requirements_due
         FROM connected_account WHERE user_id = $1`,
      [userId],
    );
    const row = existing.rows[0];
    if (!row) {
      return {
        provider: this.config.paymentDriver === 'stripe' ? 'stripe' : 'fake',
        provider_account_id: null,
        kyc_status: 'not_started',
        payouts_enabled: false,
        requirements_due: [],
      };
    }
    return {
      provider: row.provider,
      provider_account_id: row.provider_account_id,
      kyc_status: row.kyc_status,
      payouts_enabled: row.payouts_enabled,
      requirements_due: row.requirements_due,
    };
  }

  async connect(userId: string) {
    const professional = await this.database.query<{
      operating_country_code: string | null;
      status: string;
    }>('SELECT operating_country_code, status FROM professional_profile WHERE user_id = $1', [
      userId,
    ]);
    const profile = professional.rows[0];
    if (!profile) throw Errors.forbidden('A professional profile is required');
    const existing = await this.database.query<{
      provider: string;
      provider_account_id: string;
      kyc_status: string;
      payouts_enabled: boolean;
      requirements_due: string[];
    }>(
      `SELECT provider, provider_account_id, kyc_status, payouts_enabled, requirements_due
         FROM connected_account WHERE user_id = $1`,
      [userId],
    );
    if (existing.rows[0]) {
      return {
        provider: existing.rows[0].provider,
        provider_account_id: existing.rows[0].provider_account_id,
        kyc_status: existing.rows[0].kyc_status,
        payouts_enabled: existing.rows[0].payouts_enabled,
        requirements_due: existing.rows[0].requirements_due,
      };
    }
    if (this.config.isProduction && this.config.paymentDriver !== 'stripe') {
      throw Errors.providerNotConfigured('Connected accounts');
    }
    const adapter = this.paymentProvider(this.config.paymentDriver === 'stripe' ? 'stripe' : 'fake');
    const result = await adapter.createConnectedAccount({
      userId,
      countryCode: profile.operating_country_code ?? 'GB',
      currency: 'GBP',
    });
    const connectedAccountId = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO connected_account
           (id, user_id, provider, provider_account_id, country_code, default_currency,
            kyc_status, payouts_enabled, requirements_due)
         VALUES ($1, $2, $3, $4, $5, 'GBP', $6, $7, $8)`,
        [
          connectedAccountId,
          userId,
          adapter.name,
          result.providerAccountId,
          profile.operating_country_code ?? 'GB',
          result.kycStatus,
          result.payoutsEnabled,
          JSON.stringify(result.requirementsDue),
        ],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'connected_account.create',
          targetType: 'connected_account',
          targetId: connectedAccountId,
          after: { provider: adapter.name, kyc_status: result.kycStatus },
        },
        client,
      );
    });
    return {
      provider: adapter.name,
      provider_account_id: result.providerAccountId,
      ...(result.onboardingUrl ? { onboarding_url: result.onboardingUrl } : {}),
      kyc_status: result.kycStatus,
      payouts_enabled: result.payoutsEnabled,
      requirements_due: result.requirementsDue,
    };
  }

  async payouts(userId: string, query: PageQueryDto) {
    const limit = clampLimit(query.limit, 50);
    const cursor = decodeCursor(query.cursor, 2);
    const values: unknown[] = [userId, limit + 1];
    let where = '';
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      where = 'AND (period_end, id) < ($3::date, $4::uuid)';
    }
    const result = await this.database.query<{
      id: string;
      provider_payout_id: string | null;
      period_start: Date;
      period_end: Date;
      gross_minor: string;
      commission_minor: string;
      net_minor: string;
      currency_code: string;
      state: string;
    }>(
      `SELECT id, provider_payout_id, period_start, period_end, gross_minor::text,
              commission_minor::text, net_minor::text, currency_code, state
         FROM payout
        WHERE professional_user_id = $1 ${where}
        ORDER BY period_end DESC, id DESC
        LIMIT $2`,
      values,
    );
    const paged = page(result.rows, limit, (row) =>
      encodeCursor([row.period_end.toISOString().slice(0, 10), row.id]),
    );
    return {
      data: paged.data.map((row) => ({
        id: row.id,
        provider_payout_id: row.provider_payout_id,
        period_start: row.period_start.toISOString().slice(0, 10),
        period_end: row.period_end.toISOString().slice(0, 10),
        gross: money(row.gross_minor, row.currency_code),
        commission: money(row.commission_minor, row.currency_code),
        net: money(row.net_minor, row.currency_code),
        currency: row.currency_code,
        state: row.state,
      })),
      page: paged.page,
    };
  }

  async runPayouts(periodStart: string, periodEnd: string) {
    const rows = await this.database.query<{
      trainer_id: string;
      account_id: string;
      provider: string;
      provider_account_id: string;
      gross: string;
      currency_code: string;
    }>(
      `SELECT b.trainer_id, ca.id AS account_id, ca.provider,
              ca.provider_account_id, sum(o.amount_minor)::text AS gross,
              o.currency_code
         FROM booking b
         JOIN payment_order o ON o.booking_id = b.id
         JOIN connected_account ca ON ca.user_id = b.trainer_id
        WHERE b.status = 'completed'
          AND o.state = 'paid'
          AND b.starts_at >= $1::date
          AND b.starts_at < ($2::date + interval '1 day')
          AND ca.payouts_enabled
        GROUP BY b.trainer_id, ca.id, ca.provider, ca.provider_account_id, o.currency_code
        ORDER BY b.trainer_id`,
      [periodStart, periodEnd],
    );
    const prepared: {
      id: string;
      trainerId: string;
      provider: string;
      providerAccountId: string;
      gross: number;
      commission: number;
      currency: string;
    }[] = [];
    await this.database.transaction(async (client) => {
      for (const row of rows.rows) {
        const gross = Number(row.gross);
        const commission = Math.round(
          (gross * this.config.platformCommissionBasisPoints) / 10_000,
        );
        const payoutId = uuidv7();
        const insert = await client.query<{ id: string }>(
          `INSERT INTO payout
             (id, professional_user_id, connected_account_id, period_start, period_end,
              gross_minor, commission_minor, net_minor, currency_code, state, provider)
           VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9, 'pending', $10)
           ON CONFLICT (connected_account_id, period_start, period_end) DO NOTHING
           RETURNING id`,
          [
            payoutId,
            row.trainer_id,
            row.account_id,
            periodStart,
            periodEnd,
            gross,
            commission,
            gross - commission,
            row.currency_code,
            row.provider,
          ],
        );
        const id = insert.rows[0]?.id;
        if (!id) continue;
        prepared.push({
          id,
          trainerId: row.trainer_id,
          provider: row.provider,
          providerAccountId: row.provider_account_id,
          gross,
          commission,
          currency: row.currency_code,
        });
      }
    });
    const created: string[] = [];
    for (const payout of prepared) {
      const adapter = this.paymentProvider(payout.provider === 'stripe' ? 'stripe' : 'fake');
      try {
        const transfer = await adapter.createTransfer({
          providerAccountId: payout.providerAccountId,
          amountMinor: payout.gross - payout.commission,
          currency: payout.currency,
          reference: payout.id,
        });
        await this.database.transaction(async (client) => {
          await client.query(
            `UPDATE payout
                SET state = $2, provider_payout_id = $3, provider = $4, updated_at = now()
              WHERE id = $1`,
            [payout.id, transfer.state, transfer.providerTransferId, adapter.name],
          );
          await this.insertLedger(client, {
            referenceType: 'payout',
            referenceId: payout.id,
            account: `professional:${payout.trainerId}`,
            direction: 'debit',
            amountMinor: payout.gross - payout.commission,
            currency: payout.currency,
            description: `Payout ${periodStart} to ${periodEnd}`,
          });
          await this.audit.record(
            {
              actorType: 'system',
              action: 'payout.transfer',
              targetType: 'payout',
              targetId: payout.id,
              after: {
                provider_reference: transfer.providerTransferId,
                state: transfer.state,
              },
            },
            client,
          );
        });
        created.push(payout.id);
      } catch (error) {
        await this.database.query(
          `UPDATE payout SET state = 'failed', updated_at = now() WHERE id = $1`,
          [payout.id],
        );
        throw error;
      }
    }
    return { data: created, payouts_created: created.length };
  }

  async financeSummary() {
    const result = await this.database.query<{
      gross: string;
      refunds: string;
      commission: string;
      payouts: string;
      pending_orders: string;
    }>(
      `SELECT
         (SELECT COALESCE(sum(amount_minor), 0)::text FROM payment_order WHERE state IN ('paid', 'partially_refunded', 'refunded')) AS gross,
         (SELECT COALESCE(sum(amount_minor), 0)::text FROM refund WHERE state = 'succeeded') AS refunds,
         (SELECT COALESCE(sum(amount_minor), 0)::text FROM ledger_entry WHERE account = 'platform:commission' AND direction = 'credit') AS commission,
         (SELECT COALESCE(sum(net_minor), 0)::text FROM payout WHERE state = 'paid') AS payouts,
         (SELECT count(*)::text FROM payment_order WHERE state = 'pending') AS pending_orders`,
    );
    const row = result.rows[0]!;
    return {
      gross_minor: Number(row.gross),
      refunded_minor: Number(row.refunds),
      commission_minor: Number(row.commission),
      payouts_minor: Number(row.payouts),
      pending_orders: Number(row.pending_orders),
      currency: 'GBP',
    };
  }
}
