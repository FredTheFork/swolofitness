-- Phase 5/6 schema — venue management, discovery and matching.

-- ---------------------------------------------------------------------------
-- Venues — categories, claims, managers, duplicates and community association
-- ---------------------------------------------------------------------------

-- The Phase 3 constraint used a smaller category set. Existing rows are mapped
-- to the Phase 5 taxonomy before the new constraint is applied so this migration
-- is safe on a database that already holds venues.
ALTER TABLE venue DROP CONSTRAINT IF EXISTS venue_venue_type_check;
UPDATE venue SET venue_type = 'fitness_studio' WHERE venue_type = 'studio';
UPDATE venue SET venue_type = 'outdoor_fitness' WHERE venue_type = 'outdoor_space';
UPDATE venue SET venue_type = 'sports_centre' WHERE venue_type IN ('court', 'community_hall');
UPDATE venue SET venue_type = 'climbing' WHERE venue_type = 'climbing_gym';
ALTER TABLE venue ADD CONSTRAINT venue_venue_type_check CHECK (venue_type IN (
  'gym', 'independent_gym', 'fitness_studio', 'pilates_studio', 'yoga_studio',
  'martial_arts', 'swimming_pool', 'running_track', 'sports_centre', 'climbing',
  'cycling', 'outdoor_fitness', 'public_sports', 'other'
));

