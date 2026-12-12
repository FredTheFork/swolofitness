import { X509Certificate, createSign, verify as verifySignature } from 'node:crypto';
import type { AppConfig } from '@swolo/platform';
import { AppError, Errors } from '../common/app-error.js';
import { APPLE_ROOT_CA_G3_PEM } from './apple-root-ca-g3.js';

/**
 * Store billing adapters. Both adapters verify a store-signed document and
 * return the purchased product; a client assertion is never trusted on its
 * own. Apple transactions are JWS documents signed with an x5c certificate
 * chain that must reach the pinned Apple Root CA - G3. Google purchases are
 * resolved with the Play Developer API using a service account.
 */

export type StoreProviderName = 'apple' | 'google';

export interface StorePurchase {
  /** Stable identity for the purchase. Apple: original transaction id. */
  readonly providerReference: string;
  /** Identity of this transaction or order. */
  readonly transactionReference: string;
  readonly productId: string;
  readonly state: 'active' | 'expired' | 'cancelled';
  readonly currentPeriodEnd?: string;
  readonly purchasedAt?: string;
  readonly environment?: string;
  readonly revocationReason?: string;
  readonly autoRenewing?: boolean;
}

export interface StoreVerifyInput {
  readonly provider: StoreProviderName;
  /** StoreKit signed transaction (JWS) or Google Play purchase token. */
  readonly receipt: string;
  readonly storeProductId?: string;
  /** Product kind from SWOLO's catalogue: subscription or one-time. */
  readonly kind?: string;
}

export interface StoreBillingProvider {
  readonly name: 'fake' | 'store';
  verify(input: StoreVerifyInput): Promise<StorePurchase>;
  close?(): Promise<void>;
}

export type StoreNotificationKind =
  | 'renewal'
  | 'expired'
  | 'refund'
  | 'revoked'
  | 'cancel_scheduled'
  | 'ignored';

export interface StoreNotification {
  readonly provider: StoreProviderName;
  readonly id: string;
  readonly kind: StoreNotificationKind;
  readonly purchase?: StorePurchase;
  readonly environment?: string;
  /** Google only: the purchase token to re-read from the Play API. */
  readonly token?: string;
  /** Google only: which Play API resource the token addresses. */
  readonly productKind?: 'subscription' | 'product';
  readonly productId?: string;
}

function invalidReceipt(message: string): AppError {
  return new AppError(400, 'invalid_store_receipt', message);
}

function mismatch(code: string, message: string): AppError {
  return new AppError(409, code, message);
}

function decodeBase64Url(value: string, field: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw invalidReceipt(`The receipt ${field} is not valid base64url`);
  }
  const buffer = Buffer.from(value, 'base64url');
  if (buffer.length === 0) throw invalidReceipt(`The receipt ${field} is empty`);
  return buffer;
}

function decodeJsonSegment(value: string, field: string): unknown {
  try {
    return JSON.parse(decodeBase64Url(value, field).toString('utf8')) as unknown;
  } catch {
    throw invalidReceipt(`The receipt ${field} is not valid JSON`);
  }
}

interface AppleJws {
  readonly header: { alg?: unknown; x5c?: unknown };
  readonly payload: Record<string, unknown>;
  readonly signingInput: string;
  readonly signature: Buffer;
}

/** Decodes a JWS without trusting any part of it yet. Exported for tests. */
export function decodeAppleJws(token: string): AppleJws {
  const parts = token.split('.');
  if (parts.length !== 3) throw invalidReceipt('The signed transaction has an invalid shape');
  const [encodedHeader, encodedPayload, encodedSignature] = parts as [string, string, string];
  const header = decodeJsonSegment(encodedHeader, 'header');
  const payload = decodeJsonSegment(encodedPayload, 'payload');
  if (typeof header !== 'object' || header === null || Array.isArray(header)) {
    throw invalidReceipt('The signed transaction header is invalid');
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw invalidReceipt('The signed transaction payload is invalid');
  }
  return {
    header: header as AppleJws['header'],
    payload: payload as Record<string, unknown>,
    signingInput: `${encodedHeader}.${encodedPayload}`,
    signature: decodeBase64Url(encodedSignature, 'signature'),
  };
}

