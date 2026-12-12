import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createTestConfig } from '@swolo/platform';
import { AppError } from '../src/common/app-error.js';
import {
  appleNotificationKind,
  createStoreBillingProvider,
  decodeAppleJws,
  decodeGoogleRtdn,
  FakeStoreBillingProvider,
  GooglePlayBillingProvider,
  mapGoogleProduct,
  mapGoogleSubscription,
  StoreBillingProviderRouter,
  validateAppleTransaction,
  verifyAppleCertificateChain,
} from '../src/payments/store-billing.js';
import { isPaymentHoldExpired } from '../src/professional/booking-expiry.scheduler.js';

const now = new Date('2026-12-10T12:00:00.000Z');

function applePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    bundleId: 'com.swolo.app',
    environment: 'Production',
    productId: 'swolo.premium.monthly',
    transactionId: '2000000001',
    originalTransactionId: '1000000001',
    purchaseDate: now.getTime() - 60_000,
    expiresDate: now.getTime() + 86_400_000,
    ...overrides,
  };
}

function errorCode(error: unknown): string | undefined {
  return error instanceof AppError ? error.code : undefined;
}

describe('Apple signed transactions', () => {
  it('rejects a document that is not a three-part JWS', () => {
    expect(() => decodeAppleJws('not-a-jws')).toThrow(/invalid shape/);
  });

  it('rejects a payload that is not base64url JSON', () => {
    expect(() => decodeAppleJws('a.b.c')).toThrow(/not valid base64url|not valid JSON/);
  });

  it('rejects a chain that contains only the pinned root', () => {
    const root = Buffer.from(
      readFileSync(path.join(__dirname, '../src/payments/certs/AppleRootCA-G3.pem'), 'utf8'),
    );
    const body = root
      .toString('utf8')
      .replace(/-----BEGIN CERTIFICATE-----/, '')
      .replace(/-----END CERTIFICATE-----/, '')
      .replace(/\s/g, '');
    expect(() => verifyAppleCertificateChain([body], now)).toThrow(/no leaf certificate/);
  });

  it('accepts an active subscription and keeps the original transaction as identity', () => {
    const purchase = validateAppleTransaction(applePayload(), {
      bundleId: 'com.swolo.app',
      environment: 'production',
      storeProductId: 'swolo.premium.monthly',
      now,
    });
    expect(purchase.state).toBe('active');
    expect(purchase.providerReference).toBe('1000000001');
    expect(purchase.transactionReference).toBe('2000000001');
    expect(purchase.currentPeriodEnd).toBe(new Date(now.getTime() + 86_400_000).toISOString());
  });

  it('marks a lapsed subscription as expired', () => {
    const purchase = validateAppleTransaction(
      applePayload({ expiresDate: now.getTime() - 1 }),
      { bundleId: 'com.swolo.app', environment: 'production', now },
    );
    expect(purchase.state).toBe('expired');
  });

  it('marks a revoked transaction as cancelled', () => {
    const purchase = validateAppleTransaction(
      applePayload({ revocationDate: now.getTime() - 1_000, revocationReason: 0 }),
      { bundleId: 'com.swolo.app', environment: 'production', now },
    );
    expect(purchase.state).toBe('cancelled');
    expect(purchase.revocationReason).toBe('0');
  });

  it('refuses a transaction for another bundle, environment or product', () => {
    expect(
      errorCode(
        (() => {
          try {
            validateAppleTransaction(applePayload({ bundleId: 'com.other.app' }), {
              bundleId: 'com.swolo.app',
              environment: 'production',
              now,
            });
          } catch (error) {
            return error;
          }
          return undefined;
        })(),
      ),
    ).toBe('receipt_bundle_mismatch');

    // A sandbox transaction never grants a production entitlement unless the
    // owner enables the review window explicitly.
    expect(() =>
      validateAppleTransaction(applePayload({ environment: 'Sandbox' }), {
        bundleId: 'com.swolo.app',
        environment: 'production',
        now,
      }),
    ).toThrow(/other App Store environment/);
    const sandbox = validateAppleTransaction(applePayload({ environment: 'Sandbox' }), {
      bundleId: 'com.swolo.app',
      environment: 'production',
      allowSandbox: true,
      now,
    });
    expect(sandbox.environment).toBe('sandbox');
    expect(() =>
      validateAppleTransaction(applePayload({ environment: 'Production' }), {
        bundleId: 'com.swolo.app',
        environment: 'sandbox',
        now,
      }),
    ).toThrow(/other App Store environment/);

    expect(() =>
      validateAppleTransaction(applePayload(), {
        bundleId: 'com.swolo.app',
        environment: 'production',
        storeProductId: 'swolo.premium.yearly',
        now,
      }),
    ).toThrow(/different product/);
  });

  it('refuses a transaction without a transaction id', () => {
    expect(() =>
      validateAppleTransaction(applePayload({ transactionId: undefined }), {
        bundleId: 'com.swolo.app',
        environment: 'production',
        now,
      }),
    ).toThrow(/no transactionId/);
  });

  it('maps App Store notification types to entitlement actions', () => {
    expect(appleNotificationKind('DID_RENEW', {})).toBe('renewal');
    expect(appleNotificationKind('EXPIRED', {})).toBe('expired');
    expect(appleNotificationKind('REFUND', {})).toBe('refund');
    expect(appleNotificationKind('REVOKE', {})).toBe('revoked');
    expect(appleNotificationKind('DID_CHANGE_RENEWAL_STATUS', { autoRenewStatus: 0 })).toBe(
      'cancel_scheduled',
    );
    expect(appleNotificationKind('CONSUMPTION_REQUEST', {})).toBe('ignored');
  });
});

