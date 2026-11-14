-- Close table access for visitors who are not signed in.
--
-- Migration 003 ("public access for dev") opened every table to the `public`
-- role, which includes `anon`: anyone holding the publishable key shipped in
-- the browser bundle could read and change data without logging in.
--
-- This migration keeps every existing policy but restricts it to signed-in
-- users (`authenticated`). The service-role key still bypasses RLS.
--
-- BEFORE RUNNING: run `node scripts/check_service_key.js` and make sure it
-- reports the server key as working. Server routes that use the admin client
-- stop working after this migration if that key is missing or wrong.
--
-- NOT covered here: any signed-in user (including staff accounts) can still
-- write to these tables directly. Per-role policies are a separate step.

-- 1. Preview: current policies and RLS state
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relname;

-- 2. Apply
BEGIN;

DO $$
DECLARE
  r record;
BEGIN
  -- Every table gets RLS. A table with no policy at all gets one that keeps
  -- it usable for signed-in users (otherwise enabling RLS would lock it).
  FOR r IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.relname);

    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = r.relname
    ) THEN
      EXECUTE format(
        'CREATE POLICY "Authenticated full access" ON public.%I
           FOR ALL TO authenticated USING (true) WITH CHECK (true)',
        r.relname
      );
    END IF;
  END LOOP;

  -- Policies granted to everyone (public) or to anon become signed-in only.
  FOR r IN
    SELECT tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND roles && ARRAY['public', 'anon']::name[]
  LOOP
    EXECUTE format(
      'ALTER POLICY %I ON public.%I TO authenticated',
      r.policyname, r.tablename
    );
  END LOOP;
END $$;

COMMIT;

-- 3. Verify: no row should list public or anon
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- To undo for a single policy:
--   ALTER POLICY "<policy name>" ON public.<table> TO public;
