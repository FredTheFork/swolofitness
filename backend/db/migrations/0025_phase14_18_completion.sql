-- ---------------------------------------------------------------------------
-- Phase 14-18 completion: notifications, search, moderation, privacy, safety
-- ---------------------------------------------------------------------------

-- Notification categories and frequency controls. "matching" is a first-class
-- preference so recommendation traffic cannot ride on the social category.
ALTER TABLE notification_preference
  DROP CONSTRAINT notification_preference_category_check;
ALTER TABLE notification_preference
  ADD CONSTRAINT notification_preference_category_check CHECK (category IN (
    'social', 'communities', 'events', 'messages', 'trainers', 'marketing',
    'safety', 'matching'
  ));
ALTER TABLE notification_preference
  ADD COLUMN frequency text NOT NULL DEFAULT 'instant'
    CHECK (frequency IN ('instant', 'daily', 'weekly'));
ALTER TABLE notification_preference
  ALTER COLUMN email_enabled SET DEFAULT false;

DELETE FROM notification_delivery duplicate
 USING notification_delivery keeper
 WHERE duplicate.notification_id = keeper.notification_id
   AND duplicate.channel = keeper.channel
   AND (duplicate.created_at, duplicate.id) > (keeper.created_at, keeper.id);
CREATE UNIQUE INDEX idx_notification_delivery_channel
  ON notification_delivery (notification_id, channel);
ALTER TABLE notification_delivery
  ADD COLUMN deliver_after timestamptz NOT NULL DEFAULT now();
CREATE INDEX idx_notification_delivery_due
  ON notification_delivery (deliver_after, created_at)
  WHERE channel = 'push' AND state = 'pending';

-- Moderation case context and investigation notes.
ALTER TABLE moderation_case
  ADD COLUMN subject_user_id uuid REFERENCES app_user (id) ON DELETE SET NULL,
  ADD COLUMN summary text CHECK (summary IS NULL OR char_length(summary) <= 2000);
CREATE INDEX idx_moderation_case_subject
  ON moderation_case (subject_user_id, opened_at DESC);

CREATE TABLE moderation_note (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  case_id uuid NOT NULL REFERENCES moderation_case (id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES staff_user (id) ON DELETE RESTRICT,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_moderation_note_case ON moderation_note (case_id, created_at);

CREATE INDEX idx_appeal_queue ON appeal (state, created_at);

-- Privacy/regulatory requests are separate from moderation cases: they have
-- statutory clocks and may concern data that is not user-generated content.
CREATE TABLE privacy_request (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  requester_id uuid REFERENCES app_user (id) ON DELETE SET NULL,
  contact_email citext,
  kind text NOT NULL CHECK (kind IN (
    'access', 'correction', 'erasure', 'portability', 'objection', 'restriction',
    'complaint', 'breach', 'regulatory', 'other'
  )),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 8000),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'verifying', 'in_progress', 'resolved', 'rejected')),
  assigned_staff_id uuid REFERENCES staff_user (id) ON DELETE SET NULL,
  resolution text CHECK (resolution IS NULL OR char_length(resolution) <= 4000),
  due_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT privacy_request_contact CHECK (requester_id IS NOT NULL OR contact_email IS NOT NULL)
);
CREATE INDEX idx_privacy_request_queue ON privacy_request (status, due_at);

-- Optional trusted-contact sharing for real-world meetups. A trusted contact
-- is never a SWOLO account and receives nothing automatically.
CREATE TABLE trusted_contact (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  relationship text CHECK (relationship IS NULL OR char_length(relationship) <= 80),
  email citext,
  phone text CHECK (phone IS NULL OR char_length(phone) BETWEEN 5 AND 32),
  consent_confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trusted_contact_reachable CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
CREATE INDEX idx_trusted_contact_user ON trusted_contact (user_id, created_at);

CREATE TABLE event_safety_share (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  event_id uuid NOT NULL REFERENCES event (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  trusted_contact_id uuid NOT NULL REFERENCES trusted_contact (id) ON DELETE CASCADE,
  shared_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (event_id, user_id)
);
CREATE INDEX idx_event_safety_share_user ON event_safety_share (user_id, shared_at DESC);

-- Search document types are widened for future indexing jobs. Live search
-- reads the source tables so a stale index can never hide a new record.
ALTER TABLE search_document
  DROP CONSTRAINT search_document_entity_type_check;
ALTER TABLE search_document
  ADD CONSTRAINT search_document_entity_type_check CHECK (entity_type IN (
    'person', 'club', 'crew', 'venue', 'event', 'trainer', 'post', 'hashtag', 'activity'
  ));

-- Text search indexes. The full-text expressions match SearchService exactly.
CREATE INDEX idx_profile_name_trgm
  ON profile USING gin ((coalesce(display_name, '') || ' ' || username::text) gin_trgm_ops);
CREATE INDEX idx_profile_search_fts
  ON profile USING gin (to_tsvector('simple',
    coalesce(display_name, '') || ' ' || coalesce(username::text, '') || ' ' || coalesce(bio, '')));
CREATE INDEX idx_club_search_trgm
  ON club USING gin ((coalesce(name, '') || ' ' || coalesce(description, '')) gin_trgm_ops);
CREATE INDEX idx_club_search_fts
  ON club USING gin (to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(description, '')));
CREATE INDEX idx_crew_search_trgm
  ON crew USING gin ((coalesce(name, '') || ' ' || coalesce(description, '')) gin_trgm_ops);
CREATE INDEX idx_event_search_fts
  ON event USING gin (to_tsvector('simple',
    coalesce(title, '') || ' ' || coalesce(description, '')));
CREATE INDEX idx_venue_search_trgm
  ON venue USING gin ((coalesce(name, '') || ' ' || coalesce(city, '')) gin_trgm_ops);
CREATE INDEX idx_venue_search_fts
  ON venue USING gin (to_tsvector('simple',
    coalesce(name, '') || ' ' || coalesce(city, '') || ' ' || coalesce(description, '')));
CREATE INDEX idx_professional_search_trgm
  ON professional_profile USING gin ((coalesce(professional_name, '') || ' ' || coalesce(bio, '')) gin_trgm_ops);
CREATE INDEX idx_post_search_fts
  ON post USING gin (to_tsvector('simple', coalesce(body, '')));
CREATE INDEX idx_activity_name_trgm
  ON activity_translation USING gin (name gin_trgm_ops);

-- Operational defaults used by release controls. Administrators can change
-- these at runtime; they are intentionally conservative.
INSERT INTO feature_flag (key, enabled, rollout_percent, owner, segments)
VALUES
  ('search.central', true, 100, 'platform', '{}'::jsonb),
  ('discovery.personalised', true, 100, 'platform', '{}'::jsonb),
  ('notifications.push', true, 100, 'platform', '{}'::jsonb),
  ('moderation.auto_screen', true, 100, 'trust-safety', '{}'::jsonb),
  ('payments.marketplace', false, 0, 'payments', '{}'::jsonb)
ON CONFLICT (key) DO NOTHING;
