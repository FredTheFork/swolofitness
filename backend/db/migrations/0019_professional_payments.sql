-- Phase 12/13 — professional marketplace and commercial infrastructure.

-- ---------------------------------------------------------------------------
-- Professional verification and profile detail
-- ---------------------------------------------------------------------------

ALTER TABLE professional_profile
  ADD COLUMN headline text CHECK (headline IS NULL OR char_length(headline) <= 160),
  ADD COLUMN insurance_media_id uuid REFERENCES media_asset (id) ON DELETE SET NULL,
  ADD COLUMN insurance_expires_on date,
  ADD COLUMN professional_terms_accepted_at timestamptz,
  ADD COLUMN verified_until timestamptz,
  ADD COLUMN status_reason text CHECK (status_reason IS NULL OR char_length(status_reason) <= 1000),
  ADD COLUMN suspended_at timestamptz,
  ADD COLUMN revoked_at timestamptz;

CREATE INDEX idx_professional_profile_verified_until
  ON professional_profile (verified_until)
  WHERE status = 'verified';

ALTER TABLE professional_service
  ADD COLUMN beginner_friendly boolean NOT NULL DEFAULT false,
  ADD COLUMN experience_level text NOT NULL DEFAULT 'all_levels'
    CHECK (experience_level IN ('beginner', 'intermediate', 'advanced', 'all_levels')),
  ADD COLUMN training_environment text
    CHECK (training_environment IS NULL OR char_length(training_environment) <= 120),
  ADD COLUMN photo_media_id uuid REFERENCES media_asset (id) ON DELETE SET NULL;

ALTER TABLE professional_service DROP CONSTRAINT IF EXISTS professional_service_kind_check;
ALTER TABLE professional_service
  ADD CONSTRAINT professional_service_kind_check
  CHECK (kind IN ('one_to_one', 'small_group', 'large_group', 'class', 'workshop', 'online'));

CREATE INDEX idx_professional_service_discovery
  ON professional_service (activity_node_id, beginner_friendly, is_active);

-- A group class is scheduled independently of the individual bookings it
-- receives. One-to-one services keep booking rows as the time slot.
CREATE TABLE professional_session (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  service_id uuid NOT NULL REFERENCES professional_service (id) ON DELETE CASCADE,
  trainer_id uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  venue_id uuid REFERENCES venue (id) ON DELETE SET NULL,
  series_id uuid,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 100),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'cancelled', 'completed')),
  cancellation_reason text CHECK (cancellation_reason IS NULL OR char_length(cancellation_reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT professional_session_time_order CHECK (ends_at > starts_at),
  CONSTRAINT ex_professional_session_trainer_time
    EXCLUDE USING gist (
      trainer_id WITH =,
      tstzrange(starts_at, ends_at, '[)') WITH &&
    ) WHERE (status = 'scheduled')
);

CREATE INDEX idx_professional_session_service
  ON professional_session (service_id, starts_at)
  WHERE status = 'scheduled';
CREATE INDEX idx_professional_session_trainer
  ON professional_session (trainer_id, starts_at)
  WHERE status = 'scheduled';

ALTER TABLE booking
  ADD COLUMN service_kind text NOT NULL DEFAULT 'one_to_one',
  ADD COLUMN session_id uuid REFERENCES professional_session (id) ON DELETE SET NULL,
  ADD COLUMN client_note text CHECK (client_note IS NULL OR char_length(client_note) <= 1000),
  ADD COLUMN waitlist_position integer CHECK (waitlist_position IS NULL OR waitlist_position > 0),
  ADD COLUMN cancelled_by text CHECK (cancelled_by IS NULL OR cancelled_by IN ('client', 'trainer', 'system')),
  ADD COLUMN attended_at timestamptz;

UPDATE booking b
   SET service_kind = s.kind
  FROM professional_service s
 WHERE s.id = b.service_id;

ALTER TABLE booking DROP CONSTRAINT IF EXISTS booking_status_check;
ALTER TABLE booking
  ADD CONSTRAINT booking_status_check
  CHECK (status IN (
    'pending_payment', 'pending', 'confirmed', 'waitlisted', 'declined',
    'cancelled', 'completed', 'no_show'
  ));

-- The old constraint treated every booking as exclusive trainer time. Group
-- bookings share one session, so only one-to-one requests carry the direct
-- exclusion. Session-level trainer time is protected on professional_session.
ALTER TABLE booking DROP CONSTRAINT IF EXISTS ex_booking_trainer_time;
ALTER TABLE booking
  ADD CONSTRAINT ex_booking_trainer_time
  EXCLUDE USING gist (
    trainer_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (
    status IN ('pending_payment', 'pending', 'confirmed')
    AND service_kind = 'one_to_one'
  );

CREATE UNIQUE INDEX uq_booking_session_client
  ON booking (session_id, client_id)
  WHERE session_id IS NOT NULL AND status <> 'cancelled';
CREATE INDEX idx_booking_session ON booking (session_id, status);
CREATE INDEX idx_booking_trainer ON booking (trainer_id, starts_at DESC);

-- ---------------------------------------------------------------------------
-- Payment/provider extensions
-- ---------------------------------------------------------------------------

ALTER TABLE connected_account DROP CONSTRAINT IF EXISTS connected_account_provider_check;
ALTER TABLE connected_account
  ADD CONSTRAINT connected_account_provider_check CHECK (provider IN ('stripe', 'fake'));

ALTER TABLE payment_order
  ADD COLUMN platform text CHECK (platform IS NULL OR platform IN ('ios', 'android')),
  ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX idx_payment_order_state ON payment_order (state, created_at);

ALTER TABLE purchase_classification DROP CONSTRAINT IF EXISTS purchase_classification_rail_check;
ALTER TABLE purchase_classification
  ADD CONSTRAINT purchase_classification_rail_check
  CHECK (rail IN ('external', 'store_iap', 'play_billing', 'stripe', 'offline', 'free'));

-- Every product type has an explicit default classification. Region-specific
-- rows may override GLOBAL; the application resolves the most specific row.
INSERT INTO purchase_classification (product_kind, region, rail, rationale)
VALUES
  ('event_ticket', 'GLOBAL', 'external', 'Physical event admission is sold outside app-store billing unless a region-specific rule says otherwise.'),
  ('service', 'GLOBAL', 'external', 'In-person trainer services are consumed outside the app and use the processor rail.'),
  ('subscription', 'GLOBAL', 'store_iap', 'Digital subscription access must use store billing on mobile.'),
  ('boost', 'GLOBAL', 'store_iap', 'Digital visibility products use store billing on mobile.'),
  ('store_item', 'GLOBAL', 'store_iap', 'Digital goods use store billing on mobile.')
ON CONFLICT DO NOTHING;
