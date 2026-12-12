-- Priced events must create an order and await payment instead of granting a
-- free place. The original seed left the marketplace flag off while the
-- purchase path did not exist; it now does, so the safe default is on.
UPDATE feature_flag
   SET enabled = true,
       rollout_percent = 100
 WHERE key = 'payments.marketplace';
