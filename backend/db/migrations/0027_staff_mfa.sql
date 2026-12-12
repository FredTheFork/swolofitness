-- Phase 15 follow-up: real staff multi-factor authentication.
--
-- The secret is stored encrypted (AES-256-GCM, key derived from the staff
-- signing key) and never returned after enrolment. Recovery codes are stored
-- as one-way hashes and are single use. `mfa_last_counter` makes a TOTP code
-- single use as well: an accepted counter can never be accepted again.

ALTER TABLE staff_user
  ADD COLUMN IF NOT EXISTS mfa_pending_secret_encrypted text,
  ADD COLUMN IF NOT EXISTS mfa_last_counter bigint,
  ADD COLUMN IF NOT EXISTS mfa_enrolled_at timestamptz;

CREATE TABLE IF NOT EXISTS staff_recovery_code (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  staff_user_id uuid NOT NULL REFERENCES staff_user (id) ON DELETE CASCADE,
  code_hash text NOT NULL UNIQUE,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_recovery_code_user
  ON staff_recovery_code (staff_user_id)
  WHERE used_at IS NULL;

COMMENT ON COLUMN staff_user.mfa_secret_encrypted IS
  'AES-256-GCM encrypted TOTP secret; key derived from STAFF_JWT_SIGNING_KEY.';
COMMENT ON COLUMN staff_user.mfa_last_counter IS
  'Highest accepted TOTP time step. A lower or equal step is replayed and rejected.';
