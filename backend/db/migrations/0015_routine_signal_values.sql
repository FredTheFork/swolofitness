-- Routine signals are per value, not per kind. A member can have several
-- typical weekdays, venues, time buckets and activity categories. The original
-- (user_id, kind) unique constraint made the second value of any kind fail.
ALTER TABLE routine_signal
  DROP CONSTRAINT IF EXISTS routine_signal_user_id_kind_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_routine_signal_user_kind_value
  ON routine_signal (user_id, kind, value);

-- A removed signal is retained disabled so re-derivation from the same
-- authorised check-ins cannot silently recreate it. Reset deletes every row.
COMMENT ON COLUMN routine_signal.enabled IS
  'False after a member removes this derived signal; preserved so derivation cannot recreate it.';