function parseCertificate(value: unknown, index: number): X509Certificate {
  if (typeof value !== 'string' || value.length === 0) {
    throw invalidReceipt(`The receipt certificate ${String(index)} is missing`);
  }
  try {
    return new X509Certificate(Buffer.from(value, 'base64'));
  } catch {
    throw invalidReceipt(`The receipt certificate ${String(index)} is not a certificate`);
  }
}

/**
 * Verifies the x5c chain against the pinned Apple root. The root is compared
 * byte for byte, so a chain from any other CA is rejected even if it is
 * otherwise well formed. Exported for tests.
 */
export function verifyAppleCertificateChain(
  x5c: unknown,
  now: Date = new Date(),
): X509Certificate {
  if (!Array.isArray(x5c) || x5c.length === 0) {
    throw invalidReceipt('The receipt does not carry a certificate chain');
  }
  const root = new X509Certificate(APPLE_ROOT_CA_G3_PEM);
  const provided = x5c.map((value, index) => parseCertificate(value, index));
  const leaf = provided[0];
  if (!leaf) throw invalidReceipt('The receipt does not carry a leaf certificate');
  if (leaf.raw.equals(root.raw)) {
    throw invalidReceipt('The receipt chain has no leaf certificate');
  }
  const chain = provided.filter((certificate) => !certificate.raw.equals(root.raw));
  chain.push(root);
  if (chain.length > 4) throw invalidReceipt('The receipt certificate chain is too long');
  for (let index = 0; index < chain.length - 1; index += 1) {
    const certificate = chain[index];
    const issuer = chain[index + 1];
    if (!certificate || !issuer) throw invalidReceipt('The receipt certificate chain is broken');
    if (!certificate.checkIssued(issuer) || !certificate.verify(issuer.publicKey)) {
      throw invalidReceipt('The receipt certificate chain is not signed by Apple');
    }
  }
  for (const certificate of chain) {
    if (now.getTime() < Date.parse(certificate.validFrom)) {
      throw invalidReceipt('The receipt certificate is not yet valid');
    }
    if (now.getTime() > Date.parse(certificate.validTo)) {
      throw invalidReceipt('The receipt certificate has expired');
    }
  }
  return leaf;
}

function verifyAppleSignature(jws: AppleJws, leaf: X509Certificate): void {
  if (jws.header.alg !== 'ES256') {
    throw invalidReceipt('The signed transaction does not use ES256');
  }
  if (leaf.publicKey.asymmetricKeyType !== 'ec') {
    throw invalidReceipt('The signed transaction key is not an elliptic-curve key');
  }
  const valid = verifySignature(
    'sha256',
    Buffer.from(jws.signingInput, 'utf8'),
    { key: leaf.publicKey, dsaEncoding: 'ieee-p1363' },
    jws.signature,
  );
  if (!valid) throw invalidReceipt('The signed transaction signature is not valid');
}

/**
 * Verifies and decodes an Apple signed transaction (StoreKit 2 `jwsRepresentation`).
 */
export function verifyAppleJws(
  token: string,
  now: Date = new Date(),
): { readonly payload: Record<string, unknown>; readonly environment?: string } {
  const jws = decodeAppleJws(token);
  const leaf = verifyAppleCertificateChain(jws.header.x5c, now);
  verifyAppleSignature(jws, leaf);
  return {
    payload: jws.payload,
    ...(typeof jws.payload.environment === 'string'
      ? { environment: jws.payload.environment }
      : {}),
  };
}

function requiredString(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw invalidReceipt(`The signed transaction has no ${key}`);
  }
  return value;
}

