-- Phase 3 schema v1 — trainers, bookings, payments and entitlements.

-- ---------------------------------------------------------------------------
-- Payments: the single sellable unit and the single rail authority
-- ---------------------------------------------------------------------------

CREATE TABLE product (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  owner_type text NOT NULL CHECK (owner_type IN ('event', 'service', 'subscription', 'boost', 'store_item')),
  owner_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN (
    'event_ticket', 'service', 'subscription', 'boost', 'store_item'
  )),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency_code char(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  store_product_id text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_type, owner_id, kind)
);

CREATE INDEX idx_product_active ON product (kind, is_active);

CREATE TABLE purchase_classification (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  product_kind text NOT NULL CHECK (product_kind IN (
    'event_ticket', 'service', 'subscription', 'boost', 'store_item'
  )),
  region text NOT NULL CHECK (char_length(region) BETWEEN 2 AND 8),
  rail text NOT NULL CHECK (rail IN ('store_iap', 'play_billing', 'stripe', 'offline', 'free')),
  rationale text NOT NULL CHECK (char_length(rationale) BETWEEN 1 AND 500),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_to timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT purchase_classification_window CHECK (valid_to IS NULL OR valid_to > valid_from),
  CONSTRAINT ex_purchase_classification_effective
    EXCLUDE USING gist (
      product_kind WITH =,
      region WITH =,
      tstzrange(valid_from, COALESCE(valid_to, 'infinity'::timestamptz), '[)') WITH &&
    )
);

-- ---------------------------------------------------------------------------
-- Trainers and bookings — TrainersModule / BookingsModule (8 tables)
-- ---------------------------------------------------------------------------

CREATE TABLE professional_profile (
  user_id uuid PRIMARY KEY REFERENCES app_user (id) ON DELETE CASCADE,
  professional_name text NOT NULL CHECK (char_length(professional_name) BETWEEN 1 AND 120),
  bio text CHECK (bio IS NULL OR char_length(bio) <= 2000),
  specialities text[] NOT NULL DEFAULT '{}',
  years_experience smallint CHECK (years_experience IS NULL OR years_experience BETWEEN 0 AND 70),
  operating_city text,
  operating_country_code char(2) CHECK (operating_country_code IS NULL OR operating_country_code ~ '^[A-Z]{2}$'),
  location geography(Point, 4326),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending', 'verified', 'rejected', 'suspended', 'revoked')),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_professional_profile_discovery ON professional_profile (status, operating_city);

CREATE TABLE professional_qualification (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  issuer text NOT NULL CHECK (char_length(issuer) BETWEEN 1 AND 160),
  issued_on date,
  expires_on date,
  evidence_media_id uuid REFERENCES media_asset (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'verified', 'rejected', 'expired')),
  reviewed_by uuid REFERENCES app_user (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_qualification_dates CHECK (expires_on IS NULL OR issued_on IS NULL OR expires_on >= issued_on)
);

CREATE TABLE professional_photo (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  media_id uuid NOT NULL REFERENCES media_asset (id) ON DELETE CASCADE,
  position smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, position),
  UNIQUE (user_id, media_id)
);

