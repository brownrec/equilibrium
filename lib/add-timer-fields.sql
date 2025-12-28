-- Add timer fields to game_state table
-- Run this in your Supabase SQL Editor

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'game_state' AND column_name = 'round_start_time'
  ) THEN
    ALTER TABLE game_state ADD COLUMN round_start_time TIMESTAMP WITH TIME ZONE;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'game_state' AND column_name = 'round_duration_seconds'
  ) THEN
    ALTER TABLE game_state ADD COLUMN round_duration_seconds INTEGER DEFAULT 240;
  END IF;
END $$;

