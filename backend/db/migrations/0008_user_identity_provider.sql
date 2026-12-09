-- The provider link belongs to the identity context and was omitted from the
-- first pass of 0002. A new migration (rather than editing an applied one)
-- keeps the ledger and checksums honest for every environment.
CREATE TABLE user_identity_provider (
  id uuid PRIMARY KEY DEFAULT swolo_uuid_v7(),
  user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('apple', 'google', 'password')),
  provider_subject text NOT NULL CHECK (char_length(provider_subject) BETWEEN 1 AND 255),
  email_at_provider citext,
  linked_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  UNIQUE (provider, provider_subject)
);

CREATE INDEX idx_user_identity_provider_user ON user_identity_provider (user_id);