function optionalString(payload: Record<string, unknown>, key: string): string | undefined {
  const value = payload[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function optionalTimestamp(payload: Record<string, unknown>, key: string): Date | undefined {
  const value = payload[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  // Apple timestamps are milliseconds since the epoch.
  return new Date(value);
}

export interface AppleTransactionInput {
  readonly storeProductId?: string;
  readonly bundleId: string;
  readonly environment: 'sandbox' | 'production';
  /** App Review buys in sandbox against the production app. Off by default. */
  readonly allowSandbox?: boolean;
  readonly now?: Date;
}

/**
 * Applies SWOLO's purchase rules to a verified Apple transaction payload.
 * Exported so the rules can be tested without Apple-issued certificates.
 */
export function validateAppleTransaction(
  payload: Record<string, unknown>,
  input: AppleTransactionInput,
): StorePurchase {
  const bundleId = requiredString(payload, 'bundleId');
  if (bundleId !== input.bundleId) {
    throw mismatch(
      'receipt_bundle_mismatch',
      'The purchase was made for a different application',
    );
  }
  const environment = requiredString(payload, 'environment').toLowerCase();
  // A sandbox transaction must never grant a production entitlement by
  // default. App Review buys in sandbox against the production build, so the
  // owner can enable APPLE_ALLOW_SANDBOX_IN_PRODUCTION for a review window and
  // disable it after approval.
  const environmentAccepted =
    environment === input.environment ||
    (input.environment === 'production' &&
      environment === 'sandbox' &&
      input.allowSandbox === true);
  if (!environmentAccepted) {
    throw mismatch(
      'receipt_environment_mismatch',
      'The purchase comes from the other App Store environment',
    );
  }
  const productId = requiredString(payload, 'productId');
  if (input.storeProductId && productId !== input.storeProductId) {
    throw mismatch('receipt_product_mismatch', 'The receipt is for a different product');
  }
  const transactionId = requiredString(payload, 'transactionId');
  const originalTransactionId =
    optionalString(payload, 'originalTransactionId') ?? transactionId;
  const now = input.now ?? new Date();

  const revocationDate = optionalTimestamp(payload, 'revocationDate');
  if (revocationDate) {
    const revokedPurchase = optionalTimestamp(payload, 'purchaseDate');
    return {
      providerReference: originalTransactionId,
      transactionReference: transactionId,
      productId,
      state: 'cancelled',
      environment,
      ...(revokedPurchase ? { purchasedAt: revokedPurchase.toISOString() } : {}),
      revocationReason:
        typeof payload.revocationReason === 'number'
          ? String(payload.revocationReason)
          : 'revoked',
    };
  }

  const expiresAt = optionalTimestamp(payload, 'expiresDate');
  const state = expiresAt && expiresAt.getTime() <= now.getTime() ? 'expired' : 'active';
  const purchasedAt = optionalTimestamp(payload, 'purchaseDate');
  return {
    providerReference: originalTransactionId,
    transactionReference: transactionId,
    productId,
    state,
    environment,
    ...(expiresAt ? { currentPeriodEnd: expiresAt.toISOString() } : {}),
    ...(purchasedAt ? { purchasedAt: purchasedAt.toISOString() } : {}),
  };
}

interface AppleNotificationPayload {
  notificationType?: unknown;
  subtype?: unknown;
  notificationUUID?: unknown;
  data?: {
    signedTransactionInfo?: unknown;
    signedRenewalInfo?: unknown;
  };
}

interface AppleRenewalInfo {
  autoRenewStatus?: unknown;
}

/**
 * Maps an App Store Server Notification V2 type to an entitlement action.
 * Pure so the mapping is unit-testable without a live notification.
 */
export function appleNotificationKind(
  notificationType: string,
  renewal: AppleRenewalInfo,
): StoreNotificationKind {
  switch (notificationType) {
    case 'REFUND':
      return 'refund';
    case 'REVOKE':
      return 'revoked';
    case 'EXPIRED':
    case 'GRACE_PERIOD_EXPIRED':
      return 'expired';
    case 'DID_RENEW':
    case 'SUBSCRIBED':
    case 'OFFER_REDEEMED':
    case 'ONE_TIME_CHARGE':
    case 'RENEWAL_EXTENDED':
      return 'renewal';
    case 'DID_CHANGE_RENEWAL_STATUS':
      return renewal.autoRenewStatus === 0 ? 'cancel_scheduled' : 'renewal';
    case 'DID_FAIL_TO_RENEW':
      // A billing retry may still recover inside the grace period. The
      // transaction's expiry decides whether access continues.
      return 'renewal';
    default:
      return 'ignored';
  }
}

export class AppleStoreBillingProvider implements StoreBillingProvider {
  readonly name = 'store' as const;

  constructor(private readonly config: AppConfig) {}

  private assertion(): {
    bundleId: string;
    environment: 'sandbox' | 'production';
    allowSandbox: boolean;
  } {
    if (!this.config.appleBundleId) {
      throw Errors.providerNotConfigured('App Store billing');
    }
    return {
      bundleId: this.config.appleBundleId,
      environment: this.config.appleIapEnvironment,
      allowSandbox: this.config.appleAllowSandboxInProduction,
    };
  }

  verify(input: StoreVerifyInput): Promise<StorePurchase> {
    if (input.provider !== 'apple') {
      throw invalidReceipt('This adapter verifies Apple purchases only');
    }
    const verified = verifyAppleJws(input.receipt);
    const assertion = this.assertion();
    return Promise.resolve(
      validateAppleTransaction(verified.payload, {
        ...assertion,
        ...(input.storeProductId ? { storeProductId: input.storeProductId } : {}),
      }),
    );
  }

  /**
   * Verifies a notification's outer signed payload and the inner signed
   * transaction. Both must chain to Apple before any state changes.
   */
  verifyNotification(signedPayload: unknown): StoreNotification {
    if (typeof signedPayload !== 'string' || signedPayload.length === 0) {
      throw invalidReceipt('The notification has no signed payload');
    }
    const outer = verifyAppleJws(signedPayload);
    const payload = outer.payload as AppleNotificationPayload;
    const notificationType = requiredString(outer.payload, 'notificationType');
    const notificationId = requiredString(outer.payload, 'notificationUUID');
    const data = payload.data;
    const transactionToken = data?.signedTransactionInfo;
    if (typeof transactionToken !== 'string' || transactionToken.length === 0) {
      return { provider: 'apple', id: notificationId, kind: 'ignored' };
    }
    const inner = verifyAppleJws(transactionToken);
    const assertion = this.assertion();
    const purchase = validateAppleTransaction(inner.payload, assertion);
    let renewal: AppleRenewalInfo = {};
    if (typeof data?.signedRenewalInfo === 'string') {
      const renewalToken = data.signedRenewalInfo;
      const verifiedRenewal = verifyAppleJws(renewalToken);
      renewal = verifiedRenewal.payload;
    }
    const kind = appleNotificationKind(notificationType, renewal);
    return {
      provider: 'apple',
      id: notificationId,
      kind,
      purchase,
      ...(outer.environment ? { environment: outer.environment } : {}),
    };
  }
}

export class FakeStoreBillingProvider implements StoreBillingProvider {
  readonly name = 'fake' as const;

  verify(input: StoreVerifyInput): Promise<StorePurchase> {
    let parsed: {
      provider_reference?: unknown;
      transaction_reference?: unknown;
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
    if (
      input.storeProductId &&
      parsed.product_id &&
      parsed.product_id !== input.storeProductId
    ) {
      throw mismatch('receipt_product_mismatch', 'The receipt is for a different product');
    }
    return Promise.resolve({
      providerReference: parsed.provider_reference,
      transactionReference:
        typeof parsed.transaction_reference === 'string'
          ? parsed.transaction_reference
          : parsed.provider_reference,
      productId:
        typeof parsed.product_id === 'string'
          ? parsed.product_id
          : (input.storeProductId ?? 'fake.product'),
      state:
        parsed.state === 'expired' || parsed.state === 'cancelled' ? parsed.state : 'active',
      ...(typeof parsed.current_period_end === 'string'
        ? { currentPeriodEnd: parsed.current_period_end }
        : {}),
    });
  }
}

// ---------------------------------------------------------------------------
// Google Play
// ---------------------------------------------------------------------------

interface GoogleServiceAccount {
  readonly client_email: string;
  readonly private_key: string;
  readonly token_uri?: string;
}

function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function parseServiceAccount(raw: string | undefined): GoogleServiceAccount {
  if (!raw) throw Errors.providerNotConfigured('Google Play billing');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw Errors.providerNotConfigured('Google Play billing');
  }
  if (typeof parsed !== 'object' || parsed === null) {
    throw Errors.providerNotConfigured('Google Play billing');
  }
  const account = parsed as Partial<GoogleServiceAccount>;
  if (
    typeof account.client_email !== 'string' ||
    typeof account.private_key !== 'string' ||
    account.private_key.includes('BEGIN') === false
  ) {
    throw Errors.providerNotConfigured('Google Play billing');
  }
  return account as GoogleServiceAccount;
}

/** Pure mapping of a Play subscriptionsv2 resource. Exported for tests. */
export function mapGoogleSubscription(
  resource: Record<string, unknown>,
  now: Date = new Date(),
): Pick<StorePurchase, 'state' | 'currentPeriodEnd' | 'transactionReference' | 'autoRenewing'> {
  const rawState = typeof resource.subscriptionState === 'string' ? resource.subscriptionState : '';
  const items = Array.isArray(resource.lineItems) ? resource.lineItems : [];
  let expiry: Date | undefined;
  let productId: string | undefined;
  let autoRenewing: boolean | undefined;
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    if (productId === undefined && typeof row.productId === 'string') productId = row.productId;
    if (typeof row.expiryTime === 'string') {
      const parsed = new Date(row.expiryTime);
      if (!Number.isNaN(parsed.getTime()) && (!expiry || parsed > expiry)) expiry = parsed;
    }
    const plan = row.autoRenewingPlan;
    if (typeof plan === 'object' && plan !== null) {
      const enabled = (plan as Record<string, unknown>).autoRenewEnabled;
      if (typeof enabled === 'boolean') autoRenewing = enabled;
    }
  }
  const failureStates = new Set([
    'SUBSCRIPTION_STATE_EXPIRED',
    'SUBSCRIPTION_STATE_ON_HOLD',
    'SUBSCRIPTION_STATE_PAUSED',
    'SUBSCRIPTION_STATE_PENDING',
    'SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED',
    'SUBSCRIPTION_STATE_UNSPECIFIED',
  ]);
  let state: StorePurchase['state'];
  if (failureStates.has(rawState)) {
    state = 'expired';
  } else if (!expiry) {
    // A subscription without an expiry cannot be granted open-ended access.
    state = 'expired';
  } else if (expiry.getTime() <= now.getTime()) {
    state = 'expired';
  } else if (rawState === 'SUBSCRIPTION_STATE_CANCELED') {
    // Cancelled subscriptions keep access until the paid period ends.
    state = 'active';
  } else {
    state = 'active';
  }
  return {
    state,
    transactionReference:
      typeof resource.latestOrderId === 'string' ? resource.latestOrderId : '',
    ...(expiry ? { currentPeriodEnd: expiry.toISOString() } : {}),
    ...(autoRenewing !== undefined ? { autoRenewing } : {}),
  };
}

/** Pure mapping of a Play products.get resource. Exported for tests. */
export function mapGoogleProduct(
  resource: Record<string, unknown>,
): Pick<StorePurchase, 'state' | 'transactionReference' | 'purchasedAt'> {
  const purchaseState = resource.purchaseState;
  // Play: 0 = purchased, 1 = cancelled, 2 = pending. Pending grants nothing.
  const state: StorePurchase['state'] =
    purchaseState === 0 ? 'active' : purchaseState === 1 ? 'cancelled' : 'expired';
  const purchaseTime = resource.purchaseTimeMillis;
  return {
    state,
    transactionReference: typeof resource.orderId === 'string' ? resource.orderId : '',
    ...(typeof purchaseTime === 'string' || typeof purchaseTime === 'number'
      ? { purchasedAt: new Date(Number(purchaseTime)).toISOString() }
      : {}),
  };
}

interface CachedToken {
  readonly value: string;
  readonly expiresAt: number;
}

export class GooglePlayBillingProvider implements StoreBillingProvider {
  readonly name = 'store' as const;
  private token: CachedToken | undefined;

  constructor(
    private readonly config: AppConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private packageName(): string {
    if (!this.config.googlePlayPackageName) {
      throw Errors.providerNotConfigured('Google Play billing');
    }
    return this.config.googlePlayPackageName;
  }

  private async accessToken(): Promise<string> {
    const cached = this.token;
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.value;
    const account = parseServiceAccount(this.config.googlePlayServiceAccountJson);
    const tokenUri = account.token_uri ?? 'https://oauth2.googleapis.com/token';
    const now = Math.floor(Date.now() / 1000);
    const header = encodeJson({ alg: 'RS256', typ: 'JWT' });
    const claims = encodeJson({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    });
    const signingInput = `${header}.${claims}`;
    let assertion: string;
    try {
      assertion = createSign('RSA-SHA256')
        .update(signingInput)
        .sign(account.private_key)
        .toString('base64url');
    } catch {
      throw Errors.providerNotConfigured('Google Play billing');
    }
    const response = await this.fetchImpl(tokenUri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${signingInput}.${assertion}`,
      }).toString(),
    });
    if (!response.ok) {
      throw Errors.dependency('Google Play rejected the service account credentials');
    }
    const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof body.access_token !== 'string') {
      throw Errors.dependency('Google Play returned no access token');
    }
    const ttl = typeof body.expires_in === 'number' ? body.expires_in : 3600;
    this.token = { value: body.access_token, expiresAt: Date.now() + ttl * 1000 };
    return body.access_token;
  }

  private async get(path: string): Promise<Record<string, unknown>> {
    const response = await this.fetchImpl(
      `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(
        this.packageName(),
      )}/${path}`,
      {
        headers: {
          authorization: `Bearer ${await this.accessToken()}`,
          accept: 'application/json',
        },
      },
    );
    if (response.status === 401 || response.status === 403) {
      throw Errors.dependency('Google Play rejected the developer credentials');
    }
    if (response.status === 400 || response.status === 404 || response.status === 410) {
      throw invalidReceipt('Google Play does not recognise this purchase token');
    }
    if (!response.ok) {
      throw Errors.dependency(`Google Play returned ${String(response.status)}`);
    }
    return (await response.json()) as Record<string, unknown>;
  }

  private async post(path: string): Promise<void> {
    const response = await this.fetchImpl(
      `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(
        this.packageName(),
      )}/${path}`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await this.accessToken()}`,
          'content-type': 'application/json',
        },
        body: '{}',
      },
    );
    if (!response.ok) {
      throw Errors.dependency(`Google Play could not acknowledge the purchase (${String(response.status)})`);
    }
  }

  async verify(input: StoreVerifyInput): Promise<StorePurchase> {
    if (input.provider !== 'google') {
      throw invalidReceipt('This adapter verifies Google Play purchases only');
    }
    if (!/^[A-Za-z0-9._-]{20,4096}$/.test(input.receipt)) {
      throw invalidReceipt('The purchase token has an invalid shape');
    }
    if (!input.storeProductId) {
      throw Errors.validation([
        {
          field: 'product_id',
          code: 'invalid_value',
          message: 'this product has no store product id',
        },
      ]);
    }
    const token = input.receipt;
    const subscription = input.kind === 'subscription';
    if (subscription) {
      const resource = await this.get(
        `purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}`,
      );
      const mapped = mapGoogleSubscription(resource);
      const lineItems = Array.isArray(resource.lineItems) ? resource.lineItems : [];
      const productIds = lineItems
        .map((item) =>
          typeof item === 'object' && item !== null
            ? (item as Record<string, unknown>).productId
            : undefined,
        )
        .filter((value): value is string => typeof value === 'string');
      if (productIds.length > 0 && !productIds.includes(input.storeProductId)) {
        throw mismatch('receipt_product_mismatch', 'The receipt is for a different product');
      }
      if (resource.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING') {
        await this.post(
          `purchases/subscriptions/${encodeURIComponent(
            input.storeProductId,
          )}/tokens/${encodeURIComponent(token)}:acknowledge`,
        );
      }
      return {
        providerReference: token,
        transactionReference: mapped.transactionReference || token,
        productId: input.storeProductId,
        state: mapped.state,
        ...(mapped.currentPeriodEnd ? { currentPeriodEnd: mapped.currentPeriodEnd } : {}),
        ...(mapped.autoRenewing !== undefined ? { autoRenewing: mapped.autoRenewing } : {}),
      };
    }
    const resource = await this.get(
      `purchases/products/${encodeURIComponent(
        input.storeProductId,
      )}/tokens/${encodeURIComponent(token)}`,
    );
    const mapped = mapGoogleProduct(resource);
    if (resource.acknowledgementState === 0) {
      await this.post(
        `purchases/products/${encodeURIComponent(
          input.storeProductId,
        )}/tokens/${encodeURIComponent(token)}:acknowledge`,
      );
    }
    return {
      providerReference: token,
      transactionReference: mapped.transactionReference || token,
      productId: input.storeProductId,
      state: mapped.state,
      ...(mapped.purchasedAt ? { purchasedAt: mapped.purchasedAt } : {}),
    };
  }
}

