-- Phase 3 schema v1 — messaging, content, check-ins and Moments.

-- ---------------------------------------------------------------------------
-- Messaging — MessagingModule (6 tables)
-- ---------------------------------------------------------------------------

CREATE TABLE conversation (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  created_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  event_id uuid REFERENCES event (id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN (
    'direct', 'group', 'crew', 'club_channel', 'event', 'professional'
  )),
  title text CHECK (title IS NULL OR char_length(title) BETWEEN 1 AND 120),
  last_message_seq bigint NOT NULL DEFAULT 0 CHECK (last_message_seq >= 0),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_conversation_event ON conversation (event_id) WHERE event_id IS NOT NULL;

ALTER TABLE community_channel
  ADD CONSTRAINT community_channel_conversation_fk
  FOREIGN KEY (conversation_id) REFERENCES conversation (id) ON DELETE SET NULL;

CREATE TABLE conversation_member (
  conversation_id uuid NOT NULL REFERENCES conversation (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  -- The single source of read state for this member across devices.
  last_read_seq bigint NOT NULL DEFAULT 0 CHECK (last_read_seq >= 0),
  muted_until timestamptz,
  notification_level text NOT NULL DEFAULT 'all'
    CHECK (notification_level IN ('all', 'mentions', 'none')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX idx_conversation_member_user ON conversation_member (user_id, left_at);

CREATE TABLE message (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  conversation_id uuid NOT NULL REFERENCES conversation (id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  seq bigint NOT NULL CHECK (seq > 0),
  client_message_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'image', 'video', 'system')),
  body text CHECK (body IS NULL OR char_length(body) <= 4000),
  reply_to_id uuid REFERENCES message (id) ON DELETE SET NULL,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, seq),
  UNIQUE (conversation_id, sender_id, client_message_id),
  CONSTRAINT message_body_present CHECK (deleted_at IS NOT NULL OR kind <> 'text' OR body IS NOT NULL)
);

CREATE INDEX idx_message_history ON message (conversation_id, seq DESC);

CREATE TABLE message_attachment (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  message_id uuid NOT NULL REFERENCES message (id) ON DELETE CASCADE,
  media_id uuid NOT NULL REFERENCES media_asset (id) ON DELETE RESTRICT,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id, position)
);

CREATE TABLE message_reaction (
  message_id uuid NOT NULL REFERENCES message (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  reaction text NOT NULL CHECK (char_length(reaction) BETWEEN 1 AND 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, reaction)
);

CREATE TABLE message_request (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  conversation_id uuid NOT NULL REFERENCES conversation (id) ON DELETE CASCADE,
  requester_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'accepted', 'declined', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, recipient_id)
);

-- ---------------------------------------------------------------------------
-- Content — PostsModule / CommentsModule / ReactionsModule (12 tables)
-- ---------------------------------------------------------------------------

CREATE TABLE post (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  author_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'post' CHECK (kind IN ('post', 'announcement')),
  club_id uuid REFERENCES club (id) ON DELETE CASCADE,
  crew_id uuid REFERENCES crew (id) ON DELETE CASCADE,
  event_id uuid REFERENCES event (id) ON DELETE SET NULL,
  venue_id uuid REFERENCES venue (id) ON DELETE SET NULL,
  activity_node_id uuid REFERENCES activity_node (id) ON DELETE SET NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2200),
  visibility text NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public', 'followers', 'connections', 'club', 'crew', 'event', 'private')),
  moderation_state text NOT NULL DEFAULT 'pending'
    CHECK (moderation_state IN ('pending', 'approved', 'rejected', 'not_required')),
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT post_announcement_scope CHECK (kind <> 'announcement' OR club_id IS NOT NULL)
);

CREATE INDEX idx_post_author ON post (author_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_post_club ON post (club_id, created_at DESC) WHERE club_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_post_created ON post (created_at DESC) WHERE deleted_at IS NULL AND visibility = 'public';

CREATE TABLE post_media (
  post_id uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
  media_id uuid NOT NULL REFERENCES media_asset (id) ON DELETE RESTRICT,
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 9),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, position),
  UNIQUE (post_id, media_id)
);

