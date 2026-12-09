-- Community preference is part of onboarding: some members want clubs, some
-- want small crews, some want both. It is a constrained preference, not a
-- membership.
ALTER TABLE user_training_preference
  ADD COLUMN community_preference text NOT NULL DEFAULT 'both'
  CHECK (community_preference IN ('clubs', 'crews', 'both', 'none'));
