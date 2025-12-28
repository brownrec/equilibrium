-- Add table to track team stats per round for debrief analysis
-- Run this in your Supabase SQL Editor

CREATE TABLE IF NOT EXISTS team_round_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  round INTEGER NOT NULL,
  credits NUMERIC(10, 2) NOT NULL,
  eco_points INTEGER NOT NULL,
  env_points INTEGER NOT NULL,
  soc_points INTEGER NOT NULL,
  orders_won INTEGER DEFAULT 0,
  recorded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(team_id, round)
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_team_round_stats_team_id ON team_round_stats(team_id);
CREATE INDEX IF NOT EXISTS idx_team_round_stats_round ON team_round_stats(round);
CREATE INDEX IF NOT EXISTS idx_team_round_stats_team_round ON team_round_stats(team_id, round);

-- Enable Row Level Security (RLS)
ALTER TABLE team_round_stats ENABLE ROW LEVEL SECURITY;

-- Drop existing policy if it exists, then create new one
DROP POLICY IF EXISTS "Allow all operations on team_round_stats" ON team_round_stats;

-- Policy: Allow all operations for now (adjust based on your auth needs)
CREATE POLICY "Allow all operations on team_round_stats" ON team_round_stats
  FOR ALL USING (true) WITH CHECK (true);

