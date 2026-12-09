-- Phase 7/8 schema alignment: clubs, crews, community channels and events.
-- The original tables were placeholders; this migration reconciles their
-- constraints with the public API contract and adds the missing feature state.

-- ---------------------------------------------------------------------------
-- Clubs
-- ---------------------------------------------------------------------------

ALTER TABLE club DROP CONSTRAINT IF EXISTS club_privacy_mode_check;
UPDATE club
   SET privacy_mode = CASE privacy_mode
     WHEN 'request' THEN 'approval_required'
     WHEN 'private' THEN 'invite_only'
     ELSE 'public'
   END;
ALTER TABLE club
  ADD CONSTRAINT club_privacy_mode_check
  CHECK (privacy_mode IN ('public', 'private', 'invite_only', 'approval_required'));

ALTER TABLE club
  ADD COLUMN welcome_message text CHECK (welcome_message IS NULL OR char_length(welcome_message) <= 1000),
  ADD COLUMN beginner_friendly boolean NOT NULL DEFAULT false,
  ADD COLUMN all_abilities_welcome boolean NOT NULL DEFAULT false,
  ADD COLUMN operating_area text CHECK (operating_area IS NULL OR char_length(operating_area) <= 200),
  ADD COLUMN contact_email citext,
  ADD COLUMN website_url text CHECK (website_url IS NULL OR char_length(website_url) <= 500);

CREATE INDEX idx_club_name_trgm ON club USING gin (name gin_trgm_ops) WHERE deleted_at IS NULL;

CREATE TABLE club_trainer (
  club_id uuid NOT NULL REFERENCES club (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  added_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, user_id)
);

CREATE INDEX idx_club_trainer_user ON club_trainer (user_id);

ALTER TABLE club_member DROP CONSTRAINT IF EXISTS club_member_role_check;
UPDATE club_member SET role = 'administrator' WHERE role = 'admin';
ALTER TABLE club_member
  ADD CONSTRAINT club_member_role_check
  CHECK (role IN ('owner', 'administrator', 'organiser', 'head_coach', 'moderator', 'ambassador', 'member'));

ALTER TABLE club_member DROP CONSTRAINT IF EXISTS club_member_status_check;
ALTER TABLE club_member
  ADD CONSTRAINT club_member_status_check
  CHECK (status IN ('invited', 'requested', 'active', 'suspended', 'banned', 'rejected'));

ALTER TABLE club_member
  ADD COLUMN newcomer_buddy_id uuid REFERENCES app_user (id) ON DELETE SET NULL,
  ADD COLUMN welcomed_at timestamptz,
  ADD COLUMN is_newcomer boolean NOT NULL DEFAULT false;

-- Per-club permissions, so a community can configure its own role matrix. The
-- legacy global table remains as a default template for seeded roles.
CREATE TABLE club_permission (
  club_id uuid NOT NULL REFERENCES club (id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN (
    'owner', 'administrator', 'organiser', 'head_coach', 'moderator', 'ambassador', 'member'
  )),
  permission_key text NOT NULL CHECK (permission_key ~ '^[a-z]+(\.[a-z_]+)+$'),
  allowed boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES app_user (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, role, permission_key)
);

INSERT INTO club_permission (club_id, role, permission_key, allowed)
SELECT c.id, defaults.role, defaults.permission_key, defaults.allowed
FROM club c
CROSS JOIN (VALUES
  ('owner', 'club.manage', true),
  ('owner', 'club.members.manage', true),
  ('owner', 'club.roles.manage', true),
  ('owner', 'club.channels.manage', true),
  ('owner', 'club.content.publish', true),
  ('owner', 'club.content.moderate', true),
  ('owner', 'club.events.manage', true),
  ('owner', 'club.milestones.manage', true),
  ('administrator', 'club.manage', true),
  ('administrator', 'club.members.manage', true),
  ('administrator', 'club.roles.manage', true),
  ('administrator', 'club.channels.manage', true),
  ('administrator', 'club.content.publish', true),
  ('administrator', 'club.content.moderate', true),
  ('administrator', 'club.events.manage', true),
  ('administrator', 'club.milestones.manage', true),
  ('organiser', 'club.channels.manage', false),
  ('organiser', 'club.content.publish', true),
  ('organiser', 'club.events.manage', true),
  ('organiser', 'club.members.manage', false),
  ('head_coach', 'club.content.publish', true),
  ('head_coach', 'club.events.manage', true),
  ('head_coach', 'club.members.manage', false),
  ('moderator', 'club.content.moderate', true),
  ('moderator', 'club.channels.manage', true),
  ('moderator', 'club.content.publish', true),
  ('ambassador', 'club.content.publish', true),
  ('ambassador', 'club.members.welcome', true),
  ('member', 'club.content.publish', true),
  ('member', 'club.channels.create', true)
) AS defaults(role, permission_key, allowed)
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- Channels
-- ---------------------------------------------------------------------------

