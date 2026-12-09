-- Product-level entitlement key. Kept separate from the Phase 12/13 migration
-- because that migration was applied before this field was identified.
ALTER TABLE product
  ADD COLUMN entitlement_key text
  CHECK (entitlement_key IS NULL OR char_length(entitlement_key) BETWEEN 1 AND 80);
