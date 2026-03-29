-- Fix Supabase Security Advisor alerts
-- Run in Supabase SQL Editor.
--
-- Targets:
-- 1) RLS Disabled in Public (investments, bids, orders)
-- 2) Security Definer View (teams_by_session, team_history)

BEGIN;

-- =========================================================
-- 1) Enable RLS on exposed public tables
-- =========================================================
ALTER TABLE IF EXISTS public.investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.orders ENABLE ROW LEVEL SECURITY;

-- Optional hardening: enforce RLS even for table owner role.
-- Uncomment if you want strict enforcement:
-- ALTER TABLE IF EXISTS public.investments FORCE ROW LEVEL SECURITY;
-- ALTER TABLE IF EXISTS public.bids FORCE ROW LEVEL SECURITY;
-- ALTER TABLE IF EXISTS public.orders FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------
-- Policies for investments/orders: public read, no public writes
-- ---------------------------------------------------------
DROP POLICY IF EXISTS "public_read_investments" ON public.investments;
CREATE POLICY "public_read_investments"
ON public.investments
FOR SELECT
USING (true);

DROP POLICY IF EXISTS "public_read_orders" ON public.orders;
CREATE POLICY "public_read_orders"
ON public.orders
FOR SELECT
USING (true);

-- ---------------------------------------------------------
-- Policies for bids: deny by default (no policy = deny)
-- If you need client-side reads later, add a strict SELECT policy.
-- ---------------------------------------------------------
DROP POLICY IF EXISTS "public_read_bids" ON public.bids;
DROP POLICY IF EXISTS "allow_all_bids" ON public.bids;

-- =========================================================
-- 2) Convert risky SECURITY DEFINER view behavior
--    to SECURITY INVOKER
-- =========================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'teams_by_session'
      AND c.relkind = 'v'
  ) THEN
    EXECUTE 'ALTER VIEW public.teams_by_session SET (security_invoker = true)';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'team_history'
      AND c.relkind = 'v'
  ) THEN
    EXECUTE 'ALTER VIEW public.team_history SET (security_invoker = true)';
  END IF;
END $$;

COMMIT;

-- =========================================================
-- Verification helpers
-- =========================================================
-- 1) Check RLS status
-- SELECT tablename, rowsecurity
-- FROM pg_tables
-- WHERE schemaname = 'public'
--   AND tablename IN ('investments', 'bids', 'orders');
--
-- 2) Check view reloptions for security_invoker=true
-- SELECT c.relname, c.reloptions
-- FROM pg_class c
-- JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'public'
--   AND c.relkind = 'v'
--   AND c.relname IN ('teams_by_session', 'team_history');
--
-- 3) Check table policies
-- SELECT schemaname, tablename, policyname, cmd
-- FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename IN ('investments', 'bids', 'orders')
-- ORDER BY tablename, policyname;
