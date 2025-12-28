-- Add bankruptcy tracking field to teams table
-- Run this in your Supabase SQL Editor

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'consecutive_rounds_without_progress'
  ) THEN
    ALTER TABLE teams ADD COLUMN consecutive_rounds_without_progress INTEGER DEFAULT 0;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'is_bankrupt'
  ) THEN
    ALTER TABLE teams ADD COLUMN is_bankrupt BOOLEAN DEFAULT FALSE;
  END IF;
END $$;

