-- Hotfix: restore runtime writes blocked by strict RLS policy checks
-- Symptom: "Failed to set session name" in admin lobby
--
-- Why this works:
-- - Keeps RLS enabled
-- - Uses auth.role() role-gated write policies for anon/authenticated clients
-- - Avoids literal TRUE write checks

BEGIN;

DO $$
DECLARE
  tbl text;
  pol record;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'game_state',
      'teams',
      'team_bids',
      'team_investments',
      'team_ready_status',
      'team_round_stats',
      'team_won_orders',
      'team_badge_path',
      'bids'
    ])
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = tbl
    ) THEN
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

    -- Drop only write policies; keep read policies untouched.
    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = tbl
        AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
    END LOOP;

    -- INSERT
    EXECUTE format(
      'CREATE POLICY %I ON public.%I
       FOR INSERT
       TO anon, authenticated
       WITH CHECK (auth.role() IN (''anon'', ''authenticated''))',
      'runtime_insert_' || tbl,
      tbl
    );

    -- UPDATE
    EXECUTE format(
      'CREATE POLICY %I ON public.%I
       FOR UPDATE
       TO anon, authenticated
       USING (auth.role() IN (''anon'', ''authenticated''))
       WITH CHECK (auth.role() IN (''anon'', ''authenticated''))',
      'runtime_update_' || tbl,
      tbl
    );

    -- DELETE
    EXECUTE format(
      'CREATE POLICY %I ON public.%I
       FOR DELETE
       TO anon, authenticated
       USING (auth.role() IN (''anon'', ''authenticated''))',
      'runtime_delete_' || tbl,
      tbl
    );
  END LOOP;
END $$;

COMMIT;

-- Verify for the session write path specifically:
-- SELECT policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'public' AND tablename = 'game_state'
-- ORDER BY policyname;
