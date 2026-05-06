-- Normalize legacy strategy profile values into canonical enums.
-- Safe to run multiple times.

-- Trim and lowercase everything first.
UPDATE teams
SET strategy_profile = lower(trim(strategy_profile))
WHERE strategy_profile IS NOT NULL
  AND strategy_profile <> lower(trim(strategy_profile));

-- Sustainability-dominant variants.
UPDATE teams
SET strategy_profile = 'sust'
WHERE strategy_profile IS NOT NULL
  AND (
    strategy_profile = 'sustainable'
    OR strategy_profile = 'sustainability'
    OR strategy_profile LIKE '%sustain%'
    OR strategy_profile LIKE '%sust%'
  );

-- Balanced variants.
UPDATE teams
SET strategy_profile = 'balanced'
WHERE strategy_profile IS NOT NULL
  AND (
    strategy_profile = 'bal'
    OR strategy_profile LIKE '%balanc%'
  );

-- Eco/economic-dominant variants.
UPDATE teams
SET strategy_profile = 'eco'
WHERE strategy_profile IS NOT NULL
  AND (
    strategy_profile LIKE '%eco%'
    OR strategy_profile LIKE '%econom%'
  );

-- Any remaining non-canonical value is set to NULL so UI can show neutral fallback
-- instead of misclassifying by evolving point totals.
UPDATE teams
SET strategy_profile = NULL
WHERE strategy_profile IS NOT NULL
  AND strategy_profile NOT IN ('eco', 'sust', 'balanced');
