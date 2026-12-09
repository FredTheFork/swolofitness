-- Phase 3 schema v1 — integrity guards and reference data.

-- ---------------------------------------------------------------------------
-- Append-only enforcement. The application role also has UPDATE/DELETE
-- revoked in deployment; these triggers are the last line of defence and make
-- the rule true for every role, including a mistaken migration or console.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION swolo_reject_any_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only; % is not permitted', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE OR REPLACE FUNCTION swolo_reject_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only; updates are not permitted', TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER trg_audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION swolo_reject_any_mutation();

CREATE TRIGGER trg_ledger_entry_append_only
  BEFORE UPDATE OR DELETE ON ledger_entry
  FOR EACH ROW EXECUTE FUNCTION swolo_reject_any_mutation();

CREATE TRIGGER trg_consent_record_append_only
  BEFORE UPDATE ON consent_record
  FOR EACH ROW EXECUTE FUNCTION swolo_reject_update();

CREATE TRIGGER trg_moderation_decision_append_only
  BEFORE UPDATE ON moderation_decision
  FOR EACH ROW EXECUTE FUNCTION swolo_reject_update();

CREATE TRIGGER trg_screening_result_append_only
  BEFORE UPDATE ON screening_result
  FOR EACH ROW EXECUTE FUNCTION swolo_reject_update();

CREATE TRIGGER trg_product_event_append_only
  BEFORE UPDATE ON product_event
  FOR EACH ROW EXECUTE FUNCTION swolo_reject_update();

-- ---------------------------------------------------------------------------
-- updated_at is maintained by the database, not trusted from application code.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  table_name text;
BEGIN
  FOR table_name IN
    SELECT columns.table_name
    FROM information_schema.columns AS columns
    JOIN information_schema.tables AS tables
      ON tables.table_schema = columns.table_schema
     AND tables.table_name = columns.table_name
    WHERE columns.table_schema = 'public'
      AND columns.column_name = 'updated_at'
      AND tables.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS trg_%I_touch ON %I',
      table_name,
      table_name
    );
    EXECUTE format(
      'CREATE TRIGGER trg_%I_touch BEFORE UPDATE ON %I
         FOR EACH ROW EXECUTE FUNCTION swolo_touch_updated_at()',
      table_name,
      table_name
    );
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- Activity taxonomy. One tree; categories contain subcategories. The UI reads
-- this and organisers may add moderated free tags in activity_tag.
-- ---------------------------------------------------------------------------

INSERT INTO activity_node (node_type, slug, path, icon_key, sort_order) VALUES
  ('category', 'fitness', 'fitness', 'dumbbell', 10),
  ('category', 'running', 'running', 'run', 20),
  ('category', 'cycling', 'cycling', 'bike', 30),
  ('category', 'swimming', 'swimming', 'swim', 40),
  ('category', 'racquet-sports', 'racquet-sports', 'racquet', 50),
  ('category', 'team-sports', 'team-sports', 'team', 60),
  ('category', 'combat-sports', 'combat-sports', 'gloves', 70),
  ('category', 'outdoor', 'outdoor', 'mountain', 80),
  ('category', 'wellness', 'wellness', 'lotus', 90)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO activity_node (parent_id, node_type, slug, path, sort_order)
SELECT parent.id, 'subcategory', child.slug, parent.path || '/' || child.slug, child.sort_order
FROM (
  VALUES
    ('fitness', 'gym-strength', 10),
    ('fitness', 'crossfit', 20),
    ('fitness', 'functional-training', 30),
    ('fitness', 'pilates', 40),
    ('fitness', 'yoga', 50),
    ('running', 'road-running', 10),
    ('running', 'trail-running', 20),
    ('running', 'track-running', 30),
    ('cycling', 'road-cycling', 10),
    ('cycling', 'mountain-biking', 20),
    ('cycling', 'spinning', 30),
    ('swimming', 'pool-swimming', 10),
    ('swimming', 'open-water-swimming', 20),
    ('racquet-sports', 'tennis', 10),
    ('racquet-sports', 'padel', 20),
    ('racquet-sports', 'squash', 30),
    ('racquet-sports', 'badminton', 40),
    ('team-sports', 'football', 10),
    ('team-sports', 'basketball', 20),
    ('team-sports', 'volleyball', 30),
    ('team-sports', 'rugby', 40),
    ('combat-sports', 'boxing', 10),
    ('combat-sports', 'martial-arts', 20),
    ('outdoor', 'hiking', 10),
    ('outdoor', 'climbing', 20),
    ('wellness', 'mobility', 10),
    ('wellness', 'recovery', 20)
) AS child (parent_slug, slug, sort_order)
JOIN activity_node AS parent ON parent.slug = child.parent_slug
ON CONFLICT (slug) DO NOTHING;

INSERT INTO activity_translation (activity_node_id, locale, name)
SELECT id, 'en',
  initcap(replace(
    CASE slug
      WHEN 'gym-strength' THEN 'gym strength'
      WHEN 'open-water-swimming' THEN 'open water swimming'
      WHEN 'team-sports' THEN 'team sports'
      WHEN 'racquet-sports' THEN 'racquet sports'
      WHEN 'combat-sports' THEN 'combat sports'
      ELSE slug::text
    END,
    '-', ' '
  ))
FROM activity_node
ON CONFLICT (activity_node_id, locale) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Community permission matrix. A role/permission row is a database fact so
-- permission changes are a data update, not a redeploy (CLB-04/05).
-- ---------------------------------------------------------------------------

INSERT INTO club_role_permission (role, permission_key, allowed)
SELECT role, permission_key,
  CASE
    WHEN role = 'owner' THEN true
    WHEN role = 'admin' THEN permission_key NOT IN ('club.delete', 'club.transfer')
    WHEN role = 'moderator' THEN permission_key IN (
      'club.member.remove', 'club.post.remove', 'club.post.pin',
      'club.announcement.create', 'club.event.manage', 'club.report.review'
    )
    ELSE false
  END
FROM unnest(ARRAY['owner', 'admin', 'moderator', 'member']) AS role
CROSS JOIN unnest(ARRAY[
  'club.edit', 'club.delete', 'club.transfer', 'club.member.invite',
  'club.member.remove', 'club.role.assign', 'club.channel.manage',
  'club.channel.create', 'club.announcement.create', 'club.event.manage',
  'club.post.remove', 'club.post.pin', 'club.report.review', 'club.invite.create'
]) AS permission_key
ON CONFLICT (role, permission_key) DO NOTHING;
