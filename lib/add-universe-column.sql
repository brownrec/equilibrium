-- Add universe column to teams table for large cohort games
-- Universe is stored as TEXT to support letter-based naming (A, B, C, etc.)
-- Run this in your Supabase SQL Editor

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'universe'
  ) THEN
    ALTER TABLE teams ADD COLUMN universe TEXT;
  END IF;
END $$;

-- If universe column exists as INTEGER, convert it to TEXT
DO $$ 
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'universe' AND data_type = 'integer'
  ) THEN
    -- Convert integer universes to letters (1 -> 'A', 2 -> 'B', etc.)
    ALTER TABLE teams ALTER COLUMN universe TYPE TEXT USING 
      CASE 
        WHEN universe IS NULL THEN NULL
        WHEN universe = 1 THEN 'A'
        WHEN universe = 2 THEN 'B'
        WHEN universe = 3 THEN 'C'
        WHEN universe = 4 THEN 'D'
        WHEN universe = 5 THEN 'E'
        WHEN universe = 6 THEN 'F'
        WHEN universe = 7 THEN 'G'
        WHEN universe = 8 THEN 'H'
        WHEN universe = 9 THEN 'I'
        WHEN universe = 10 THEN 'J'
        ELSE 'A'
      END;
  END IF;
END $$;

-- Create index for faster universe queries
CREATE INDEX IF NOT EXISTS idx_teams_universe ON teams(universe, game_mode);

-- For small games, set universe to 'A' (single universe)
-- For large games, leave as NULL until manually allocated
UPDATE teams SET universe = 'A' WHERE universe IS NULL AND game_mode IN ('executive', 'educative');

