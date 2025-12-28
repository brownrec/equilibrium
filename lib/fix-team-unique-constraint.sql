-- Fix team_name unique constraint to allow same name across different sessions
-- This is necessary for historical record keeping
-- Run this in your Supabase SQL Editor

-- 1. Drop the unique constraint on team_name (allows same name in different sessions)
DO $$ 
BEGIN
  -- Check if unique constraint exists and drop it
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'teams_team_name_key' 
    AND conrelid = 'teams'::regclass
  ) THEN
    ALTER TABLE teams DROP CONSTRAINT teams_team_name_key;
  END IF;
END $$;

-- 2. Create a composite unique constraint: team_name + session_name + game_mode
-- This allows same team name in different sessions but prevents duplicates within a session
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'teams_name_session_unique' 
    AND conrelid = 'teams'::regclass
  ) THEN
    -- Only create if session_name is not null (for teams in sessions)
    -- Teams without sessions can still have unique names
    CREATE UNIQUE INDEX teams_name_session_unique 
    ON teams (team_name, session_name, game_mode) 
    WHERE session_name IS NOT NULL;
  END IF;
END $$;

-- 3. Change foreign key constraints from CASCADE to RESTRICT to prevent accidental deletions
-- This preserves historical records even if someone tries to delete a team

-- For team_investments
DO $$ 
BEGIN
  -- Drop existing foreign key if it exists
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'team_investments_team_id_fkey' 
    AND conrelid = 'team_investments'::regclass
  ) THEN
    ALTER TABLE team_investments DROP CONSTRAINT team_investments_team_id_fkey;
  END IF;
  
  -- Recreate with RESTRICT instead of CASCADE
  ALTER TABLE team_investments 
  ADD CONSTRAINT team_investments_team_id_fkey 
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE RESTRICT;
END $$;

-- For team_bids
DO $$ 
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'team_bids_team_id_fkey' 
    AND conrelid = 'team_bids'::regclass
  ) THEN
    ALTER TABLE team_bids DROP CONSTRAINT team_bids_team_id_fkey;
  END IF;
  
  ALTER TABLE team_bids 
  ADD CONSTRAINT team_bids_team_id_fkey 
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE RESTRICT;
END $$;

-- For team_won_orders
DO $$ 
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'team_won_orders_team_id_fkey' 
    AND conrelid = 'team_won_orders'::regclass
  ) THEN
    ALTER TABLE team_won_orders DROP CONSTRAINT team_won_orders_team_id_fkey;
  END IF;
  
  ALTER TABLE team_won_orders 
  ADD CONSTRAINT team_won_orders_team_id_fkey 
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE RESTRICT;
END $$;

-- 4. Add comment documenting historical preservation
COMMENT ON TABLE teams IS 'Historical record of all teams across all sessions. Teams are never deleted to maintain complete game history. Same team names are allowed across different sessions.';

