-- Add session_name column to game_state table
-- Run this in your Supabase SQL Editor

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'game_state' AND column_name = 'session_name'
  ) THEN
    ALTER TABLE game_state ADD COLUMN session_name TEXT;
  END IF;
END $$;

-- Add session_started_at timestamp
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'game_state' AND column_name = 'session_started_at'
  ) THEN
    ALTER TABLE game_state ADD COLUMN session_started_at TIMESTAMP WITH TIME ZONE;
  END IF;
END $$;

