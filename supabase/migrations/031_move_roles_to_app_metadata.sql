-- Copy each account's role from user-editable metadata (raw_user_meta_data)
-- into server-only metadata (raw_app_meta_data), which middleware.ts trusts.
--
-- Run step 1 first and check that every row shows the role you expect:
-- a role a user changed on their own account would otherwise be made permanent.

-- 1. Preview
SELECT
  email,
  raw_user_meta_data->>'role' AS user_role,
  raw_app_meta_data->>'role'  AS app_role
FROM auth.users
ORDER BY user_role NULLS FIRST, email;

-- 2. Copy the role for accounts that do not have a server-side role yet
UPDATE auth.users
SET raw_app_meta_data =
  coalesce(raw_app_meta_data, '{}'::jsonb)
  || jsonb_build_object('role', raw_user_meta_data->>'role')
WHERE raw_user_meta_data->>'role' IS NOT NULL
  AND raw_app_meta_data->>'role' IS NULL;
