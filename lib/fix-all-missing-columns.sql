-- Fix All Missing Columns
-- Run this in your Supabase SQL Editor to add all missing columns
-- This script is safe to run multiple times

-- Add missing columns to teams table
DO $$ 
BEGIN
  -- Add game_mode if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'game_mode'
  ) THEN
    ALTER TABLE teams ADD COLUMN game_mode TEXT DEFAULT 'executive';
    RAISE NOTICE 'Added game_mode column to teams table';
  END IF;
  
  -- Add consecutive_rounds_without_progress if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'consecutive_rounds_without_progress'
  ) THEN
    ALTER TABLE teams ADD COLUMN consecutive_rounds_without_progress INTEGER DEFAULT 0;
    RAISE NOTICE 'Added consecutive_rounds_without_progress column to teams table';
  END IF;
  
  -- Add is_bankrupt if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'is_bankrupt'
  ) THEN
    ALTER TABLE teams ADD COLUMN is_bankrupt BOOLEAN DEFAULT false;
    RAISE NOTICE 'Added is_bankrupt column to teams table';
  END IF;
  
  -- Add current_round if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'current_round'
  ) THEN
    ALTER TABLE teams ADD COLUMN current_round INTEGER DEFAULT 1;
    RAISE NOTICE 'Added current_round column to teams table';
  END IF;
END $$;

-- Add missing columns to game_state table
DO $$ 
BEGIN
  -- Add round_start_time if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'game_state' AND column_name = 'round_start_time'
  ) THEN
    ALTER TABLE game_state ADD COLUMN round_start_time TIMESTAMP WITH TIME ZONE;
    RAISE NOTICE 'Added round_start_time column to game_state table';
  END IF;
  
  -- Add round_duration_seconds if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'game_state' AND column_name = 'round_duration_seconds'
  ) THEN
    ALTER TABLE game_state ADD COLUMN round_duration_seconds INTEGER DEFAULT 240;
    RAISE NOTICE 'Added round_duration_seconds column to game_state table';
  END IF;
END $$;

-- Refresh Supabase schema cache (this is a note - you may need to do this manually in Supabase dashboard)
-- After running this script, go to Supabase Dashboard > Settings > API > and click "Refresh Schema Cache"

