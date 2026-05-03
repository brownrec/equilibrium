-- Supabase Database Schema for Multiplayer Game
-- Run this SQL in your Supabase SQL Editor

-- Teams table: Stores all team information
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_name TEXT UNIQUE NOT NULL,
  team_log_id TEXT,
  strategy_profile TEXT CHECK (strategy_profile IN ('eco', 'sust', 'balanced')),
  credits NUMERIC(10, 2) DEFAULT 20.0,
  eco_points INTEGER DEFAULT 0,
  env_points INTEGER DEFAULT 0,
  soc_points INTEGER DEFAULT 0,
  current_round INTEGER DEFAULT 1,
  game_mode TEXT DEFAULT 'executive',
  consecutive_rounds_without_progress INTEGER DEFAULT 0,
  is_bankrupt BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Team investments: Tracks which investments each team has purchased
CREATE TABLE IF NOT EXISTS team_investments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  investment_id TEXT NOT NULL,
  purchased_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(team_id, investment_id)
);

-- Team bids: Stores bids submitted by teams for each round
CREATE TABLE IF NOT EXISTS team_bids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL,
  round INTEGER NOT NULL,
  bid_amount NUMERIC(10, 2) NOT NULL,
  submitted_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(team_id, order_id, round)
);

-- Team won orders: Tracks which orders each team won
CREATE TABLE IF NOT EXISTS team_won_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL,
  round INTEGER NOT NULL,
  revenue NUMERIC(10, 2) NOT NULL,
  won_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(team_id, order_id, round)
);

-- Game state: Tracks overall game state (round, phase, etc.)
CREATE TABLE IF NOT EXISTS game_state (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  current_round INTEGER DEFAULT 1,
  game_phase TEXT DEFAULT 'lobby', -- 'lobby', 'investing', 'bidding', 'ended'
  round_ended BOOLEAN DEFAULT false,
  round_start_time TIMESTAMP WITH TIME ZONE,
  round_duration_seconds INTEGER DEFAULT 240,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(id)
);

-- Insert initial game state
INSERT INTO game_state (id, current_round, game_phase, round_ended)
VALUES (gen_random_uuid(), 1, 'lobby', false)
ON CONFLICT (id) DO NOTHING;

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_team_investments_team_id ON team_investments(team_id);
CREATE INDEX IF NOT EXISTS idx_team_bids_team_id ON team_bids(team_id);
CREATE INDEX IF NOT EXISTS idx_team_bids_round ON team_bids(round);
CREATE INDEX IF NOT EXISTS idx_team_won_orders_team_id ON team_won_orders(team_id);
CREATE INDEX IF NOT EXISTS idx_team_won_orders_round ON team_won_orders(round);
CREATE UNIQUE INDEX IF NOT EXISTS teams_team_log_id_unique_idx ON teams(LOWER(team_log_id));
CREATE INDEX IF NOT EXISTS teams_team_log_id_idx ON teams(team_log_id);

-- Enable Row Level Security (RLS)
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_won_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE game_state ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist, then create new ones
DROP POLICY IF EXISTS "Allow all operations on teams" ON teams;
DROP POLICY IF EXISTS "Allow all operations on team_investments" ON team_investments;
DROP POLICY IF EXISTS "Allow all operations on team_bids" ON team_bids;
DROP POLICY IF EXISTS "Allow all operations on team_won_orders" ON team_won_orders;
DROP POLICY IF EXISTS "Allow all operations on game_state" ON game_state;

-- Policies: Allow all operations for now (adjust based on your auth needs)
CREATE POLICY "Allow all operations on teams" ON teams
  FOR ALL USING (true) WITH CHECK (true);

CREATE POLICY "Allow all operations on team_investments" ON team_investments
  FOR ALL USING (true) WITH CHECK (true);

CREATE POLICY "Allow all operations on team_bids" ON team_bids
  FOR ALL USING (true) WITH CHECK (true);

CREATE POLICY "Allow all operations on team_won_orders" ON team_won_orders
  FOR ALL USING (true) WITH CHECK (true);

CREATE POLICY "Allow all operations on game_state" ON game_state
  FOR ALL USING (true) WITH CHECK (true);

