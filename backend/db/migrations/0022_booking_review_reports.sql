-- Phase 12 follow-up: reviews are reportable moderation targets. The original
-- report constraint only named profile-level professional reports.
ALTER TABLE report DROP CONSTRAINT IF EXISTS report_target_type_check;
ALTER TABLE report
  ADD CONSTRAINT report_target_type_check
  CHECK (target_type IN (
    'user', 'profile', 'post', 'comment', 'message', 'moment', 'club', 'crew',
    'event', 'venue', 'professional', 'booking_review'
  ));