CREATE TABLE venue_announcement (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  venue_id uuid NOT NULL REFERENCES venue (id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT venue_announcement_expiry CHECK (expires_at IS NULL OR expires_at > created_at)
);

CREATE INDEX idx_venue_announcement_venue
  ON venue_announcement (venue_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Social graph additions — follow approval and request messages
-- ---------------------------------------------------------------------------

CREATE TABLE follow_request (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  requester_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn')),
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT follow_request_not_self CHECK (requester_id <> target_id)
);

CREATE UNIQUE INDEX uq_follow_request_pending
  ON follow_request (requester_id, target_id) WHERE status = 'pending';

CREATE INDEX idx_follow_request_target ON follow_request (target_id, status);

ALTER TABLE connection_request
  ADD COLUMN message text CHECK (message IS NULL OR char_length(message) <= 300);

-- ---------------------------------------------------------------------------
-- Routine and recommendation extensions
-- ---------------------------------------------------------------------------

ALTER TABLE routine_signal DROP CONSTRAINT IF EXISTS routine_signal_kind_check;
ALTER TABLE routine_signal ADD CONSTRAINT routine_signal_kind_check
  CHECK (kind IN (
    'typical_weekday', 'typical_time', 'typical_venue',
    'typical_activity', 'frequency'
  ));

ALTER TABLE recommendation
  ADD COLUMN context text NOT NULL DEFAULT 'people'
    CHECK (context IN ('people', 'partner'));

ALTER TABLE recommendation
  DROP CONSTRAINT IF EXISTS recommendation_viewer_id_candidate_id_bucket_key;

CREATE UNIQUE INDEX uq_recommendation_context
  ON recommendation (viewer_id, candidate_id, bucket, context);

ALTER TABLE venue_claim
  ADD COLUMN relationship text
    CHECK (relationship IS NULL OR char_length(relationship) BETWEEN 1 AND 200),
  ADD COLUMN decision_note text
    CHECK (decision_note IS NULL OR char_length(decision_note) <= 1000);

CREATE INDEX idx_venue_claim_queue ON venue_claim (status, created_at);

-- An approved claim grants management of the venue. Ownership is a real row,
-- not a flag on a claim, so a later claim can be approved without ambiguity.
CREATE TABLE venue_manager (
  venue_id uuid NOT NULL REFERENCES venue (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'manager')),
  granted_by uuid REFERENCES staff_user (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (venue_id, user_id)
);

CREATE INDEX idx_venue_manager_user ON venue_manager (user_id);

-- Every merge is recorded so a redirect can be explained and audited. The
-- source venue is retained, inactive, with merged_into_id pointing at the
-- surviving record.
CREATE TABLE venue_merge (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  source_venue_id uuid NOT NULL REFERENCES venue (id) ON DELETE RESTRICT,
  target_venue_id uuid NOT NULL REFERENCES venue (id) ON DELETE RESTRICT,
  merged_by uuid REFERENCES staff_user (id) ON DELETE SET NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT venue_merge_distinct CHECK (source_venue_id <> target_venue_id)
);

CREATE INDEX idx_venue_merge_source ON venue_merge (source_venue_id);

-- A club may train at several venues. The first association is primary.
CREATE TABLE club_venue (
  club_id uuid NOT NULL REFERENCES club (id) ON DELETE CASCADE,
  venue_id uuid NOT NULL REFERENCES venue (id) ON DELETE CASCADE,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, venue_id)
);

CREATE INDEX idx_club_venue_venue ON club_venue (venue_id);

-- ---------------------------------------------------------------------------
-- Coarse home area — matching proximity without precise location exposure
-- ---------------------------------------------------------------------------

-- Only a deliberately coarsened point is stored. The client may derive it from
-- a foreground fix (rounded before upload) or the member may choose a town.
-- No consumer ever receives the coordinate; the API returns a distance band.
CREATE TABLE profile_location (
  user_id uuid PRIMARY KEY REFERENCES app_user (id) ON DELETE CASCADE,
  -- Null is allowed when a member chooses a town and no licensed geocoder is
  -- configured. Venue search by text still works; proximity matching simply
  -- stays unavailable rather than inventing a coordinate.
  location geography(Point, 4326),
  accuracy_metres integer NOT NULL DEFAULT 2000
    CHECK (accuracy_metres BETWEEN 1000 AND 50000),
  source text NOT NULL CHECK (source IN ('manual', 'coarse_device')),
  city text CHECK (city IS NULL OR char_length(city) <= 120),
  region text CHECK (region IS NULL OR char_length(region) <= 120),
  country_code char(2) CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profile_location_has_area CHECK (location IS NOT NULL OR city IS NOT NULL)
);

CREATE INDEX idx_profile_location_gist ON profile_location USING gist (location);

-- ---------------------------------------------------------------------------
-- Routine privacy
-- ---------------------------------------------------------------------------

ALTER TABLE profile_privacy
  ADD COLUMN routine_matching_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN routine_visibility text NOT NULL DEFAULT 'nobody'
    CHECK (routine_visibility IN ('nobody', 'connections'));

-- ---------------------------------------------------------------------------
-- Partner invitations — a real, responsive invitation between two members
-- ---------------------------------------------------------------------------

CREATE TABLE partner_invitation (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  sender_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  activity_node_id uuid NOT NULL REFERENCES activity_node (id) ON DELETE RESTRICT,
  venue_id uuid REFERENCES venue (id) ON DELETE SET NULL,
  starts_at timestamptz NOT NULL,
  level text NOT NULL DEFAULT 'any'
    CHECK (level IN ('beginner', 'intermediate', 'advanced', 'any')),
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn', 'expired')),
  responded_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_invitation_distinct CHECK (sender_id <> recipient_id),
  CONSTRAINT partner_invitation_expiry CHECK (expires_at > created_at)
);

CREATE UNIQUE INDEX uq_partner_invitation_pending
  ON partner_invitation (sender_id, recipient_id, activity_node_id, starts_at)
  WHERE status = 'pending';

CREATE INDEX idx_partner_invitation_recipient
  ON partner_invitation (recipient_id, status, created_at DESC);

CREATE INDEX idx_partner_invitation_sender
  ON partner_invitation (sender_id, status, created_at DESC);

-- ---------------------------------------------------------------------------
-- Matching weights — versioned, never edited in place
-- ---------------------------------------------------------------------------

INSERT INTO match_weight_set (version, weights, is_active)
SELECT
  1,
  '{
    "activity_overlap": 0.26,
    "schedule_overlap": 0.20,
    "shared_venues": 0.14,
    "proximity": 0.10,
    "experience": 0.07,
    "intensity": 0.05,
    "social": 0.05,
    "mutual_connections": 0.06,
    "club_overlap": 0.05,
    "routine": 0.02
  }'::jsonb,
  true
WHERE NOT EXISTS (SELECT 1 FROM match_weight_set);
