-- Verify Tables and Columns
-- Run this to check if all tables and columns exist correctly

-- Check teams table structure
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_name = 'teams'
ORDER BY ordinal_position;

-- Check if RLS is enabled
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public' 
AND tablename IN ('teams', 'team_investments', 'team_bids', 'team_won_orders', 'game_state');

-- Check policies on teams table
SELECT policyname, cmd, qual, with_check
FROM pg_policies
WHERE tablename = 'teams';

-- Test insert (should work if everything is set up correctly)
-- Uncomment the line below to test:
-- INSERT INTO teams (team_name) VALUES ('test_team') RETURNING *;