describe('Google Play purchases', () => {
  it('maps an active subscription with its latest order and expiry', () => {
    const mapped = mapGoogleSubscription(
      {
        subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
        latestOrderId: 'GPA.1234-5678',
        lineItems: [
          {
            productId: 'swolo.premium.monthly',
            expiryTime: '2027-01-10T12:00:00.000Z',
            autoRenewingPlan: { autoRenewEnabled: true },
          },
        ],
      },
      now,
    );
    expect(mapped.state).toBe('active');
    expect(mapped.transactionReference).toBe('GPA.1234-5678');
    expect(mapped.autoRenewing).toBe(true);
    expect(mapped.currentPeriodEnd).toBe('2027-01-10T12:00:00.000Z');
  });

  it('keeps access for a cancelled subscription until the paid period ends', () => {
    const mapped = mapGoogleSubscription(
      {
        subscriptionState: 'SUBSCRIPTION_STATE_CANCELED',
        lineItems: [{ expiryTime: '2027-01-10T12:00:00.000Z' }],
      },
      now,
    );
    expect(mapped.state).toBe('active');
  });

  it('treats expired, on-hold, pending and missing-expiry states as no access', () => {
    for (const state of [
      'SUBSCRIPTION_STATE_EXPIRED',
      'SUBSCRIPTION_STATE_ON_HOLD',
      'SUBSCRIPTION_STATE_PENDING',
    ]) {
      expect(
        mapGoogleSubscription(
          {
            subscriptionState: state,
            lineItems: [{ expiryTime: '2027-01-10T12:00:00.000Z' }],
          },
          now,
        ).state,
      ).toBe('expired');
    }
    expect(mapGoogleSubscription({ subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE' }, now).state).toBe(
      'expired',
    );
  });

  it('maps one-time product purchase states', () => {
    expect(mapGoogleProduct({ purchaseState: 0, orderId: 'GPA.1' }).state).toBe('active');
    expect(mapGoogleProduct({ purchaseState: 1 }).state).toBe('cancelled');
    expect(mapGoogleProduct({ purchaseState: 2 }).state).toBe('expired');
  });

  it('decodes a Pub/Sub envelope', () => {
    const data = {
      packageName: 'com.swolo.app',
      subscriptionNotification: { notificationType: 2, purchaseToken: 'token-123' },
    };
    const decoded = decodeGoogleRtdn({
      message: { data: Buffer.from(JSON.stringify(data)).toString('base64') },
    });
    expect(decoded.subscriptionNotification?.purchaseToken).toBe('token-123');
  });

  it('verifies a subscription with the Play Developer API and acknowledges it', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const config = createTestConfig({
      STORE_BILLING_DRIVER: 'store',
      GOOGLE_PLAY_PACKAGE_NAME: 'com.swolo.app',
      GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: JSON.stringify({
        client_email: 'billing@swolo.iam.gserviceaccount.com',
        private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        token_uri: 'https://oauth2.test/token',
      }),
    });
    const calls: string[] = [];
    const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url === 'https://oauth2.test/token') {
        return new Response(JSON.stringify({ access_token: 'access-token', expires_in: 3600 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/purchases/subscriptionsv2/tokens/')) {
        return new Response(
          JSON.stringify({
            subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
            latestOrderId: 'GPA.9999',
            acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING',
            lineItems: [
              {
                productId: 'swolo.premium.monthly',
                expiryTime: '2027-01-10T12:00:00.000Z',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith(':acknowledge')) {
        return new Response('{}', { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const provider = new GooglePlayBillingProvider(config, fetchImpl);
    const purchase = await provider.verify({
      provider: 'google',
      receipt: 'abcdefghijklmnopqrstuvwxyz.0123456789',
      storeProductId: 'swolo.premium.monthly',
      kind: 'subscription',
    });
    expect(purchase.state).toBe('active');
    expect(purchase.providerReference).toBe('abcdefghijklmnopqrstuvwxyz.0123456789');
    expect(purchase.currentPeriodEnd).toBe('2027-01-10T12:00:00.000Z');
    expect(calls.some((call) => call.endsWith(':acknowledge') && call.startsWith('POST'))).toBe(
      true,
    );
  });

  it('uses the real router only when the store driver is selected', () => {
    const local = createTestConfig();
    expect(createStoreBillingProvider(local)).toBeInstanceOf(FakeStoreBillingProvider);
    const store = createTestConfig({ STORE_BILLING_DRIVER: 'store' });
    expect(createStoreBillingProvider(store)).toBeInstanceOf(StoreBillingProviderRouter);
  });
});

describe('paid booking holds', () => {
  it('expires only an unpaid hold whose window has passed', () => {
    expect(isPaymentHoldExpired('pending_payment', '2026-12-10T11:59:00.000Z', now)).toBe(true);
    expect(isPaymentHoldExpired('pending_payment', '2026-12-10T12:30:00.000Z', now)).toBe(false);
    expect(isPaymentHoldExpired('pending', '2026-12-10T11:00:00.000Z', now)).toBe(false);
    expect(isPaymentHoldExpired('confirmed', '2026-12-10T11:00:00.000Z', now)).toBe(false);
    expect(isPaymentHoldExpired('pending_payment', null, now)).toBe(false);
  });
});
