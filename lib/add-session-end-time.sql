-- Add session_end_time column to game_state table
-- This allows tracking when sessions end for proper filtering
-- Run this in your Supabase SQL Editor

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'game_state' AND column_name = 'session_end_time'
  ) THEN
    ALTER TABLE game_state ADD COLUMN session_end_time TIMESTAMP WITH TIME ZONE;
  END IF;
END $$;

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_game_state_session_end ON game_state(session_name, session_end_time);