export interface GoogleRtdnData {
  readonly packageName?: unknown;
  readonly subscriptionNotification?: {
    readonly notificationType?: unknown;
    readonly purchaseToken?: unknown;
    readonly subscriptionId?: unknown;
  };
  readonly oneTimeProductNotification?: {
    readonly notificationType?: unknown;
    readonly purchaseToken?: unknown;
    readonly sku?: unknown;
  };
  readonly testNotification?: unknown;
}

/** Decodes the Pub/Sub push envelope into the RTDN body. */
export function decodeGoogleRtdn(body: unknown): GoogleRtdnData {
  if (typeof body !== 'object' || body === null) {
    throw invalidReceipt('The notification body is invalid');
  }
  const message = (body as Record<string, unknown>).message;
  if (typeof message !== 'object' || message === null) {
    // Pub/Sub test messages may post the data object directly.
    return body as GoogleRtdnData;
  }
  const data = (message as Record<string, unknown>).data;
  if (typeof data !== 'string') throw invalidReceipt('The notification has no data');
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(data, 'base64').toString('utf8')) as unknown;
  } catch {
    throw invalidReceipt('The notification data is not base64 JSON');
  }
  if (typeof decoded !== 'object' || decoded === null) {
    throw invalidReceipt('The notification data is invalid');
  }
  return decoded as GoogleRtdnData;
}

