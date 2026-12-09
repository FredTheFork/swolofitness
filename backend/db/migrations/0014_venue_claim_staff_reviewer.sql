-- Venue claims are reviewed by staff, not members. The original column was
-- created before the separate staff realm existed and referenced app_user;
-- an approved or rejected claim would fail its foreign key with a staff ID.
ALTER TABLE venue_claim DROP CONSTRAINT IF EXISTS venue_claim_reviewed_by_fkey;
ALTER TABLE venue_claim
  ADD CONSTRAINT venue_claim_reviewed_by_fkey
  FOREIGN KEY (reviewed_by) REFERENCES staff_user (id) ON DELETE SET NULL;
