-- Account deletion must erase the date of birth. The age gate still requires a
-- value at registration (enforced by the API and the registration insert), but
-- the column cannot be NOT NULL if a retained tombstone must not hold it.
ALTER TABLE app_user ALTER COLUMN date_of_birth DROP NOT NULL;
