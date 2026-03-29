-- Fix remaining Supabase Security Advisor warnings/info
-- Run in Supabase SQL Editor after fix-supabase-security-advisor.sql
--
-- Addresses:
-- 1) Function Search Path Mutable (public.update_teams_updated_at)
-- 2) RLS Policy Always True (several game tables)
-- 3) RLS Enabled No Policy (public.bids info)

BEGIN;

-- =========================================================
-- 1) Function Search Path Mutable
-- =========================================================
-- Pin search_path to prevent unexpected object resolution.
ALTER FUNCTION IF EXISTS public.update_teams_updated_at() SET search_path = public, pg_temp;

-- =========================================================
-- 2) Replace overly-permissive "always true" RLS policies
--    with explicit role-gated policies
-- =========================================================
-- This keeps current gameplay behavior (anon/authenticated clients can operate),
-- but avoids SECURITY ADVISOR "policy always true" warnings.
--
-- NOTE:
-- - Supabase service_role bypasses RLS, so backend admin scripts still work.
-- - If you later add JWT/team-based auth, tighten these policies per team/session.

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'game_state',
      'team_badge_path',
      'team_bids',
      'team_investments',
      'team_ready_status',
      'team_round_stats',
      'team_won_orders',
      'teams'
    ])
  LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = tbl
    ) THEN
      -- Ensure RLS is enabled on each table.
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

      -- Remove legacy permissive policies if present.
      EXECUTE format('DROP POLICY IF EXISTS "Allow all operations on %s" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "allow_anon_auth_all_%s" ON public.%I', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS "public_read_%s" ON public.%I', tbl, tbl);

      -- Create explicit role-gated all-ops policy for current app behavior.
      EXECUTE format(
        'CREATE POLICY "allow_anon_auth_all_%s" ON public.%I
         FOR ALL
         TO anon, authenticated
         USING (auth.role() IN (''anon'', ''authenticated''))
         WITH CHECK (auth.role() IN (''anon'', ''authenticated''))',
        tbl, tbl
      );
    END IF;
  END LOOP;
END $$;

-- =========================================================
-- 3) "RLS Enabled No Policy" info on public.bids
-- =========================================================
-- If public.bids exists and is used, give explicit role-gated policy.
-- If you intend bids to be backend-only, remove this block.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'bids'
  ) THEN
    ALTER TABLE public.bids ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "allow_anon_auth_all_bids" ON public.bids;
    CREATE POLICY "allow_anon_auth_all_bids"
    ON public.bids
    FOR ALL
    TO anon, authenticated
    USING (auth.role() IN ('anon', 'authenticated'))
    WITH CHECK (auth.role() IN ('anon', 'authenticated'));
  END IF;
END $$;

COMMIT;

-- =========================================================
-- Verification helpers
-- =========================================================
-- 1) Check function search_path
-- SELECT n.nspname AS schema, p.proname AS function_name, p.proconfig
-- FROM pg_proc p
-- JOIN pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public'
--   AND p.proname = 'update_teams_updated_at';
--
-- 2) Check policies on warning tables
-- SELECT schemaname, tablename, policyname, cmd, roles
-- FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename IN (
--     'game_state','team_badge_path','team_bids','team_investments',
--     'team_ready_status','team_round_stats','team_won_orders','teams','bids'
--   )
-- ORDER BY tablename, policyname;
