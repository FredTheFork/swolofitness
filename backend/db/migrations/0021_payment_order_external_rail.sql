-- Phase 13 follow-up: orders settled through an external processor need an
-- explicit `external` rail. The original constraint predates the marketplace
-- rail and is replaced here without changing dependent data.
ALTER TABLE payment_order DROP CONSTRAINT IF EXISTS payment_order_rail_check;
ALTER TABLE payment_order
  ADD CONSTRAINT payment_order_rail_check
  CHECK (rail IN ('external', 'store_iap', 'play_billing', 'stripe', 'offline', 'free'));
