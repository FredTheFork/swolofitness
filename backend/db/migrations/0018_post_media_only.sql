-- Phase 10 supports media-only posts: a post needs text or at least one
-- attached media item, and that at-least-one rule is enforced by ContentService
-- because it spans the post and post_media tables. This constraint therefore
-- caps length only; it no longer requires a non-empty body.
ALTER TABLE post DROP CONSTRAINT IF EXISTS post_body_check;
ALTER TABLE post
  ADD CONSTRAINT post_body_check CHECK (char_length(body) <= 2200);