CREATE TABLE post_revision (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  post_id uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
  edited_by uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
  previous_body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_post_revision_post ON post_revision (post_id, created_at DESC);

CREATE TABLE save (
  post_id uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE hashtag (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  slug citext NOT NULL UNIQUE CHECK (slug::text ~ '^[a-z0-9_]{1,60}$'),
  post_count integer NOT NULL DEFAULT 0 CHECK (post_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE post_hashtag (
  post_id uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
  hashtag_id uuid NOT NULL REFERENCES hashtag (id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, hashtag_id)
);

CREATE INDEX idx_post_hashtag_tag ON post_hashtag (hashtag_id);

CREATE TABLE mention (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  source_type text NOT NULL CHECK (source_type IN ('post', 'comment', 'message', 'moment')),
  source_id uuid NOT NULL,
  target_user_id uuid REFERENCES app_user (id) ON DELETE CASCADE,
  target_club_id uuid REFERENCES club (id) ON DELETE CASCADE,
  target_venue_id uuid REFERENCES venue (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mention_single_target CHECK (
    (target_user_id IS NOT NULL)::int +
    (target_club_id IS NOT NULL)::int +
    (target_venue_id IS NOT NULL)::int = 1
  ),
  UNIQUE (source_type, source_id, target_user_id, target_club_id, target_venue_id)
);

CREATE INDEX idx_mention_source ON mention (source_type, source_id);
CREATE INDEX idx_mention_user ON mention (target_user_id) WHERE target_user_id IS NOT NULL;

CREATE TABLE feed_entry (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  viewer_scope text NOT NULL CHECK (char_length(viewer_scope) BETWEEN 1 AND 80),
  post_id uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (viewer_scope, post_id)
);

CREATE TABLE announcement_read (
  post_id uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE comment (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  post_id uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  parent_comment_id uuid REFERENCES comment (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  moderation_state text NOT NULL DEFAULT 'pending'
    CHECK (moderation_state IN ('pending', 'approved', 'rejected', 'not_required')),
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_comment_post ON comment (post_id, created_at) WHERE deleted_at IS NULL;

CREATE TABLE reaction (
  post_id uuid NOT NULL REFERENCES post (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  reaction_type text NOT NULL CHECK (reaction_type IN ('like', 'celebrate', 'support', 'strong')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id, reaction_type)
);

CREATE TABLE comment_reaction (
  comment_id uuid NOT NULL REFERENCES comment (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  reaction_type text NOT NULL CHECK (reaction_type IN ('like', 'celebrate', 'support', 'strong')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id, reaction_type)
);

-- ---------------------------------------------------------------------------
-- Check-ins, routine and Moments — CheckInsModule / MomentsModule (8 tables)
-- ---------------------------------------------------------------------------

CREATE TABLE checkin (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  venue_id uuid NOT NULL REFERENCES venue (id) ON DELETE CASCADE,
  -- Coarsened before insert; the raw device fix is never stored (ADR-027).
  location geography(Point, 4326),
  visibility text NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private', 'connections', 'followers', 'public')),
  verification text NOT NULL DEFAULT 'self_reported'
    CHECK (verification IN ('self_reported', 'proximity_verified')),
  expires_at timestamptz NOT NULL,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT checkin_expiry CHECK (expires_at > created_at)
);

CREATE INDEX idx_checkin_active ON checkin (venue_id, expires_at)
  WHERE cancelled_at IS NULL;
CREATE INDEX idx_checkin_user ON checkin (user_id, created_at DESC);

CREATE TABLE active_status (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('training_now', 'open_to_session', 'resting')),
  audience text NOT NULL DEFAULT 'connections'
    CHECK (audience IN ('nobody', 'connections', 'followers', 'public')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT active_status_expiry CHECK (expires_at > created_at)
);

CREATE INDEX idx_active_status_user ON active_status (user_id, expires_at DESC);

CREATE TABLE routine_signal (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('typical_weekday', 'typical_time', 'typical_venue', 'frequency')),
  value text NOT NULL CHECK (char_length(value) BETWEEN 1 AND 120),
  confidence numeric(4, 3) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  sample_size integer NOT NULL CHECK (sample_size >= 5),
  enabled boolean NOT NULL DEFAULT true,
  computed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind)
);

CREATE TABLE moment (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  author_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  prompt_id uuid,
  club_id uuid REFERENCES club (id) ON DELETE SET NULL,
  caption text CHECK (caption IS NULL OR char_length(caption) <= 500),
  capture_mode text NOT NULL CHECK (capture_mode IN ('front', 'rear', 'dual', 'sequential')),
  visibility text NOT NULL DEFAULT 'followers'
    CHECK (visibility IN ('public', 'followers', 'connections', 'club', 'private')),
  moderation_state text NOT NULL DEFAULT 'pending'
    CHECK (moderation_state IN ('pending', 'approved', 'rejected', 'not_required')),
  expires_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_moment_feed ON moment (created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE moment_media (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  moment_id uuid NOT NULL REFERENCES moment (id) ON DELETE CASCADE,
  media_id uuid NOT NULL REFERENCES media_asset (id) ON DELETE RESTRICT,
  lens text NOT NULL CHECK (lens IN ('front', 'rear')),
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 9),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (moment_id, position)
);

CREATE TABLE moment_prompt (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 200),
  locale text NOT NULL DEFAULT 'en',
  active_from timestamptz NOT NULL DEFAULT now(),
  active_until timestamptz,
  audience text NOT NULL DEFAULT 'everyone'
    CHECK (audience IN ('everyone', 'club', 'crew')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT moment_prompt_window CHECK (active_until IS NULL OR active_until > active_from)
);

ALTER TABLE moment
  ADD CONSTRAINT moment_prompt_fk
  FOREIGN KEY (prompt_id) REFERENCES moment_prompt (id) ON DELETE SET NULL;

CREATE TABLE moment_comment (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  moment_id uuid NOT NULL REFERENCES moment (id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_moment_comment_moment ON moment_comment (moment_id, created_at) WHERE deleted_at IS NULL;

CREATE TABLE moment_reaction (
  moment_id uuid NOT NULL REFERENCES moment (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  reaction_type text NOT NULL CHECK (reaction_type IN ('like', 'celebrate', 'support', 'strong')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (moment_id, user_id, reaction_type)
);
