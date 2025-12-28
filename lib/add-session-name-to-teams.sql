-- Add session_name column to teams table to filter teams by session
-- Run this in your Supabase SQL Editor

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'session_name'
  ) THEN
    ALTER TABLE teams ADD COLUMN session_name TEXT;
  END IF;
END $$;

-- Create index for faster session queries
CREATE INDEX IF NOT EXISTS idx_teams_session_name ON teams(session_name);
CREATE INDEX IF NOT EXISTS idx_teams_game_mode_session ON teams(game_mode, session_name);

