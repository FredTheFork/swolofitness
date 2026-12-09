-- The public MediaUploadRequest allows avatar/post/moment/message/event/
-- verification/venue/export. Internal purposes used by later phases remain
-- valid so the table does not need another migration when those land.
ALTER TABLE media_asset DROP CONSTRAINT media_asset_purpose_check;
ALTER TABLE media_asset ADD CONSTRAINT media_asset_purpose_check CHECK (purpose IN (
  'avatar', 'profile_photo', 'post', 'moment', 'message', 'event', 'event_album',
  'verification', 'verification_evidence', 'venue', 'venue_claim', 'qualification',
  'professional_photo', 'export'
));
