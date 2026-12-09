import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AppConfig } from '@swolo/platform';
import { Errors } from '../common/app-error.js';

export interface IntentResult {
  readonly providerReference: string;
  readonly state: 'requires_action' | 'captured';
  readonly clientSecret?: string;
}

export interface RefundResult {
  readonly providerReference: string;
  readonly state: 'succeeded' | 'failed';
}

export interface TransferResult {
  readonly providerTransferId: string;
  readonly state: 'paid' | 'in_transit';
}

export interface ConnectResult {
  readonly providerAccountId: string;
  readonly kycStatus: 'pending' | 'restricted' | 'verified' | 'rejected';
  readonly payoutsEnabled: boolean;
  readonly requirementsDue: string[];
  readonly onboardingUrl?: string;
}

/**
 * Server-side payment port. No HTTP handler may accept a client assertion that
 * a payment succeeded; only an adapter result or a verified webhook does.
 */
export interface PaymentProvider {
  readonly name: 'fake' | 'stripe';
  createIntent(input: {
    readonly orderId: string;
    readonly amountMinor: number;
    readonly currency: string;
    readonly description: string;
    readonly metadata: Record<string, string>;
  }): Promise<IntentResult>;
  refund(input: {
    readonly providerReference: string;
    readonly amountMinor: number;
    readonly currency: string;
  }): Promise<RefundResult>;
  verifyWebhook(rawBody: Buffer, signature: string | undefined): unknown;
  createConnectedAccount(input: {
    readonly userId: string;
    readonly countryCode: string;
    readonly currency: string;
  }): Promise<ConnectResult>;
  createTransfer(input: {
    readonly providerAccountId: string;
    readonly amountMinor: number;
    readonly currency: string;
    readonly reference: string;
  }): Promise<TransferResult>;
}

export class FakePaymentProvider implements PaymentProvider {
  readonly name = 'fake' as const;

  createIntent(input: {
    readonly orderId: string;
    readonly amountMinor: number;
    readonly currency: string;
    readonly description: string;
    readonly metadata: Record<string, string>;
  }): Promise<IntentResult> {
    // The fake adapter captures server-side. It is selected only in local or
    // closed-test; the configuration layer forbids it in production.
    return Promise.resolve({
      providerReference: `fake_${input.orderId}`,
      state: 'captured',
    });
  }

  refund(): Promise<RefundResult> {
    return Promise.resolve({
      providerReference: `fake_refund_${Date.now()}`,
      state: 'succeeded',
    });
  }

  verifyWebhook(): unknown {
    throw Errors.providerNotConfigured('Stripe webhooks');
  }

  createConnectedAccount(input: {
    readonly userId: string;
    readonly countryCode: string;
    readonly currency: string;
  }): Promise<ConnectResult> {
    return Promise.resolve({
      providerAccountId: `fake_acct_${input.userId}`,
      kycStatus: 'verified',
      payoutsEnabled: true,
      requirementsDue: [],
    });
  }

  createTransfer(input: {
    readonly providerAccountId: string;
    readonly amountMinor: number;
    readonly currency: string;
    readonly reference: string;
  }): Promise<TransferResult> {
    return Promise.resolve({
      providerTransferId: `fake_transfer_${input.reference}`,
      state: 'paid',
    });
  }
}

function stripeForm(values: Record<string, string>): URLSearchParams {
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) form.set(key, value);
  return form;
}

