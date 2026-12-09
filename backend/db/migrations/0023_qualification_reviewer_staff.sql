-- Qualification reviews are performed by staff users, not members. The
-- original column referenced app_user, which made a real staff decision fail.
ALTER TABLE professional_qualification
  DROP CONSTRAINT IF EXISTS professional_qualification_reviewed_by_fkey;
ALTER TABLE professional_qualification
  ADD CONSTRAINT professional_qualification_reviewed_by_fkey
  FOREIGN KEY (reviewed_by) REFERENCES staff_user (id) ON DELETE SET NULL;
