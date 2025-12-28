-- Add table for tracking collective action contributions (Scenario 2a)
-- Run this in your Supabase SQL Editor

CREATE TABLE IF NOT EXISTS scenario_contributions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL,
  round INTEGER NOT NULL,
  contribution_amount INTEGER NOT NULL CHECK (contribution_amount > 0),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(team_id, scenario_id, round)
);

-- Enable RLS
ALTER TABLE scenario_contributions ENABLE ROW LEVEL SECURITY;

-- Policy: Teams can insert their own contributions
CREATE POLICY "Teams can insert their own contributions"
  ON scenario_contributions
  FOR INSERT
  WITH CHECK (auth.uid()::text = team_id::text OR true); -- Allow all for now

-- Policy: Teams can view all contributions (to see progress)
CREATE POLICY "Teams can view all contributions"
  ON scenario_contributions
  FOR SELECT
  USING (true);

-- Policy: Teams can update their own contributions
CREATE POLICY "Teams can update their own contributions"
  ON scenario_contributions
  FOR UPDATE
  USING (auth.uid()::text = team_id::text OR true); -- Allow all for now

