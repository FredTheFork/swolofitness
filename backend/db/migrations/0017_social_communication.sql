-- Phase 9-11 — messaging administration, social content controls, check-in lifecycle
-- and Moment capture metadata. All changes are forward-only and safe on an existing
-- database.

-- ---------------------------------------------------------------------------
-- Messaging
-- ---------------------------------------------------------------------------

ALTER TABLE conversation DROP CONSTRAINT conversation_kind_check;
ALTER TABLE conversation
  ADD CONSTRAINT conversation_kind_check CHECK (kind IN (
    'direct', 'group', 'crew', 'club_channel', 'event', 'professional',
    'trainer', 'organiser'
  )),
  ADD COLUMN description text CHECK (description IS NULL OR char_length(description) <= 500),
  ADD COLUMN avatar_media_id uuid REFERENCES media_asset (id) ON DELETE SET NULL,
  ADD COLUMN is_organiser_only boolean NOT NULL DEFAULT false,
  ADD COLUMN archived_by_owner_at timestamptz;

ALTER TABLE conversation_member
  ADD COLUMN last_delivered_seq bigint NOT NULL DEFAULT 0 CHECK (last_delivered_seq >= 0),
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN blocked_at timestamptz;

CREATE INDEX idx_conversation_member_active
  ON conversation_member (user_id, conversation_id) WHERE left_at IS NULL;

-- Invitations are distinct from membership: an invitee cannot read history until
-- they accept, and an inviter cannot silently add somebody to a private group.
CREATE TABLE conversation_invite (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  conversation_id uuid NOT NULL REFERENCES conversation (id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversation_invite_not_self CHECK (inviter_id <> invitee_id),
  CONSTRAINT conversation_invite_expiry CHECK (expires_at > created_at)
);

CREATE UNIQUE INDEX uq_conversation_invite_pending
  ON conversation_invite (conversation_id, invitee_id) WHERE state = 'pending';
CREATE INDEX idx_conversation_invite_invitee
  ON conversation_invite (invitee_id, state, created_at DESC);

ALTER TABLE notification_preference
  ADD COLUMN push_preview boolean NOT NULL DEFAULT true;

ALTER TABLE message
  ADD COLUMN moderation_state text NOT NULL DEFAULT 'not_required'
    CHECK (moderation_state IN ('pending', 'approved', 'rejected', 'not_required')),
  ADD COLUMN deleted_by uuid REFERENCES app_user (id) ON DELETE SET NULL;

CREATE INDEX idx_message_request_recipient
  ON message_request (recipient_id, state, created_at DESC);

-- ---------------------------------------------------------------------------
-- Content controls
-- ---------------------------------------------------------------------------

CREATE TABLE post_share (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  post_id uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  destination_conversation_id uuid REFERENCES conversation (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_post_share_post ON post_share (post_id, created_at DESC);
CREATE INDEX idx_post_share_user ON post_share (user_id, created_at DESC);

CREATE TABLE post_hide (
  post_id uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

-- Event-linked posts need a stable collection lookup that does not depend on a
-- hashtag or caption. The existing event_id column remains the association.
CREATE INDEX idx_post_event ON post (event_id, created_at DESC)
  WHERE event_id IS NOT NULL AND deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- Check-ins and active status
-- ---------------------------------------------------------------------------

ALTER TABLE checkin
  ADD COLUMN ended_at timestamptz,
  ADD COLUMN ended_reason text
    CHECK (ended_reason IS NULL OR ended_reason IN ('user_cancelled', 'expired', 'venue_closed', 'user_deleted')),
  ADD COLUMN duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 720),
  ADD COLUMN note text CHECK (note IS NULL OR char_length(note) <= 140),
  ADD COLUMN proximity_distance_m integer CHECK (proximity_distance_m IS NULL OR proximity_distance_m >= 0),
  ADD COLUMN deleted_at timestamptz,
  ADD CONSTRAINT checkin_end_order CHECK (ended_at IS NULL OR ended_at >= created_at);

CREATE INDEX idx_checkin_user_active
  ON checkin (user_id, created_at DESC) WHERE ended_at IS NULL AND cancelled_at IS NULL;

ALTER TABLE active_status DROP CONSTRAINT active_status_kind_check;
ALTER TABLE active_status DROP CONSTRAINT active_status_audience_check;
ALTER TABLE active_status
  ADD CONSTRAINT active_status_kind_check CHECK (kind IN (
    'training_now', 'at_gym', 'open_to_session', 'finished', 'resting'
  )),
  ADD CONSTRAINT active_status_audience_check CHECK (audience IN (
    'nobody', 'private', 'connections', 'followers', 'public', 'club'
  )),
  ADD COLUMN club_id uuid REFERENCES club (id) ON DELETE CASCADE,
  ADD COLUMN venue_id uuid REFERENCES venue (id) ON DELETE SET NULL,
  ADD COLUMN note text CHECK (note IS NULL OR char_length(note) <= 140),
  ADD COLUMN closed_at timestamptz;

CREATE INDEX idx_active_status_live
  ON active_status (expires_at) WHERE closed_at IS NULL;

-- ---------------------------------------------------------------------------
-- Moments
-- ---------------------------------------------------------------------------

ALTER TABLE moment
  ADD COLUMN captured_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN location_venue_id uuid REFERENCES venue (id) ON DELETE SET NULL;

-- Capture time is validated by the API (including clock skew tolerance). A
-- CHECK cannot call now(), because it is not immutable.

CREATE INDEX idx_moment_club_feed
  ON moment (club_id, created_at DESC)
  WHERE club_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX idx_moment_author_feed
  ON moment (author_id, created_at DESC)
  WHERE deleted_at IS NULL;
