-- Phase 3 schema v1 — matching, notifications, search, moderation,
-- administration, analytics and the platform outbox.

-- ---------------------------------------------------------------------------
-- Staff realm — AdministrationModule
-- ---------------------------------------------------------------------------

CREATE TABLE staff_user (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  email citext NOT NULL UNIQUE,
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 120),
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('moderator', 'admin', 'support')),
  mfa_secret_encrypted text,
  mfa_enabled boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE staff_session (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  staff_user_id uuid NOT NULL REFERENCES staff_user (id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL UNIQUE,
  ip_hash text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_session_expiry CHECK (expires_at > created_at)
);

CREATE INDEX idx_staff_session_user ON staff_session (staff_user_id) WHERE revoked_at IS NULL;

CREATE TABLE audit_log (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  actor_type text NOT NULL CHECK (actor_type IN ('staff', 'member', 'system')),
  actor_id uuid,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 120),
  target_type text,
  target_id uuid,
  before_state jsonb,
  after_state jsonb,
  reason text CHECK (reason IS NULL OR char_length(reason) <= 1000),
  trace_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_log_actor ON audit_log (actor_type, actor_id, created_at DESC);
CREATE INDEX idx_audit_log_target ON audit_log (target_type, target_id, created_at DESC);
CREATE INDEX idx_audit_log_created ON audit_log (created_at DESC);

CREATE TABLE feature_flag (
  key text PRIMARY KEY CHECK (key ~ '^[a-z0-9]+(\.[a-z0-9_]+)+$'),
  enabled boolean NOT NULL DEFAULT false,
  rollout_percent smallint NOT NULL DEFAULT 0 CHECK (rollout_percent BETWEEN 0 AND 100),
  segments jsonb NOT NULL DEFAULT '{}'::jsonb,
  owner text NOT NULL,
  delete_after date,
  updated_by uuid REFERENCES staff_user (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Matching — MatchingModule (3 tables)
-- ---------------------------------------------------------------------------

CREATE TABLE match_weight_set (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  version integer NOT NULL UNIQUE CHECK (version > 0),
  weights jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES staff_user (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_match_weight_set_active ON match_weight_set (is_active) WHERE is_active;

CREATE TABLE recommendation (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  viewer_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  weight_set_id uuid NOT NULL REFERENCES match_weight_set (id) ON DELETE RESTRICT,
  score numeric(6, 4) NOT NULL CHECK (score >= 0 AND score <= 1),
  factors jsonb NOT NULL,
  explanation text NOT NULL CHECK (char_length(explanation) BETWEEN 1 AND 1000),
  bucket date NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  UNIQUE (viewer_id, candidate_id, bucket),
  CONSTRAINT recommendation_distinct CHECK (viewer_id <> candidate_id)
);

CREATE INDEX idx_recommendation_viewer ON recommendation (viewer_id, bucket, score DESC);

CREATE TABLE recommendation_feedback (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  recommendation_id uuid NOT NULL REFERENCES recommendation (id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  feedback text NOT NULL CHECK (feedback IN ('dismiss', 'not_for_me', 'hide', 'useful')),
  cooling_off_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recommendation_id, viewer_id)
);

-- ---------------------------------------------------------------------------
-- Notifications and search
-- ---------------------------------------------------------------------------

CREATE TABLE notification (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  recipient_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  type text NOT NULL,
  subject_type text NOT NULL,
  subject_id uuid,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_bucket text NOT NULL DEFAULT '',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recipient_id, type, subject_id, dedupe_bucket)
);

CREATE INDEX idx_notification_inbox ON notification (recipient_id, created_at DESC);

CREATE TABLE notification_preference (
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN (
    'social', 'communities', 'events', 'messages', 'trainers', 'marketing', 'safety'
  )),
  push_enabled boolean NOT NULL DEFAULT true,
  email_enabled boolean NOT NULL DEFAULT true,
  in_app_enabled boolean NOT NULL DEFAULT true,
  quiet_hours_start time,
  quiet_hours_end time,
  timezone text NOT NULL DEFAULT 'UTC',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, category)
);

CREATE TABLE notification_delivery (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  notification_id uuid NOT NULL REFERENCES notification (id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('in_app', 'push', 'email')),
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'sent', 'failed', 'suppressed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  provider_reference text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_notification_delivery_queue ON notification_delivery (state, created_at);

CREATE TABLE push_token (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES device (id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('ios', 'android')),
  token text NOT NULL UNIQUE,
  is_valid boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_push_token_user ON push_token (user_id) WHERE is_valid;

CREATE TABLE search_document (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  entity_type text NOT NULL CHECK (entity_type IN ('person', 'club', 'venue', 'event', 'trainer')),
  entity_id uuid NOT NULL,
  title text NOT NULL,
  body text,
  country_code char(2),
  location geography(Point, 4326),
  visibility text NOT NULL DEFAULT 'public',
  tsv tsvector,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity_type, entity_id)
);

CREATE INDEX idx_search_document_tsv ON search_document USING gin (tsv);
CREATE INDEX idx_search_document_title_trgm ON search_document USING gin (title gin_trgm_ops);
CREATE INDEX idx_search_document_location ON search_document USING gist (location);

-- ---------------------------------------------------------------------------
-- Moderation — ModerationModule
-- ---------------------------------------------------------------------------

CREATE TABLE report (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  reporter_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN (
    'user', 'profile', 'post', 'comment', 'message', 'moment', 'club', 'crew',
    'event', 'venue', 'professional'
  )),
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 60),
  detail text CHECK (detail IS NULL OR char_length(detail) <= 2000),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'triaged', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_report_queue ON report (status, created_at);
CREATE INDEX idx_report_target ON report (target_type, target_id);

CREATE TABLE moderation_case (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  assigned_staff_id uuid REFERENCES staff_user (id) ON DELETE SET NULL,
  state text NOT NULL DEFAULT 'open'
    CHECK (state IN ('open', 'investigating', 'awaiting_information', 'resolved', 'closed')),
  priority smallint NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 5),
  resolution text,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_moderation_case_queue ON moderation_case (state, priority, opened_at);

CREATE TABLE case_report (
  case_id uuid NOT NULL REFERENCES moderation_case (id) ON DELETE CASCADE,
  report_id uuid NOT NULL UNIQUE REFERENCES report (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, report_id)
);

CREATE TABLE moderation_decision (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  case_id uuid NOT NULL REFERENCES moderation_case (id) ON DELETE RESTRICT,
  deciding_staff_id uuid NOT NULL REFERENCES staff_user (id) ON DELETE RESTRICT,
  decision text NOT NULL CHECK (decision IN (
    'no_action', 'remove_content', 'warn', 'restrict', 'suspend', 'ban', 'reinstate'
  )),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 2000),
  decided_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_moderation_decision_case ON moderation_decision (case_id, decided_at DESC);

CREATE TABLE enforcement (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  target_user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  deciding_staff_id uuid NOT NULL REFERENCES staff_user (id) ON DELETE RESTRICT,
  decision_id uuid REFERENCES moderation_decision (id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('warning', 'content_removal', 'restriction', 'suspension', 'ban')),
  scope text NOT NULL DEFAULT 'account',
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 2000),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES staff_user (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT enforcement_window CHECK (ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX idx_enforcement_active ON enforcement (target_user_id, starts_at, ends_at) WHERE revoked_at IS NULL;

CREATE TABLE appeal (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  decision_id uuid NOT NULL REFERENCES moderation_decision (id) ON DELETE RESTRICT,
  appellant_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  state text NOT NULL DEFAULT 'open'
    CHECK (state IN ('open', 'under_review', 'granted', 'denied', 'withdrawn')),
  resolver_id uuid REFERENCES staff_user (id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (decision_id, appellant_id)
);

CREATE TABLE screening_result (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  provider text NOT NULL,
  label text NOT NULL,
  score numeric(4, 3) CHECK (score IS NULL OR (score >= 0 AND score <= 1)),
  action_taken text NOT NULL CHECK (action_taken IN ('allow', 'flag', 'block', 'review')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_screening_result_target ON screening_result (target_type, target_id);

-- ---------------------------------------------------------------------------
-- Analytics and platform infrastructure
-- ---------------------------------------------------------------------------

CREATE TABLE product_event (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid REFERENCES app_user (id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  properties jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_product_event_name_time ON product_event (name, occurred_at DESC);

CREATE TABLE outbox_event (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  aggregate_type text NOT NULL,
  aggregate_id uuid NOT NULL,
  event_type text NOT NULL CHECK (char_length(event_type) BETWEEN 1 AND 120),
  payload jsonb NOT NULL,
  published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_outbox_unpublished ON outbox_event (created_at) WHERE published_at IS NULL;

CREATE TABLE processed_event (
  consumer text NOT NULL,
  event_id uuid NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, event_id)
);

CREATE TABLE idempotency_record (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  principal_type text NOT NULL CHECK (principal_type IN ('member', 'staff', 'anonymous')),
  principal_id uuid,
  key text NOT NULL CHECK (char_length(key) BETWEEN 8 AND 128),
  request_hash text NOT NULL,
  response_status integer NOT NULL CHECK (response_status BETWEEN 100 AND 599),
  response_body jsonb,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (principal_type, principal_id, key)
);

CREATE INDEX idx_idempotency_expiry ON idempotency_record (expires_at);
