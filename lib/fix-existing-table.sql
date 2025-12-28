-- Fix existing teams table structure
-- Run this if your teams table has wrong column names

-- First, drop the existing teams table (WARNING: This deletes all data!)
-- Uncomment the line below if you want to start fresh:
-- DROP TABLE IF EXISTS teams CASCADE;

-- OR, if you want to keep data, rename and migrate:
-- Step 1: Rename old columns if they exist
DO $$ 
BEGIN
  -- Rename 'name' to 'team_name' if it exists
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'name'
  ) THEN
    ALTER TABLE teams RENAME COLUMN name TO team_name;
  END IF;
END $$;

-- Step 2: Add missing columns
DO $$ 
BEGIN
  -- Add team_name if it doesn't exist (in case name column didn't exist either)
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'team_name'
  ) THEN
    ALTER TABLE teams ADD COLUMN team_name TEXT;
  END IF;
  
  -- Make team_name unique and not null
  ALTER TABLE teams ALTER COLUMN team_name SET NOT NULL;
  -- Note: If there are duplicate names, this will fail. Fix duplicates first.
  
  -- Add missing columns
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'eco_points'
  ) THEN
    ALTER TABLE teams ADD COLUMN eco_points INTEGER DEFAULT 0;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'env_points'
  ) THEN
    ALTER TABLE teams ADD COLUMN env_points INTEGER DEFAULT 0;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'soc_points'
  ) THEN
    ALTER TABLE teams ADD COLUMN soc_points INTEGER DEFAULT 0;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'current_round'
  ) THEN
    ALTER TABLE teams ADD COLUMN current_round INTEGER DEFAULT 1;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'created_at'
  ) THEN
    ALTER TABLE teams ADD COLUMN created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' AND column_name = 'updated_at'
  ) THEN
    ALTER TABLE teams ADD COLUMN updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();
  END IF;
END $$;

-- Step 3: Fix credits type if needed (change from int4 to numeric)
DO $$ 
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'teams' 
    AND column_name = 'credits' 
    AND data_type = 'integer'
  ) THEN
    ALTER TABLE teams ALTER COLUMN credits TYPE NUMERIC(10, 2);
    ALTER TABLE teams ALTER COLUMN credits SET DEFAULT 20.0;
  END IF;
END $$;

-- Step 4: Add unique constraint on team_name if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'teams_team_name_key'
  ) THEN
    ALTER TABLE teams ADD CONSTRAINT teams_team_name_key UNIQUE (team_name);
  END IF;
END $$;

