-- Fix duplicate game_state rows
-- This script will keep only the most recent game_state row and delete older duplicates
-- Run this in your Supabase SQL Editor

-- First, check how many rows exist
-- SELECT COUNT(*) FROM game_state;

-- Delete all rows except the most recent one (based on updated_at)
DELETE FROM game_state
WHERE id NOT IN (
  SELECT id 
  FROM game_state 
  ORDER BY updated_at DESC 
  LIMIT 1
);

-- If you want to keep a specific row, you can also do:
-- DELETE FROM game_state WHERE id != 'your-specific-id-here';

-- Verify only one row remains
-- SELECT * FROM game_state;

