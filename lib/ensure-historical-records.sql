-- Ensure teams are kept historically with session information
-- This script adds constraints and indexes to preserve all team records
-- Run this in your Supabase SQL Editor

-- 1. Ensure session_name column exists and is indexed (for fast historical queries)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'session_name'
  ) THEN
    ALTER TABLE teams ADD COLUMN session_name TEXT;
  END IF;
END $$;

-- 2. Create indexes for historical queries by session
CREATE INDEX IF NOT EXISTS idx_teams_session_name ON teams(session_name);
CREATE INDEX IF NOT EXISTS idx_teams_session_created ON teams(session_name, created_at);
CREATE INDEX IF NOT EXISTS idx_teams_game_mode_session ON teams(game_mode, session_name);

-- 3. Add a note column to track additional session metadata (optional)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'session_notes'
  ) THEN
    ALTER TABLE teams ADD COLUMN session_notes TEXT;
  END IF;
END $$;

-- 4. Ensure created_at is always set (for historical tracking)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'created_at'
  ) THEN
    ALTER TABLE teams ADD COLUMN created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
  END IF;
END $$;

-- 5. Add updated_at column if it doesn't exist (to track when team data was last modified)
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE teams ADD COLUMN updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
  END IF;
END $$;

-- 6. Create a function to automatically update updated_at
CREATE OR REPLACE FUNCTION update_teams_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 7. Create trigger to auto-update updated_at
DROP TRIGGER IF EXISTS trigger_update_teams_updated_at ON teams;
CREATE TRIGGER trigger_update_teams_updated_at
  BEFORE UPDATE ON teams
  FOR EACH ROW
  EXECUTE FUNCTION update_teams_updated_at();

-- 8. Add comment to table documenting historical preservation
COMMENT ON TABLE teams IS 'Historical record of all teams across all sessions. Records are never deleted to maintain complete game history.';

-- 9. Verify no DELETE policies exist that would allow team deletion
-- (This is informational - check your RLS policies manually)
-- Teams should only be INSERTed and UPDATEd, never DELETEd

-- 10. Create a view for easy historical queries by session
CREATE OR REPLACE VIEW teams_by_session AS
SELECT 
  session_name,
  game_mode,
  universe,
  COUNT(*) as team_count,
  MIN(created_at) as session_start,
  MAX(updated_at) as session_last_activity,
  SUM(credits) as total_credits,
  AVG(credits) as avg_credits,
  SUM(eco_points) as total_eco_points,
  SUM(env_points) as total_env_points,
  SUM(soc_points) as total_soc_points
FROM teams
WHERE session_name IS NOT NULL
GROUP BY session_name, game_mode, universe
ORDER BY session_start DESC;

-- 11. Create a view for complete team history
CREATE OR REPLACE VIEW team_history AS
SELECT 
  id,
  team_name,
  game_mode,
  universe,
  session_name,
  credits,
  eco_points,
  env_points,
  soc_points,
  current_round,
  is_bankrupt,
  created_at,
  updated_at,
  session_notes
FROM teams
ORDER BY created_at DESC, session_name, game_mode;

