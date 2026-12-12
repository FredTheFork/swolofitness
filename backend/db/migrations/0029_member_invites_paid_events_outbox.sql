-- Phase 6/8/13 completion: member invites, paid-event order linkage and a
-- dispatchable outbox. Additive only; safe on an existing production database.

-- ---------------------------------------------------------------------------
-- Member invites (profile share / friend invite)
-- ---------------------------------------------------------------------------

CREATE TABLE member_invite (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{8,24}$'),
  inviter_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  max_uses integer NOT NULL DEFAULT 1 CHECK (max_uses BETWEEN 1 AND 100),
  uses integer NOT NULL DEFAULT 0 CHECK (uses >= 0),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT member_invite_uses_within_limit CHECK (uses <= max_uses),
  CONSTRAINT member_invite_expiry CHECK (expires_at > created_at)
);

CREATE INDEX idx_member_invite_inviter ON member_invite (inviter_id, created_at DESC);

CREATE TABLE member_invite_acceptance (
  invite_id uuid NOT NULL REFERENCES member_invite (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (invite_id, user_id)
);

-- A member can be attributed to exactly one invite. This makes acceptance
-- idempotent and prevents an invite from being counted twice for one person.
CREATE UNIQUE INDEX uq_member_invite_acceptance_user ON member_invite_acceptance (user_id);

-- ---------------------------------------------------------------------------
-- Outbox dispatch
-- ---------------------------------------------------------------------------

ALTER TABLE outbox_event
  ADD COLUMN available_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN dead_lettered_at timestamptz;

CREATE INDEX idx_outbox_due
  ON outbox_event (available_at)
  WHERE published_at IS NULL AND dead_lettered_at IS NULL;

-- A buyer has at most one live order per event. Historical failed or refunded
-- orders may accumulate; only the live states are constrained.
CREATE UNIQUE INDEX uq_payment_order_event_live
  ON payment_order (event_id, buyer_id)
  WHERE event_id IS NOT NULL AND state IN ('pending', 'paid');
