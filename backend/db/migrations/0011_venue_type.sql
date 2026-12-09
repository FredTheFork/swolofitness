-- Venue categories are a small, stable set referenced by the UI and the Venue
-- contract, so they are a constrained column rather than another lookup table.
ALTER TABLE venue
  ADD COLUMN venue_type text NOT NULL DEFAULT 'gym'
  CHECK (venue_type IN (
    'gym', 'studio', 'outdoor_space', 'sports_centre', 'swimming_pool',
    'running_track', 'court', 'climbing_gym', 'community_hall', 'other'
  ));

CREATE INDEX idx_venue_type ON venue (venue_type) WHERE is_active AND deleted_at IS NULL;
