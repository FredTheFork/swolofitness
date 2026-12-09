-- Phase 3 schema v1 — venues, communities and events.

-- ---------------------------------------------------------------------------
-- Venues and geolocation — VenuesModule / GeolocationModule (5 tables)
-- ---------------------------------------------------------------------------

CREATE TABLE venue (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  merged_into_id uuid REFERENCES venue (id) ON DELETE RESTRICT,
  slug citext NOT NULL UNIQUE CHECK (slug::text ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  address_line1 text CHECK (address_line1 IS NULL OR char_length(address_line1) <= 200),
  address_line2 text CHECK (address_line2 IS NULL OR char_length(address_line2) <= 200),
  city text CHECK (city IS NULL OR char_length(city) <= 120),
  region text CHECK (region IS NULL OR char_length(region) <= 120),
  postal_code text CHECK (postal_code IS NULL OR char_length(postal_code) <= 24),
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  timezone text NOT NULL DEFAULT 'UTC',
  location geography(Point, 4326) NOT NULL,
  contact_email citext,
  contact_phone text,
  website_url text,
  claim_status text NOT NULL DEFAULT 'unclaimed'
    CHECK (claim_status IN ('unclaimed', 'pending', 'claimed', 'rejected')),
  verification_status text NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'verified', 'rejected')),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES app_user (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT venue_not_self_merge CHECK (merged_into_id IS NULL OR merged_into_id <> id)
);

CREATE INDEX idx_venue_location ON venue USING gist (location);
CREATE INDEX idx_venue_name_trgm ON venue USING gin (name gin_trgm_ops);
CREATE INDEX idx_venue_city ON venue (lower(city));