export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe' as const;

  constructor(private readonly config: AppConfig) {}

  private requireSecret(): string {
    if (!this.config.stripeSecretKey) {
      throw Errors.providerNotConfigured('Stripe');
    }
    return this.config.stripeSecretKey;
  }

  private async call(path: string, form?: URLSearchParams, method = 'POST'): Promise<Record<string, unknown>> {
    const response = await fetch(`https://api.stripe.com/v1/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.requireSecret()}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      ...(form ? { body: form.toString() } : {}),
    });
    const body = (await response.json()) as Record<string, unknown>;
    if (!response.ok) {
      const message =
        typeof body.error === 'object' && body.error !== null && 'message' in body.error
          ? String((body.error as { message: unknown }).message)
          : `Stripe returned ${String(response.status)}`;
      throw Errors.dependency(`Payment provider rejected the request: ${message}`);
    }
    return body;
  }

  async createIntent(input: {
    readonly orderId: string;
    readonly amountMinor: number;
    readonly currency: string;
    readonly description: string;
    readonly metadata: Record<string, string>;
  }): Promise<IntentResult> {
    const form = stripeForm({
      amount: String(input.amountMinor),
      currency: input.currency.toLowerCase(),
      description: input.description,
      'automatic_payment_methods[enabled]': 'true',
    });
    for (const [key, value] of Object.entries({ order_id: input.orderId, ...input.metadata })) {
      form.set(`metadata[${key}]`, value);
    }
    const intent = await this.call('payment_intents', form);
    if (typeof intent.id !== 'string') {
      throw Errors.dependency('Payment provider returned no intent reference');
    }
    return {
      providerReference: intent.id,
      state: 'requires_action',
      ...(typeof intent.client_secret === 'string' ? { clientSecret: intent.client_secret } : {}),
    };
  }

  async refund(input: {
    readonly providerReference: string;
    readonly amountMinor: number;
    readonly currency: string;
  }): Promise<RefundResult> {
    const refund = await this.call(
      'refunds',
      stripeForm({
        payment_intent: input.providerReference,
        amount: String(input.amountMinor),
      }),
    );
    return {
      providerReference: typeof refund.id === 'string' ? refund.id : `stripe_refund_${Date.now()}`,
      state: refund.status === 'succeeded' || refund.status === 'pending' ? 'succeeded' : 'failed',
    };
  }

  verifyWebhook(rawBody: Buffer, signature: string | undefined): unknown {
    const secret = this.config.stripeWebhookSecret;
    if (!secret) throw Errors.providerNotConfigured('Stripe webhook verification');
    if (!signature) throw Errors.forbidden('Missing webhook signature');
    let timestamp: string | undefined;
    const signatures: string[] = [];
    for (const part of signature.split(',')) {
      const [key, value] = part.split('=', 2);
      if (key === 't') timestamp = value;
      if (key === 'v1' && value) signatures.push(value);
    }
    if (!timestamp || signatures.length === 0) {
      throw Errors.forbidden('Invalid webhook signature');
    }
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.${rawBody.toString('utf8')}`)
      .digest('hex');
    const valid = signatures.some((candidate) => {
      const a = Buffer.from(candidate);
      const b = Buffer.from(expected);
      return a.length === b.length && timingSafeEqual(a, b);
    });
    if (!valid) throw Errors.forbidden('Invalid webhook signature');
    return JSON.parse(rawBody.toString('utf8')) as unknown;
  }

  async createConnectedAccount(input: {
    readonly userId: string;
    readonly countryCode: string;
    readonly currency: string;
  }): Promise<ConnectResult> {
    const account = await this.call(
      'accounts',
      stripeForm({
        type: 'express',
        country: input.countryCode,
        'capabilities[transfers][requested]': 'true',
        'metadata[user_id]': input.userId,
      }),
    );
    const accountId = typeof account.id === 'string' ? account.id : undefined;
    if (!accountId) throw Errors.dependency('Payment provider returned no connected account');
    const link = await this.call(
      'account_links',
      stripeForm({
        account: accountId,
        type: 'account_onboarding',
        ...(this.config.stripeConnectReturnUrl
          ? { return_url: this.config.stripeConnectReturnUrl }
          : {}),
      }),
    );
    return {
      providerAccountId: accountId,
      kycStatus: 'pending',
      payoutsEnabled: account.payouts_enabled === true,
      requirementsDue: Array.isArray(
        (account.requirements as { currently_due?: unknown } | undefined)?.currently_due,
      )
        ? ((account.requirements as { currently_due: unknown[] }).currently_due as string[])
        : [],
      ...(typeof link.url === 'string' ? { onboardingUrl: link.url } : {}),
    };
  }

  async createTransfer(input: {
    readonly providerAccountId: string;
    readonly amountMinor: number;
    readonly currency: string;
    readonly reference: string;
  }): Promise<TransferResult> {
    const transfer = await this.call(
      'transfers',
      stripeForm({
        amount: String(input.amountMinor),
        currency: input.currency.toLowerCase(),
        destination: input.providerAccountId,
        'metadata[reference]': input.reference,
      }),
    );
    const id = typeof transfer.id === 'string' ? transfer.id : undefined;
    if (!id) throw Errors.dependency('Payment provider returned no transfer reference');
    return { providerTransferId: id, state: 'in_transit' };
  }
}

export function createPaymentProvider(config: AppConfig): PaymentProvider {
  return config.paymentDriver === 'stripe'
    ? new StripePaymentProvider(config)
    : new FakePaymentProvider();
}

export interface StorePurchase {
  readonly providerReference: string;
  readonly state: 'active' | 'expired' | 'cancelled';
  readonly currentPeriodEnd?: string;
}

export interface StoreBillingProvider {
  readonly name: 'fake' | 'store';
  verify(input: {
    readonly provider: 'apple' | 'google';
    readonly receipt: string;
    readonly productId?: string;
  }): Promise<StorePurchase>;
}

export class FakeStoreBillingProvider implements StoreBillingProvider {
  readonly name = 'fake' as const;

  verify(input: {
    readonly provider: 'apple' | 'google';
    readonly receipt: string;
    readonly productId?: string;
  }): Promise<StorePurchase> {
    let parsed: {
      provider_reference?: unknown;
      state?: unknown;
      current_period_end?: unknown;
      product_id?: unknown;
    };
    try {
      parsed = JSON.parse(input.receipt) as typeof parsed;
    } catch {
      throw Errors.validation([
        { field: 'receipt', code: 'invalid_value', message: 'fake receipts are JSON objects' },
      ]);
    }
    if (typeof parsed.provider_reference !== 'string' || parsed.provider_reference.length < 4) {
      throw Errors.validation([
        {
          field: 'receipt',
          code: 'invalid_value',
          message: 'provider_reference is required in a fake receipt',
        },
      ]);
    }
    if (input.productId && parsed.product_id && parsed.product_id !== input.productId) {
      throw Errors.conflict('receipt_product_mismatch', 'The receipt is for a different product');
    }
    return Promise.resolve({
      providerReference: parsed.provider_reference,
      state:
        parsed.state === 'expired' || parsed.state === 'cancelled' ? parsed.state : 'active',
      ...(typeof parsed.current_period_end === 'string'
        ? { currentPeriodEnd: parsed.current_period_end }
        : {}),
    });
  }
}

export class UnavailableStoreBillingProvider implements StoreBillingProvider {
  readonly name = 'store' as const;

  verify(): Promise<StorePurchase> {
    return Promise.reject(Errors.providerNotConfigured('Store purchase verification'));
  }
}

export function createStoreBillingProvider(config: AppConfig): StoreBillingProvider {
  return config.storeBillingDriver === 'store'
    ? new UnavailableStoreBillingProvider()
    : new FakeStoreBillingProvider();
}
