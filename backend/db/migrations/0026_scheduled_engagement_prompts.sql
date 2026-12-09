-- Product-authored daily prompt rotation. These are not sample users or mock
-- activity: they are the real prompt copy the scheduler rotates by day of year.
INSERT INTO moment_prompt (text, locale, active_from, audience)
SELECT prompt.text, 'en', now() - interval '1 day', 'everyone'
  FROM (VALUES
    ('Show today''s training.'),
    ('What is happening at your gym?'),
    ('Who are you training with?'),
    ('Show today''s outdoor activity.'),
    ('Your post-workout environment.'),
    ('Trying something completely new?'),
    ('A moment from your community.')
  ) AS prompt(text)
 WHERE NOT EXISTS (
   SELECT 1 FROM moment_prompt existing WHERE existing.text = prompt.text
 );
