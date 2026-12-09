-- Phase 12 completion — professional business identity and operating areas.
-- Contact fields are private to the owner and staff; business name and
-- operating areas are safe to publish alongside the verified profile.

ALTER TABLE professional_profile
  ADD COLUMN business_name text
    CHECK (business_name IS NULL OR char_length(business_name) BETWEEN 1 AND 160),
  ADD COLUMN business_email text
    CHECK (business_email IS NULL OR business_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  ADD COLUMN business_phone text
    CHECK (business_phone IS NULL OR business_phone ~ '^\+?[0-9 ()-]{6,32}$'),
  ADD COLUMN operating_areas text[] NOT NULL DEFAULT '{}';

ALTER TABLE professional_profile
  ADD CONSTRAINT professional_operating_areas_limit
  CHECK (cardinality(operating_areas) <= 20);