export function googleNotificationTarget(
  data: GoogleRtdnData,
): { kind: 'subscription' | 'product'; token: string; productId?: string } | null {
  const subscription = data.subscriptionNotification;
  if (subscription && typeof subscription.purchaseToken === 'string') {
    return {
      kind: 'subscription',
      token: subscription.purchaseToken,
      ...(typeof subscription.subscriptionId === 'string'
        ? { productId: subscription.subscriptionId }
        : {}),
    };
  }
  const product = data.oneTimeProductNotification;
  if (product && typeof product.purchaseToken === 'string') {
    return {
      kind: 'product',
      token: product.purchaseToken,
      ...(typeof product.sku === 'string' ? { productId: product.sku } : {}),
    };
  }
  return null;
}

export function googleNotificationKind(notificationType: unknown): StoreNotificationKind {
  switch (Number(notificationType)) {
    case 2: // RENEWED
    case 1: // RECOVERED
    case 4: // PURCHASED
    case 7: // RESTARTED
      return 'renewal';
    case 3: // CANCELED: access continues to the paid period end
      return 'cancel_scheduled';
    case 8: // REVOKED
      return 'revoked';
    case 9: // EXPIRED
    case 5: // ON_HOLD
    case 13: // PAUSED
      return 'expired';
    default:
      return 'ignored';
  }
}

