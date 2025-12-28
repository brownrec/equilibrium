-- Add table for tracking badge path opt-ins and greenwashing penalties (Scenario 3)
-- Run this in your Supabase SQL Editor

CREATE TABLE IF NOT EXISTS team_badge_path (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  opted_in BOOLEAN DEFAULT FALSE,
  group_type TEXT, -- 'threatening' or 'incentivizing'
  greenwashing_penalized BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(team_id)
);

-- Enable Row Level Security (RLS)
ALTER TABLE team_badge_path ENABLE ROW LEVEL SECURITY;

-- Drop existing policy if it exists, then create new one
DROP POLICY IF EXISTS "Allow all operations on team_badge_path" ON team_badge_path;

-- Policy: Allow all operations for now
CREATE POLICY "Allow all operations on team_badge_path" ON team_badge_path
  FOR ALL USING (true) WITH CHECK (true);