ALTER TABLE community_channel DROP CONSTRAINT IF EXISTS community_channel_kind_check;
UPDATE community_channel SET kind = 'announcements' WHERE kind = 'announcement';
UPDATE community_channel SET kind = 'member_created' WHERE kind = 'direct';
ALTER TABLE community_channel
  ADD CONSTRAINT community_channel_kind_check
  CHECK (kind IN ('general', 'announcements', 'activity', 'organisers', 'event', 'introductions', 'member_created'));

ALTER TABLE community_channel DROP CONSTRAINT IF EXISTS community_channel_visibility_check;
UPDATE community_channel SET visibility = 'role_restricted' WHERE visibility IN ('moderators', 'public');
ALTER TABLE community_channel
  ADD CONSTRAINT community_channel_visibility_check
  CHECK (visibility IN ('members', 'role_restricted'));

ALTER TABLE community_channel
  ADD COLUMN allowed_roles text[] NOT NULL DEFAULT '{}',
  ADD COLUMN description text CHECK (description IS NULL OR char_length(description) <= 500),
  ADD COLUMN is_default boolean NOT NULL DEFAULT false,
  ADD COLUMN activity_node_id uuid REFERENCES activity_node (id) ON DELETE SET NULL,
  ADD COLUMN event_id uuid REFERENCES event (id) ON DELETE CASCADE;

CREATE UNIQUE INDEX uq_community_channel_name
  ON community_channel (club_id, lower(name))
  WHERE club_id IS NOT NULL AND is_archived = false;
CREATE INDEX idx_community_channel_event ON community_channel (event_id) WHERE event_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Crews
-- ---------------------------------------------------------------------------

ALTER TABLE crew
  ADD COLUMN join_policy text NOT NULL DEFAULT 'request'
    CHECK (join_policy IN ('request', 'invite_only')),
  ADD COLUMN welcome_message text CHECK (welcome_message IS NULL OR char_length(welcome_message) <= 1000),
  ADD COLUMN beginner_friendly boolean NOT NULL DEFAULT false,
  ADD COLUMN all_abilities_welcome boolean NOT NULL DEFAULT false;

