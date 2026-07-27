-- ============================================================
-- Free Mastermind funnel (/mastermind) — 30-day Core trial, no card.
-- Run once in the Supabase SQL editor BEFORE deploying the funnel code.
-- Safe to re-run.
-- ============================================================

-- No-card trial tracking on profiles. A funnel registrant gets:
--   tier = 'core', subscription_status = 'trial', trial_expires_at = now()+30d
-- The cron route /api/trials/expire downgrades expired trials to 'free'
-- (subscription_status 'trial_expired') and emails an upgrade prompt.
-- Members who upgrade to a paid plan get subscription_status overwritten by
-- the Stripe webhook, which takes them out of the trial queries entirely.
alter table profiles
  add column if not exists trial_expires_at timestamptz,
  add column if not exists trial_reminder_sent_at timestamptz;

create index if not exists profiles_trial_idx
  on profiles(subscription_status, trial_expires_at)
  where subscription_status in ('trial');

-- Funnel lead log — one row per /mastermind registration (the profile is the
-- real member record; this table preserves lead source + UTM data for ROI
-- reporting even if the account is later deleted).
create table if not exists mastermind_registrations (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid references profiles(id) on delete set null,
  first_name        text not null,
  last_name         text not null default '',
  email             text not null,
  phone             text,
  sms_consent       boolean not null default false,
  utm_source        text,
  utm_medium        text,
  utm_campaign      text,
  utm_content       text,
  unsubscribed      boolean not null default false,
  unsubscribe_token uuid not null default gen_random_uuid(),
  created_at        timestamptz not null default now()
);

alter table mastermind_registrations enable row level security;
drop policy if exists "admins_manage_mm_registrations" on mastermind_registrations;
create policy "admins_manage_mm_registrations" on mastermind_registrations for all
  using (exists (select 1 from profiles where id = auth.uid() and role in ('admin','moderator')));

create index if not exists mm_reg_email_idx on mastermind_registrations(email);
create index if not exists mm_reg_created_idx on mastermind_registrations(created_at);

-- Optional drip sequence slot for funnel registrants (build steps in
-- /admin/automations). Inert until steps are added and it's activated.
insert into email_sequences (name, trigger, is_active)
select 'Mastermind Funnel Nurture', 'mastermind_signup', false
where not exists (select 1 from email_sequences where trigger = 'mastermind_signup');
