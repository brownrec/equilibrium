-- Fix Database: Add missing columns if they don't exist
-- Run this in your Supabase SQL Editor if you get column errors

-- Add current_round column to teams if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'current_round'
  ) THEN
    ALTER TABLE teams ADD COLUMN current_round INTEGER DEFAULT 1;
  END IF;
END $$;

-- Ensure all required columns exist in teams table
DO $$ 
BEGIN
  -- Add credits if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'credits'
  ) THEN
    ALTER TABLE teams ADD COLUMN credits NUMERIC(10, 2) DEFAULT 20.0;
  END IF;
  
  -- Add eco_points if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'eco_points'
  ) THEN
    ALTER TABLE teams ADD COLUMN eco_points INTEGER DEFAULT 0;
  END IF;
  
  -- Add env_points if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'env_points'
  ) THEN
    ALTER TABLE teams ADD COLUMN env_points INTEGER DEFAULT 0;
  END IF;
  
  -- Add soc_points if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'soc_points'
  ) THEN
    ALTER TABLE teams ADD COLUMN soc_points INTEGER DEFAULT 0;
  END IF;
  
  -- Add created_at if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'created_at'
  ) THEN
    ALTER TABLE teams ADD COLUMN created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
  END IF;
  
  -- Add updated_at if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE teams ADD COLUMN updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
  END IF;
  
  -- Add game_mode if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'game_mode'
  ) THEN
    ALTER TABLE teams ADD COLUMN game_mode TEXT DEFAULT 'executive';
  END IF;

  -- Add strategy_profile if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'teams' AND column_name = 'strategy_profile'
  ) THEN
    ALTER TABLE teams ADD COLUMN strategy_profile TEXT;
  END IF;
  
  -- Add consecutive_rounds_without_progress if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'consecutive_rounds_without_progress'
  ) THEN
    ALTER TABLE teams ADD COLUMN consecutive_rounds_without_progress INTEGER DEFAULT 0;
  END IF;
  
  -- Add is_bankrupt if missing
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'is_bankrupt'
  ) THEN
    ALTER TABLE teams ADD COLUMN is_bankrupt BOOLEAN DEFAULT false;
  END IF;
END $$;

-- Ensure strategy profile values are constrained when column exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_name = 'teams' AND column_name = 'strategy_profile'
  ) THEN
    ALTER TABLE teams
      DROP CONSTRAINT IF EXISTS teams_strategy_profile_check;
    ALTER TABLE teams
      ADD CONSTRAINT teams_strategy_profile_check
      CHECK (strategy_profile IN ('eco', 'sust', 'balanced') OR strategy_profile IS NULL);
  END IF;
END $$;

