-- ============================================================================
-- ESMS: Update Authentication Menu (Auth Users) for Staff Members
-- ============================================================================
-- Purpose:
-- 1. Updates auth emails for members with Arabic display names to match current public.staff emails.
-- 2. Preserves all accounts with English display names or empty display names untouched.
-- 3. Synchronizes auth.identities (updating identity_data so the generated email column auto-updates).
--
-- Instructions:
-- Paste this script into your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/chauqwnfzjskbucoppwb/sql/new
-- and click 'RUN'.
-- ============================================================================

-- 1. Preview changes before applying:
SELECT 
    u.id AS user_id,
    u.raw_user_meta_data->>'name' AS arabic_display_name,
    u.email AS current_auth_email,
    lower(trim(s.email)) AS target_staff_email,
    CASE 
        WHEN lower(trim(u.email)) = lower(trim(s.email)) THEN 'Already Up to Date'
        ELSE 'Will Be Updated'
    END AS status
FROM auth.users u
JOIN public.staff s ON (
    (u.raw_user_meta_data->>'staff_id' IS NOT NULL AND u.raw_user_meta_data->>'staff_id' = s.id::text)
    OR
    (
        trim(regexp_replace(regexp_replace(u.raw_user_meta_data->>'name', '^د\s*[\/\-.]\s*', ''), '\s+', ' ', 'g')) =
        trim(regexp_replace(regexp_replace(s.name, '^د\s*[\/\-.]\s*', ''), '\s+', ' ', 'g'))
    )
)
WHERE 
    -- Strictly only Arabic display names:
    (u.raw_user_meta_data->>'name') ~ '[\u0600-\u06FF]'
    AND s.email IS NOT NULL AND trim(s.email) <> ''
ORDER BY status DESC, arabic_display_name;

-- 2. Execute update on auth.users:
UPDATE auth.users u
SET 
  email = lower(trim(s.email)),
  raw_user_meta_data = jsonb_set(
    jsonb_set(coalesce(u.raw_user_meta_data, '{}'::jsonb), '{email}', to_jsonb(lower(trim(s.email)))),
    '{staff_id}', to_jsonb(s.id::text)
  ),
  updated_at = now()
FROM public.staff s
WHERE 
  (
    (u.raw_user_meta_data->>'staff_id' IS NOT NULL AND u.raw_user_meta_data->>'staff_id' = s.id::text)
    OR
    (
        trim(regexp_replace(regexp_replace(u.raw_user_meta_data->>'name', '^د\s*[\/\-.]\s*', ''), '\s+', ' ', 'g')) =
        trim(regexp_replace(regexp_replace(s.name, '^د\s*[\/\-.]\s*', ''), '\s+', ' ', 'g'))
    )
  )
  AND (u.raw_user_meta_data->>'name') ~ '[\u0600-\u06FF]'
  AND s.email IS NOT NULL AND trim(s.email) <> ''
  AND lower(trim(u.email)) IS DISTINCT FROM lower(trim(s.email));

-- 3. Synchronize auth.identities:
-- NOTE: In Supabase, auth.identities.email is a GENERATED ALWAYS column derived from identity_data->>'email'.
-- Updating identity_data automatically recalculates email.
UPDATE auth.identities i
SET 
  provider_id = CASE 
    WHEN i.provider_id = i.user_id::text THEN i.provider_id 
    ELSE lower(trim(u.email)) 
  END,
  identity_data = jsonb_set(i.identity_data, '{email}', to_jsonb(lower(trim(u.email)))),
  updated_at = now()
FROM auth.users u
WHERE 
  i.user_id = u.id
  AND (u.raw_user_meta_data->>'name') ~ '[\u0600-\u06FF]'
  AND lower(trim(coalesce(i.identity_data->>'email', ''))) IS DISTINCT FROM lower(trim(u.email));

-- 4. Verify unchanged accounts (English display names and empty display names):
SELECT 
    id,
    email,
    raw_user_meta_data->>'name' AS display_name,
    'Untouched (English or Empty Name)' AS status
FROM auth.users
WHERE 
    raw_user_meta_data->>'name' IS NULL 
    OR (raw_user_meta_data->>'name') !~ '[\u0600-\u06FF]';
