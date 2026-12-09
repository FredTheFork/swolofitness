# Phase 13 — Payments, subscriptions, bookings and monetisation

| | |
|---|---|
| Status | Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun |
| Date | 2026-12-08 |
| Migrations | `0019`–`0022`; existing `0005` payment tables |
| Contract | Payment, product, subscription, payout and store-verification paths |

## 1. Brief as received

Build production-grade commercial infrastructure, not a redirect button: a payment abstraction supporting approved providers and native app-store billing; server-controlled commercial products; permanent orders, payments, attempts, statuses, refunds, charges, subscriptions, payouts, commission, tax records, provider references and receipts; server-side confirmation, webhooks, signature verification, idempotency, duplicate-payment prevention, refund/failure handling, reconciliation, webhook retry and transaction auditing. Support trainer onboarding, identity verification, payout eligibility, commission, refunds, disputes, tax reporting, currency and settlement under an approved connected-account model.

Implement transaction classification by product and storefront, StoreKit/Play Billing where required, server-side receipt/purchase verification, subscription status/renewal/expiry/cancellation/refund/grace and entitlements, and an explicit matrix by product type and storefront. Implement subscription creation, entitlement, renewal, cancellation, expiry, upgrade/downgrade, failed renewal, refund, access revocation and auditable finance. Never store raw card details.

## 2. Scope decisions

- `PaymentProvider` is the only path to a provider. `FakePaymentProvider` is the fully exercisable local adapter; `StripePaymentProvider` implements Payment Intents, refunds, connected accounts, transfers and HMAC webhook verification. Fake is forbidden in production by configuration.
- Store billing is a separate port. `UnavailableStoreBillingProvider` deliberately returns 503 in production until approved Apple/Google verification credentials exist; no unverified receipt is trusted or simulated in production. Development uses a fake store adapter behind the same port.
- Rail selection is server-side through `purchase_classification`; real-world services resolve to `external`/Stripe, while digital subscriptions and boosts resolve to `store_iap`/`play_billing` and require a platform. The client never chooses a rail.
- Orders are idempotent by `(buyer, key)`. Settlement is transactional and idempotent by provider reference. Paid bookings move out of `pending_payment`; subscription settlement creates entitlement rows.
- Webhooks check timestamp and HMAC signature, record each event before processing, and treat an unprocessed duplicate as a retry rather than dropping it. Attempts and last error are recorded; processing failures return an error so the provider retries.
- `tax_record` and `payment_dispute` are part of the schema, but no tax rate or jurisdiction is invented. Tax/dispute workflow completion is recorded as a known issue rather than faked.
- Store subscriptions and connected-account payouts are exercised locally through adapter/test paths. No live credentials, KYC, settlement or currency conversion is claimed.

## 3. Execution record

- `PaymentsService`: products and rail resolution, idempotent orders, fake auto-capture, Stripe intents, store verification, Stripe webhooks (raw-body HMAC, buyer/amount/currency validation, retry recovery and account updates), entitlement state, subscription cancellation, refunds with provider results, connected accounts, transfers, payout runs, finance summary, ledger entries and audit records. Settlement and refunds lock the order row to serialise duplicate deliveries; payouts debit professional net earnings without re-crediting commission already recognised at sale.
- `PaymentsController`: product, order, store verification, subscription, payment/refund, payout and connect routes, plus the public raw-body Stripe webhook. `StaffMarketplaceController` exposes products, payouts and finance to staff only.
- `payment-provider.ts` contains the ports and fake/Stripe adapters; store verification uses a separate provider port with a production unavailable guard.
- Migrations add `entitlement_key`, `external` order rail and payment metadata/attempt indexes; all applied locally.
- Native clients show price, server rail and subscription/entitlement state, cancel at period end, display payouts, and never confirm a purchase or attendance themselves.
- Integration coverage verifies store receipt activation/revocation, paid orders and linked bookings, class-cancellation refunds, refund-aware payout totals, staff-only finance and signature-free fake-provider flows. The Stripe adapter is not exercised against Stripe.

## 4. Acceptance

| Criterion | Result |
|---|---|
| Payments are server-verified | Met with the fake provider; Stripe implemented but unconfigured |
| Webhook processing is reliable | Signature/dedupe/retry design implemented; no live Stripe delivery |
| Duplicate charges are prevented | Met with order idempotency and provider-reference uniqueness |
| Refunds are processed correctly | Met on fake path with transaction and ledger updates |
| Subscription entitlements update | Met with store verification simulation and cancellation revocation |
| Trainer bookings are linked to correct transactions | Met through `booking.order_id` and payout selection |
| Platform-specific billing rules are enforced | Met in the server rail matrix; store clients do not purchase while unavailable |
| Financial records are auditable | Met on fake path with orders, payments, attempts, refunds, subscriptions, entitlements, payouts, ledger and audit |

**Limitations:** no real Stripe/Apple/Google account or credentials; no live webhook, StoreKit/Play purchase, KYC, tax calculation/reporting, dispute ingestion or settlement. Production store verification returns 503 by design. No iOS compile/run; no Android device run. No commit or push was made.
