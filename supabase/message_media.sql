-- Video (and future image) attachments on direct messages.
-- Run once in the Supabase SQL editor BEFORE deploying the message-video code.
-- Safe to re-run.

alter table messages
  add column if not exists media_url text,
  add column if not exists media_type text;

-- Make PostgREST pick up the new columns immediately (lesson learned from the
-- profiles.sms_consent incident: a missing/stale schema cache fails writes).
notify pgrst, 'reload schema';