export function createStoreBillingProvider(config: AppConfig): StoreBillingProvider {
  if (config.storeBillingDriver !== 'store') return new FakeStoreBillingProvider();
  // The adapter is chosen per request from the verified document's provider.
  // A combined provider keeps the local/test surface simple while refusing a
  // document from the other store.
  return new StoreBillingProviderRouter(config);
}

/**
 * Routes a verification to the correct store adapter. Both adapters are real
 * server-side verifiers; neither trusts the client.
 */
export class StoreBillingProviderRouter implements StoreBillingProvider {
  readonly name = 'store' as const;
  private readonly apple: AppleStoreBillingProvider;
  private readonly google: GooglePlayBillingProvider;

  constructor(config: AppConfig) {
    this.apple = new AppleStoreBillingProvider(config);
    this.google = new GooglePlayBillingProvider(config);
  }

  verify(input: StoreVerifyInput): Promise<StorePurchase> {
    return input.provider === 'apple'
      ? this.apple.verify(input)
      : this.google.verify(input);
  }

  verifyAppleNotification(signedPayload: unknown): StoreNotification {
    return this.apple.verifyNotification(signedPayload);
  }

  verifyGoogleNotification(body: unknown): StoreNotification {
    const data = decodeGoogleRtdn(body);
    const target = googleNotificationTarget(data);
    if (!target) {
      return {
        provider: 'google',
        id: `google:${Date.now().toString()}:${Math.random().toString(36).slice(2)}`,
        kind: 'ignored',
      };
    }
    const kind = googleNotificationKind(
      data.subscriptionNotification?.notificationType ??
        data.oneTimeProductNotification?.notificationType,
    );
    const envelope =
      typeof body === 'object' && body !== null
        ? (body as Record<string, unknown>).message
        : undefined;
    const messageId =
      typeof envelope === 'object' && envelope !== null
        ? (envelope as Record<string, unknown>).messageId
        : undefined;
    const id =
      typeof messageId === 'string' && messageId.length > 0
        ? `pubsub:${messageId}`
        : `direct:${target.kind}:${target.token}:${String(Date.now())}`;
    return {
      provider: 'google',
      id,
      kind,
      token: target.token,
      productKind: target.kind,
      ...(target.productId ? { productId: target.productId } : {}),
      // The state is re-fetched by the caller with a fresh Play API read; a
      // notification body is a hint, never proof of entitlement.
    };
  }

  async close(): Promise<void> {
    // No persistent transport is held.
  }
}
