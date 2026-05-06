-- Ensure strategy persistence schema is available.
-- Run this once in Supabase SQL editor for permanent strategy_profile support.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'teams'
      AND column_name = 'strategy_profile'
  ) THEN
    ALTER TABLE teams ADD COLUMN strategy_profile TEXT;
  END IF;
END $$;

DO $$
BEGIN
  ALTER TABLE teams
    DROP CONSTRAINT IF EXISTS teams_strategy_profile_check;

  ALTER TABLE teams
    ADD CONSTRAINT teams_strategy_profile_check
    CHECK (strategy_profile IN ('eco', 'sust', 'balanced') OR strategy_profile IS NULL);
END $$;

-- Optional backfill: copy strategy markers from session_notes into strategy_profile.
UPDATE teams
SET strategy_profile = CASE
  WHEN lower(session_notes) ~ 'strategy(?:_profile)?\s*[:=]\s*(eco)' THEN 'eco'
  WHEN lower(session_notes) ~ 'strategy(?:_profile)?\s*[:=]\s*(sust|sustainable)' THEN 'sust'
  WHEN lower(session_notes) ~ 'strategy(?:_profile)?\s*[:=]\s*(balanced|bal)' THEN 'balanced'
  ELSE strategy_profile
END
WHERE strategy_profile IS NULL
  AND session_notes IS NOT NULL;
