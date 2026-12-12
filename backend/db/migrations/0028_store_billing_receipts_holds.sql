-- Store billing settlement, immutable receipts and paid-booking hold expiry.
--
-- B-03/B-05/F-18: Apple and Google purchases are verified server-side, their
-- renewal, expiry and refund notifications are applied idempotently, receipts
-- are issued once, and an unpaid booking stops occupying a trainer's calendar
-- after its payment window.

-- ---------------------------------------------------------------------------
-- Paid booking holds
-- ---------------------------------------------------------------------------

ALTER TABLE booking
  ADD COLUMN payment_due_at timestamptz NOT NULL DEFAULT (now() + interval '30 minutes');

-- Existing holds get the full window from their creation time, not from the
-- migration clock.
UPDATE booking
   SET payment_due_at = created_at + interval '30 minutes'
 WHERE status = 'pending_payment';

CREATE INDEX idx_booking_payment_due
  ON booking (payment_due_at)
  WHERE status = 'pending_payment';

ALTER TABLE booking DROP CONSTRAINT IF EXISTS booking_status_check;
ALTER TABLE booking
  ADD CONSTRAINT booking_status_check
  CHECK (status IN (
    'pending_payment', 'pending', 'confirmed', 'waitlisted', 'declined',
    'cancelled', 'completed', 'no_show', 'expired'
  ));

-- ---------------------------------------------------------------------------
-- Store notifications
-- ---------------------------------------------------------------------------

CREATE TABLE store_notification (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  provider text NOT NULL CHECK (provider IN ('apple', 'google')),
  provider_notification_id text NOT NULL,
  kind text NOT NULL
    CHECK (kind IN ('renewal', 'expired', 'refund', 'revoked', 'cancel_scheduled', 'ignored')),
  payload jsonb NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_notification_id)
);

CREATE INDEX idx_store_notification_unprocessed
  ON store_notification (provider, created_at)
  WHERE processed_at IS NULL;

-- ---------------------------------------------------------------------------
-- Immutable order receipts
-- ---------------------------------------------------------------------------

CREATE TABLE order_receipt (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  order_id uuid NOT NULL UNIQUE REFERENCES payment_order (id) ON DELETE RESTRICT,
  receipt_number text NOT NULL UNIQUE CHECK (char_length(receipt_number) BETWEEN 8 AND 80),
  document jsonb NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now()
);
