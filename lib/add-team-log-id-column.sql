-- Add historical team log id column (Alpha, Alpha2, Alpha3...) across sessions.
-- Run this in Supabase SQL Editor once.

ALTER TABLE teams
ADD COLUMN IF NOT EXISTS team_log_id TEXT;

-- Backfill existing rows in creation order per base team name.
WITH ranked AS (
  SELECT
    id,
    team_name,
    ROW_NUMBER() OVER (
      PARTITION BY LOWER(TRIM(team_name))
      ORDER BY created_at ASC, id ASC
    ) AS rn
  FROM teams
)
UPDATE teams t
SET team_log_id = CASE
  WHEN ranked.rn = 1 THEN t.team_name
  ELSE t.team_name || ranked.rn::TEXT
END
FROM ranked
WHERE t.id = ranked.id
  AND (t.team_log_id IS NULL OR LENGTH(TRIM(t.team_log_id)) = 0);

-- Enforce uniqueness for log id (case-insensitive).
CREATE UNIQUE INDEX IF NOT EXISTS teams_team_log_id_unique_idx
ON teams (LOWER(team_log_id));

-- Helpful index for quick lookups.
CREATE INDEX IF NOT EXISTS teams_team_log_id_idx
ON teams (team_log_id);

