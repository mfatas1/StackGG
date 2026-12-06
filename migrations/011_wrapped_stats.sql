-- Stats used by the season Wrapped. IF NOT EXISTS because some dev databases already
-- have these columns from an earlier (reverted) branch; their values there are
-- unreliable, so run scripts/backfill-wrapped-stats.ts after migrating.
ALTER TABLE match_participants ADD COLUMN IF NOT EXISTS enemy_missing_pings integer;
ALTER TABLE match_participants ADD COLUMN IF NOT EXISTS ended_in_surrender boolean;
