-- Add table for tracking when teams are ready to end the round
-- Run this in your Supabase SQL Editor

CREATE TABLE IF NOT EXISTS team_ready_status (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  round INTEGER NOT NULL,
  is_ready BOOLEAN DEFAULT false,
  ready_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(team_id, round)
);

-- Enable RLS
ALTER TABLE team_ready_status ENABLE ROW LEVEL SECURITY;

-- Policy: Teams can update their own ready status
CREATE POLICY "Teams can update their own ready status"
  ON team_ready_status
  FOR ALL
  USING (true) WITH CHECK (true); -- Allow all for now

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_team_ready_status_round ON team_ready_status(round);
CREATE INDEX IF NOT EXISTS idx_team_ready_status_team_id ON team_ready_status(team_id);

