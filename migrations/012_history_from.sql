-- How far back an account's game history is known to be complete. Set by full
-- (non-incremental) backfills; Refresh compares it with the season start and queues a
-- whole-season pull for anyone whose history doesn't reach back far enough.
ALTER TABLE riot_accounts ADD COLUMN IF NOT EXISTS history_from timestamptz;
