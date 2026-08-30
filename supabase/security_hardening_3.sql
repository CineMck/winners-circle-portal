-- ============================================================
-- Security hardening #3 — H1 profile PII (August 2026 review).
--
-- This file does NOT change the live database until YOU run it in the
-- Supabase SQL editor. Repo SQL ≠ live DB.
--
-- Run as TWO steps around the app deploy so feeds do not break:
--
--   STEP 1  (now)     create profiles_public + is_staff()
--   deploy            the app commit that reads profiles_public
--   STEP 2  (after)   tighten profiles SELECT (drop using (true))
--
-- Safe to re-run (idempotent). Do not skip STEP 2 — STEP 1 alone does
-- not close H1. Anyone with the anon key can still `select * from profiles`.
-- ============================================================


-- ════════════════════════════════════════════════════════════
-- STEP 1 — public directory view
-- Run this first. Feeds keep working because the open SELECT policy
-- is still in place. The new app code can then read profiles_public.
-- ════════════════════════════════════════════════════════════

-- security_invoker = false → runs as the view owner and does not apply
-- the (soon tighter) profiles SELECT policy, so members can still see
-- each other's names/avatars/tiers. Sensitive columns are not in the view.
create or replace view public.profiles_public
with (security_invoker = false)
as
select
  id,
  full_name,
  username,
  avatar_url,
  bio,
  tier,
  role,
  xp_points,
  created_at
from public.profiles;

revoke all on public.profiles_public from public, anon;
grant select on public.profiles_public to authenticated;
grant select on public.profiles_public to service_role;

comment on view public.profiles_public is
  'Directory / feed author projection. No email, phone, birthday, address, Stripe ids, or goals.';

-- Staff helper (avoids RLS recursion when checking role)
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'moderator')
  );
$$;

revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to authenticated, service_role;


-- ════════════════════════════════════════════════════════════
-- STEP 2 — replace the open SELECT policy
-- Run AFTER the app that reads profiles_public is deployed.
-- Was: using (true) → any member could `select email, phone, stripe_customer_id`.
-- ════════════════════════════════════════════════════════════

drop policy if exists "Public profiles viewable by authenticated users" on public.profiles;
drop policy if exists "Users can read own full profile" on public.profiles;
drop policy if exists "Staff can read all profiles" on public.profiles;

create policy "Users can read own full profile"
  on public.profiles for select to authenticated
  using (auth.uid() = id);

-- Admin UI pages that use the user-scoped client (not service role)
-- still need the full roster including email/phone.
create policy "Staff can read all profiles"
  on public.profiles for select to authenticated
  using (public.is_staff());

-- Verify as a normal member (not in this service-role editor):
--   select email from profiles where id <> auth.uid();          → 0 rows / denied
--   select email from profiles where id = auth.uid();           → own email
--   select username from profiles_public;                       → full directory
--   select email from profiles_public;                          → column does not exist