CREATE TABLE professional_service (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  activity_node_id uuid NOT NULL REFERENCES activity_node (id) ON DELETE RESTRICT,
  venue_id uuid REFERENCES venue (id) ON DELETE SET NULL,
  product_id uuid REFERENCES product (id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  kind text NOT NULL CHECK (kind IN ('one_to_one', 'small_group', 'large_group', 'online')),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 15 AND 480),
  capacity integer NOT NULL DEFAULT 1 CHECK (capacity BETWEEN 1 AND 100),
  cancellation_policy text NOT NULL DEFAULT 'flexible'
    CHECK (cancellation_policy IN ('flexible', 'standard', 'strict')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_professional_service_user ON professional_service (user_id, is_active);

CREATE TABLE professional_availability (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_local_time time NOT NULL,
  end_local_time time NOT NULL,
  timezone text NOT NULL,
  valid_from date,
  valid_to date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_availability_time_order CHECK (end_local_time > start_local_time),
  CONSTRAINT professional_availability_date_order CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);

CREATE TABLE professional_availability_exception (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  reason text CHECK (reason IS NULL OR char_length(reason) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_exception_order CHECK (ends_at > starts_at)
);

CREATE INDEX idx_professional_exception_user ON professional_availability_exception (user_id, starts_at);

CREATE TABLE booking (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  service_id uuid NOT NULL REFERENCES professional_service (id) ON DELETE RESTRICT,
  client_id uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  trainer_id uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  order_id uuid, -- payment_order is created below; FK added at the end of this file.
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'completed', 'no_show')),
  price_amount_minor bigint NOT NULL DEFAULT 0 CHECK (price_amount_minor >= 0),
  currency_code char(3) NOT NULL DEFAULT 'GBP' CHECK (currency_code ~ '^[A-Z]{3}$'),
  cancellation_reason text CHECK (cancellation_reason IS NULL OR char_length(cancellation_reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT booking_time_order CHECK (ends_at > starts_at),
  CONSTRAINT ex_booking_trainer_time
    EXCLUDE USING gist (
      trainer_id WITH =,
      tstzrange(starts_at, ends_at, '[)') WITH &&
    ) WHERE (status IN ('pending', 'confirmed'))
);

CREATE INDEX idx_booking_client ON booking (client_id, starts_at DESC);
CREATE INDEX idx_booking_service ON booking (service_id, starts_at DESC);

CREATE TABLE booking_review (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  booking_id uuid NOT NULL UNIQUE REFERENCES booking (id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text CHECK (body IS NULL OR char_length(body) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE connected_account (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL UNIQUE REFERENCES app_user (id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('stripe')),
  provider_account_id text NOT NULL UNIQUE,
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  default_currency char(3) NOT NULL CHECK (default_currency ~ '^[A-Z]{3}$'),
  kyc_status text NOT NULL DEFAULT 'pending'
    CHECK (kyc_status IN ('pending', 'restricted', 'verified', 'rejected')),
  payouts_enabled boolean NOT NULL DEFAULT false,
  requirements_due jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payment_order (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  buyer_id uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES product (id) ON DELETE RESTRICT,
  event_id uuid REFERENCES event (id) ON DELETE SET NULL,
  booking_id uuid REFERENCES booking (id) ON DELETE SET NULL,
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 8 AND 128),
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency_code char(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  rail text NOT NULL CHECK (rail IN ('store_iap', 'play_billing', 'stripe', 'offline', 'free')),
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'paid', 'failed', 'cancelled', 'refunded', 'partially_refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (buyer_id, idempotency_key),
  CONSTRAINT payment_order_single_context CHECK (
    (event_id IS NOT NULL)::int + (booking_id IS NOT NULL)::int <= 1
  )
);

CREATE INDEX idx_payment_order_buyer ON payment_order (buyer_id, created_at DESC);

ALTER TABLE booking
  ADD CONSTRAINT booking_order_fk
  FOREIGN KEY (order_id) REFERENCES payment_order (id) ON DELETE SET NULL;

ALTER TABLE event
  ADD CONSTRAINT event_product_fk
  FOREIGN KEY (product_id) REFERENCES product (id) ON DELETE SET NULL;

CREATE TABLE payment (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  order_id uuid NOT NULL REFERENCES payment_order (id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('fake', 'stripe', 'apple_iap', 'google_play')),
  provider_reference text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency_code char(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  state text NOT NULL CHECK (state IN ('pending', 'authorised', 'captured', 'failed', 'refunded', 'disputed')),
  captured_at timestamptz,
  failure_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_reference)
);

CREATE INDEX idx_payment_order ON payment (order_id);

CREATE TABLE payment_attempt (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  order_id uuid NOT NULL REFERENCES payment_order (id) ON DELETE CASCADE,
  provider text NOT NULL,
  state text NOT NULL CHECK (state IN ('started', 'succeeded', 'failed', 'abandoned')),
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_payment_attempt_order ON payment_attempt (order_id, created_at DESC);

CREATE TABLE refund (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  payment_id uuid NOT NULL REFERENCES payment (id) ON DELETE RESTRICT,
  provider text NOT NULL,
  provider_reference text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency_code char(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  state text NOT NULL CHECK (state IN ('pending', 'succeeded', 'failed')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_reference)
);

CREATE TABLE subscription (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES product (id) ON DELETE RESTRICT,
  provider text NOT NULL,
  provider_reference text NOT NULL,
  state text NOT NULL CHECK (state IN ('active', 'grace', 'past_due', 'cancelled', 'expired')),
  current_period_end timestamptz,
  grace_until timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_reference)
);

CREATE INDEX idx_subscription_user ON subscription (user_id, state);

CREATE TABLE entitlement (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 80),
  source_type text NOT NULL CHECK (source_type IN ('subscription', 'order', 'grant')),
  source_id uuid NOT NULL,
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, key, source_type, source_id),
  CONSTRAINT entitlement_window CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX idx_entitlement_user ON entitlement (user_id) WHERE revoked_at IS NULL;

CREATE TABLE payout (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  professional_user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  connected_account_id uuid NOT NULL REFERENCES connected_account (id) ON DELETE RESTRICT,
  period_start date NOT NULL,
  period_end date NOT NULL,
  gross_minor bigint NOT NULL CHECK (gross_minor >= 0),
  commission_minor bigint NOT NULL CHECK (commission_minor >= 0),
  net_minor bigint NOT NULL CHECK (net_minor >= 0),
  currency_code char(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  state text NOT NULL CHECK (state IN ('pending', 'in_transit', 'paid', 'failed', 'reversed')),
  provider text NOT NULL,
  provider_payout_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connected_account_id, period_start, period_end),
  CONSTRAINT payout_period_order CHECK (period_end >= period_start),
  CONSTRAINT payout_net_matches CHECK (net_minor = gross_minor - commission_minor)
);

CREATE TABLE payment_dispute (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  payment_id uuid NOT NULL REFERENCES payment (id) ON DELETE RESTRICT,
  provider text NOT NULL,
  provider_dispute_id text NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('open', 'under_review', 'won', 'lost', 'closed')),
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency_code char(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  reason text,
  evidence_due_at timestamptz,
  outcome text,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tax_record (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  order_id uuid NOT NULL REFERENCES payment_order (id) ON DELETE RESTRICT,
  payment_id uuid REFERENCES payment (id) ON DELETE SET NULL,
  jurisdiction text NOT NULL,
  tax_amount_minor bigint NOT NULL CHECK (tax_amount_minor >= 0),
  tax_rate numeric(5, 4) NOT NULL CHECK (tax_rate >= 0 AND tax_rate <= 1),
  provider_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payment_id, jurisdiction)
);

CREATE TABLE payment_webhook_event (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  payload jsonb NOT NULL,
  processed_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE ledger_entry (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  reference_type text NOT NULL CHECK (reference_type IN ('payment', 'refund', 'payout', 'adjustment')),
  reference_id uuid NOT NULL,
  account text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency_code char(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_ledger_reference ON ledger_entry (reference_type, reference_id);