CREATE TABLE crew_availability (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  crew_id uuid NOT NULL REFERENCES crew (id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_local_time time NOT NULL,
  end_local_time time NOT NULL,
  timezone text NOT NULL,
  note text CHECK (note IS NULL OR char_length(note) <= 200),
  created_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crew_availability_time_order CHECK (end_local_time > start_local_time)
);

CREATE INDEX idx_crew_availability_crew ON crew_availability (crew_id, weekday, start_local_time);

CREATE TABLE crew_invitation (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  crew_id uuid NOT NULL REFERENCES crew (id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT crew_invitation_not_self CHECK (inviter_id <> invitee_id)
);

CREATE UNIQUE INDEX uq_crew_invitation_pending
  ON crew_invitation (crew_id, invitee_id) WHERE status = 'pending';

-- ---------------------------------------------------------------------------
-- Milestones
-- ---------------------------------------------------------------------------

ALTER TABLE community_milestone DROP CONSTRAINT IF EXISTS community_milestone_kind_check;
ALTER TABLE community_milestone
  ADD CONSTRAINT community_milestone_kind_check
  CHECK (kind IN (
    'founded', 'member_count', 'event_count', 'attendance_total', 'years_active',
    'first_event', 'first_group_race', 'first_inter_club_event', 'new_member'
  ));

ALTER TABLE community_milestone
  ADD COLUMN title text,
  ADD COLUMN description text;

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------

ALTER TABLE event DROP CONSTRAINT IF EXISTS event_visibility_check;
UPDATE event SET visibility = 'invite_only' WHERE visibility = 'private';
ALTER TABLE event
  ADD CONSTRAINT event_visibility_check
  CHECK (visibility IN ('public', 'followers', 'connections', 'club', 'crew', 'invite_only'));

ALTER TABLE event
  ADD COLUMN experience_level text CHECK (experience_level IS NULL OR experience_level IN ('beginner', 'intermediate', 'advanced', 'all_levels')),
  ADD COLUMN intensity text CHECK (intensity IS NULL OR intensity IN ('low', 'moderate', 'high')),
  ADD COLUMN equipment text CHECK (equipment IS NULL OR char_length(equipment) <= 500),
  ADD COLUMN accessibility_notes text CHECK (accessibility_notes IS NULL OR char_length(accessibility_notes) <= 1000),
  ADD COLUMN price_amount_minor integer CHECK (price_amount_minor IS NULL OR price_amount_minor >= 0),
  ADD COLUMN price_currency_code char(3) CHECK (price_currency_code IS NULL OR price_currency_code ~ '^[A-Z]{3}$'),
  ADD COLUMN cancellation_policy text CHECK (cancellation_policy IS NULL OR char_length(cancellation_policy) <= 2000),
  ADD COLUMN recap text CHECK (recap IS NULL OR char_length(recap) <= 5000),
  ADD COLUMN allow_maybe boolean NOT NULL DEFAULT true,
  ADD COLUMN attendance_confirmation_required boolean NOT NULL DEFAULT true,
  ADD COLUMN welcome_message text CHECK (welcome_message IS NULL OR char_length(welcome_message) <= 1000),
  ADD COLUMN beginner_friendly boolean NOT NULL DEFAULT false,
  ADD COLUMN all_abilities_welcome boolean NOT NULL DEFAULT false,
  ADD COLUMN emergency_contact_note text CHECK (emergency_contact_note IS NULL OR char_length(emergency_contact_note) <= 1000),
  ADD COLUMN accessibility_verified boolean NOT NULL DEFAULT false;

ALTER TABLE event_series DROP CONSTRAINT IF EXISTS event_series_single_parent;
ALTER TABLE event_series
  ADD COLUMN venue_id uuid REFERENCES venue (id) ON DELETE SET NULL,
  ADD COLUMN description text CHECK (description IS NULL OR char_length(description) <= 5000),
  ADD COLUMN capacity integer CHECK (capacity IS NULL OR capacity BETWEEN 1 AND 500),
  ADD COLUMN waitlist_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN join_policy text NOT NULL DEFAULT 'open'
    CHECK (join_policy IN ('open', 'request', 'invite_only', 'members_only')),
  ADD COLUMN visibility text NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public', 'followers', 'connections', 'club', 'crew', 'invite_only')),
  ADD COLUMN is_open_invite boolean NOT NULL DEFAULT false,
  ADD COLUMN experience_level text CHECK (experience_level IS NULL OR experience_level IN ('beginner', 'intermediate', 'advanced', 'all_levels')),
  ADD COLUMN intensity text CHECK (intensity IS NULL OR intensity IN ('low', 'moderate', 'high')),
  ADD COLUMN equipment text CHECK (equipment IS NULL OR char_length(equipment) <= 500),
  ADD COLUMN accessibility_notes text CHECK (accessibility_notes IS NULL OR char_length(accessibility_notes) <= 1000),
  ADD COLUMN price_amount_minor integer CHECK (price_amount_minor IS NULL OR price_amount_minor >= 0),
  ADD COLUMN price_currency_code char(3) CHECK (price_currency_code IS NULL OR price_currency_code ~ '^[A-Z]{3}$'),
  ADD COLUMN cancellation_policy text CHECK (cancellation_policy IS NULL OR char_length(cancellation_policy) <= 2000),
  ADD COLUMN allow_maybe boolean NOT NULL DEFAULT true,
  ADD COLUMN beginner_friendly boolean NOT NULL DEFAULT false,
  ADD COLUMN all_abilities_welcome boolean NOT NULL DEFAULT false;

CREATE INDEX idx_event_series_club ON event_series (club_id) WHERE club_id IS NOT NULL;
CREATE INDEX idx_event_series_crew ON event_series (crew_id) WHERE crew_id IS NOT NULL;

ALTER TABLE event_album
  ADD COLUMN description text CHECK (description IS NULL OR char_length(description) <= 1000);

CREATE TABLE event_feedback (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text CHECK (body IS NULL OR char_length(body) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, user_id)
);

CREATE INDEX idx_event_feedback_event ON event_feedback (event_id, created_at DESC);

CREATE TABLE event_invitation (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, invitee_id)
);

CREATE INDEX idx_event_invitation_invitee ON event_invitation (invitee_id, status);

CREATE TABLE event_report (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('safety', 'harassment', 'misleading', 'venue', 'other')),
  detail text CHECK (detail IS NULL OR char_length(detail) <= 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_event_report_event ON event_report (event_id, created_at DESC);

-- Attendance and RSVP are deliberately separate. This table records a
-- participant's own confirmation, while event_attendance remains the
-- organiser's authoritative record.
CREATE TABLE event_attendance_confirmation (
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);

-- Track which future series instances were deliberately detached/edited so a
-- series-wide edit never overwrites an individual exception.
ALTER TABLE event
  ADD COLUMN series_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN cancelled_reason text CHECK (cancelled_reason IS NULL OR char_length(cancelled_reason) <= 500);

-- Participant-visible organiser contact and safety details.
ALTER TABLE event
  ADD COLUMN organiser_contact_note text CHECK (organiser_contact_note IS NULL OR char_length(organiser_contact_note) <= 500);

-- Prevent duplicate positions being assigned concurrently. Positions are
-- compacted in the service inside a transaction; this index stops conflicting
-- positions even if a future path forgets to lock.
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_waitlist_position
  ON event_waitlist_entry (event_id, position) WHERE state IN ('waiting', 'offered');

CREATE INDEX idx_event_rsvp_user ON event_rsvp (user_id, state);
CREATE INDEX idx_event_waitlist_state ON event_waitlist_entry (event_id, state, position);