CREATE TABLE venue_activity (
  venue_id uuid NOT NULL REFERENCES venue (id) ON DELETE CASCADE,
  activity_node_id uuid NOT NULL REFERENCES activity_node (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (venue_id, activity_node_id)
);

CREATE INDEX idx_venue_activity_activity ON venue_activity (activity_node_id);

CREATE TABLE venue_claim (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  venue_id uuid NOT NULL REFERENCES venue (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  evidence_note text CHECK (evidence_note IS NULL OR char_length(evidence_note) <= 2000),
  reviewed_by uuid REFERENCES app_user (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_venue_claim_pending ON venue_claim (venue_id, user_id)
  WHERE status = 'pending';

CREATE TABLE venue_report (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  venue_id uuid NOT NULL REFERENCES venue (id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 60),
  detail text CHECK (detail IS NULL OR char_length(detail) <= 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_venue_report_queue ON venue_report (status, created_at);

CREATE TABLE place_query_cache (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  provider text NOT NULL,
  query_hash text NOT NULL,
  response jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, query_hash),
  CONSTRAINT place_query_cache_expiry CHECK (expires_at > created_at)
);

-- A saved venue is a profile preference; the table lives here because the venue
-- foreign key is created here. ProfilesModule owns the rows (DATABASE_SCHEMA §3.2).
CREATE TABLE user_favourite_venue (
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  venue_id uuid NOT NULL REFERENCES venue (id) ON DELETE CASCADE,
  visibility text NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private', 'connections', 'public')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, venue_id)
);

CREATE INDEX idx_user_favourite_venue_venue ON user_favourite_venue (venue_id);

-- ---------------------------------------------------------------------------
-- Communities — ClubsModule / CrewsModule (10 tables)
-- ---------------------------------------------------------------------------

CREATE TABLE club (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  created_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  slug citext NOT NULL UNIQUE CHECK (slug::text ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  privacy_mode text NOT NULL DEFAULT 'public'
    CHECK (privacy_mode IN ('public', 'request', 'private')),
  approval_required boolean NOT NULL DEFAULT false,
  member_count integer NOT NULL DEFAULT 0 CHECK (member_count >= 0),
  operating_city text,
  operating_country_code char(2) CHECK (operating_country_code IS NULL OR operating_country_code ~ '^[A-Z]{2}$'),
  location geography(Point, 4326),
  avatar_media_id uuid REFERENCES media_asset (id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX idx_club_discovery ON club (privacy_mode, member_count DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_club_location ON club USING gist (location);

CREATE TABLE club_activity (
  club_id uuid NOT NULL REFERENCES club (id) ON DELETE CASCADE,
  activity_node_id uuid NOT NULL REFERENCES activity_node (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, activity_node_id)
);

CREATE TABLE club_rules (
  club_id uuid NOT NULL REFERENCES club (id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  created_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, version)
);

CREATE TABLE club_member (
  club_id uuid NOT NULL REFERENCES club (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'moderator', 'member')),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('invited', 'requested', 'active', 'suspended', 'banned')),
  rules_accepted_version integer,
  joined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, user_id)
);

CREATE INDEX idx_club_member_user ON club_member (user_id, status);

CREATE TABLE club_invitation (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  club_id uuid NOT NULL REFERENCES club (id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'revoked')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT club_invitation_not_self CHECK (inviter_id <> invitee_id)
);

CREATE UNIQUE INDEX uq_club_invitation_pending ON club_invitation (club_id, invitee_id)
  WHERE status = 'pending';

CREATE TABLE club_role_permission (
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'moderator', 'member')),
  permission_key text NOT NULL CHECK (permission_key ~ '^[a-z]+(\.[a-z_]+)+$'),
  allowed boolean NOT NULL DEFAULT false,
  PRIMARY KEY (role, permission_key)
);

CREATE TABLE community_channel (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  club_id uuid REFERENCES club (id) ON DELETE CASCADE,
  crew_id uuid, -- crew is created later in this migration; FK added below.
  conversation_id uuid, -- conversation is owned by messaging (0004); FK added there.
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  kind text NOT NULL DEFAULT 'general' CHECK (kind IN ('general', 'announcement', 'event', 'direct')),
  visibility text NOT NULL DEFAULT 'members'
    CHECK (visibility IN ('members', 'moderators', 'public')),
  is_archived boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_channel_single_parent CHECK (
    (club_id IS NOT NULL)::int + (crew_id IS NOT NULL)::int = 1
  )
);

CREATE INDEX idx_community_channel_club ON community_channel (club_id) WHERE club_id IS NOT NULL;
CREATE INDEX idx_community_channel_crew ON community_channel (crew_id) WHERE crew_id IS NOT NULL;

CREATE TABLE crew (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  club_id uuid REFERENCES club (id) ON DELETE SET NULL,
  created_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  activity_node_id uuid NOT NULL REFERENCES activity_node (id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  description text CHECK (description IS NULL OR char_length(description) <= 1000),
  member_count integer NOT NULL DEFAULT 0 CHECK (member_count >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX idx_crew_activity ON crew (activity_node_id) WHERE deleted_at IS NULL;

ALTER TABLE community_channel
  ADD CONSTRAINT community_channel_crew_fk
  FOREIGN KEY (crew_id) REFERENCES crew (id) ON DELETE CASCADE;

CREATE TABLE crew_member (
  crew_id uuid NOT NULL REFERENCES crew (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('leader', 'member')),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('invited', 'requested', 'active', 'left', 'removed')),
  joined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (crew_id, user_id)
);

CREATE INDEX idx_crew_member_user ON crew_member (user_id, status);

CREATE TABLE community_milestone (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  club_id uuid REFERENCES club (id) ON DELETE CASCADE,
  crew_id uuid REFERENCES crew (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN (
    'founded', 'member_count', 'event_count', 'attendance_total', 'years_active'
  )),
  achieved_at timestamptz NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_milestone_single_parent CHECK (
    (club_id IS NOT NULL)::int + (crew_id IS NOT NULL)::int = 1
  )
);

CREATE INDEX idx_community_milestone_club ON community_milestone (club_id) WHERE club_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Events and attendance — EventsModule / AttendanceModule (9 tables)
-- ---------------------------------------------------------------------------

CREATE TABLE event_series (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  organiser_id uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  club_id uuid REFERENCES club (id) ON DELETE CASCADE,
  crew_id uuid REFERENCES crew (id) ON DELETE CASCADE,
  activity_node_id uuid NOT NULL REFERENCES activity_node (id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  rrule text NOT NULL CHECK (char_length(rrule) BETWEEN 10 AND 1000),
  timezone text NOT NULL,
  local_start_time time NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 15 AND 1440),
  starts_on date NOT NULL,
  ends_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_series_dates CHECK (ends_on IS NULL OR ends_on >= starts_on)
);

CREATE INDEX idx_event_series_organiser ON event_series (organiser_id);

CREATE TABLE event (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  series_id uuid REFERENCES event_series (id) ON DELETE SET NULL,
  organiser_id uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  club_id uuid REFERENCES club (id) ON DELETE CASCADE,
  crew_id uuid REFERENCES crew (id) ON DELETE CASCADE,
  venue_id uuid REFERENCES venue (id) ON DELETE SET NULL,
  activity_node_id uuid NOT NULL REFERENCES activity_node (id) ON DELETE RESTRICT,
  product_id uuid, -- payments owns product; FK added in 0005.
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  description text CHECK (description IS NULL OR char_length(description) <= 5000),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  instance_local_date date NOT NULL,
  timezone text NOT NULL,
  meeting_point geography(Point, 4326),
  capacity integer CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 500),
  waitlist_enabled boolean NOT NULL DEFAULT true,
  join_policy text NOT NULL DEFAULT 'open'
    CHECK (join_policy IN ('open', 'request', 'invite_only', 'members_only')),
  visibility text NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public', 'followers', 'connections', 'club', 'crew', 'private')),
  status text NOT NULL DEFAULT 'published'
    CHECK (status IN ('draft', 'published', 'cancelled', 'completed')),
  is_open_invite boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  CONSTRAINT event_time_order CHECK (ends_at > starts_at),
  CONSTRAINT event_series_instance_unique UNIQUE (series_id, instance_local_date)
);

CREATE INDEX idx_event_discovery ON event (starts_at, status) WHERE status = 'published';
CREATE INDEX idx_event_club ON event (club_id, starts_at) WHERE club_id IS NOT NULL;
CREATE INDEX idx_event_crew ON event (crew_id, starts_at) WHERE crew_id IS NOT NULL;
CREATE INDEX idx_event_venue ON event (venue_id, starts_at) WHERE venue_id IS NOT NULL;
CREATE INDEX idx_event_location ON event USING gist (meeting_point);

CREATE TABLE event_rsvp (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  state text NOT NULL
    CHECK (state IN ('going', 'interested', 'maybe', 'not_going', 'requested')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);

CREATE INDEX idx_event_rsvp_state ON event_rsvp (event_id, state);

CREATE TABLE event_waitlist_entry (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position > 0),
  state text NOT NULL DEFAULT 'waiting'
    CHECK (state IN ('waiting', 'offered', 'promoted', 'expired', 'withdrawn')),
  offer_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id),
  UNIQUE (event_id, position)
);

CREATE TABLE event_participant_visibility (
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  visible_to_others boolean NOT NULL DEFAULT true,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE event_change_log (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  changed_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  before_state jsonb,
  after_state jsonb NOT NULL,
  reason text CHECK (reason IS NULL OR char_length(reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_event_change_log_event ON event_change_log (event_id, created_at DESC);

CREATE TABLE event_album (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE event_album_item (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  album_id uuid NOT NULL REFERENCES event_album (id) ON DELETE CASCADE,
  media_id uuid NOT NULL REFERENCES media_asset (id) ON DELETE CASCADE,
  added_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (album_id, media_id)
);

CREATE TABLE event_attendance (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  recorded_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  state text NOT NULL CHECK (state IN ('confirmed', 'checked_in', 'no_show', 'cancelled')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);

CREATE INDEX idx_event_attendance_user ON event_attendance (user_id, state);
