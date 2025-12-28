-- Add game_mode column to teams table
-- Run this in your Supabase SQL Editor

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'game_mode'
  ) THEN
    ALTER TABLE teams ADD COLUMN game_mode TEXT DEFAULT 'executive';
  END IF;
END $$;

-- Add game_mode to game_state table as well
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'game_state' AND column_name = 'game_mode'
  ) THEN
    ALTER TABLE game_state ADD COLUMN game_mode TEXT DEFAULT 'executive';
  END IF;
END $$;

