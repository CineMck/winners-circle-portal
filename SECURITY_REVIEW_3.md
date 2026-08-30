# Winners Circle Portal — Security Review #3 (August 30, 2026)

Follow-up to `SECURITY_REVIEW.md` (June) and `SECURITY_REVIEW_2.md` (July 16).
Those documents are **hypotheses**. Status below is from **current repo code and SQL files**, not from the live Supabase project. Repo SQL is applied by hand; **this review cannot know whether a given file was run in the dashboard.**

---

## H1 — still live until STEP 2 is run in Supabase

**Finding (confirmed in current schema):** `supabase/schema.sql` still has

```sql
create policy "Public profiles viewable by authenticated users"
  on profiles for select to authenticated using (true);
```

No later migration in this repo drops that policy except `supabase/security_hardening_3.sql` (this change set), which is **not applied until you run it**.

Any signed-in member with the published anon key can `select *` and read every other member's `email`, `phone`, `birthday`, `address_*`, `stripe_customer_id`, `stripe_subscription_id`, `subscription_status`, `is_comped`, goals, SMS consent, and terms fields. The same dump was also in-app via `author:profiles!author_id(*)` on home / community / challenges / comments (including the **shared** home-feed cache, which used the service role and embedded full author rows for every member).

**Coordinated fix in this change set (app + SQL):**

| Piece | Where | Live? |
|---|---|---|
| App no longer joins `profiles(*)` for other members | this PR | yes, once deployed |
| Shared home cache embeds public columns only | this PR | yes, once deployed |
| `profiles_public` view (directory / feed authors) | `supabase/security_hardening_3.sql` STEP 1 | **no — you must run it** |
| Drop `using (true)`; own-row + staff SELECT | `supabase/security_hardening_3.sql` STEP 2 | **no — you must run it** |

**Deploy order (do not reverse):**

1. Run **STEP 1** of `supabase/security_hardening_3.sql` in the Supabase SQL editor (creates the view).
2. Deploy this app (Railway).
3. Run **STEP 2** of the same file (tightens RLS).

Until STEP 2 runs, H1 is still exploitable via the anon key even if the UI no longer selects `*`. Do not treat the live DB as fixed after merging this PR.

**Smoke checks after STEP 2** (as a normal member session, not the SQL editor):

```sql
select email from profiles where id <> auth.uid();   -- 0 rows
select email from profiles where id = auth.uid();    -- own email
select username from profiles_public;                -- directory
select email from profiles_public;                   -- column does not exist
```

Then click Home, a community channel, a challenge feed, comments, Messages (directory + thread), and `/profile/<other-username>`. Authors and names should still render. Admin → Members should still show emails.

---

## Review #1 (June) — current-code status

| Item | Status in current code |
|---|---|
| #1 Privilege escalation via own-profile UPDATE (`role` / `tier` / Stripe) | **SQL-only.** Trigger in `security_hardening.sql`. Unknown if live DB ran it. |
| #2 `/api/upload` unauthenticated | **Closed in code.** Auth + staff + folder allowlist. |
| #3 `/api/invite` unauthenticated | **Closed in code.** Staff-gated. Moderators can still assign paid tiers. |
| #4 Mods grant admin / change tiers / delete | **Mostly closed.** `update-member` and `delete-member` are admin-only. Invite still lets mods assign tiers. |
| #5 Agent daily-report fail-open | **Closed in code** (fail-closed). Secret is not sent to the browser (this branch). |
| #6 Storage `media` write | **Still open.** `storage_upload_policy_v2.sql`: any authenticated user can INSERT into the public `media` bucket. Size/MIME in `security_hardening.sql` is SQL-only / unknown if applied. |
| #7 Dependency vulns | **Still open.** Not re-audited in this pass as a fix. |
| #8 Public email rate limits | **Partially closed.** In-memory `src/lib/rateLimit.ts` — per replica, resets on deploy. |
| #9 Raw error messages to clients | **Still open** (e.g. Stripe checkout returns `err.message`). |

---

## Review #2 (July 16) — claimed fixed vs current code

| Item | Review #2 claim | Status in current code |
|---|---|---|
| **H1** profiles SELECT `using (true)` | Left OPEN | **Still open on live DB until STEP 2.** App half is in this PR. |
| C1 DM read via `conversation_participants` INSERT `with check (true)` | Fixed in `security_hardening_2.sql` | **SQL-only.** Original hole still in `features_migration.sql`. Unknown if live ran hardening_2. |
| C2 XP forgery via `profiles.update` | App + SQL | **App closed** (`/api/challenges/complete`). **SQL-only** for adding `xp_points` to the privilege trigger (hardening_2). Unknown if live. |
| M1 Self-verify challenge | SQL | **SQL-only** (`guard_challenge_status` in hardening_2). Unknown if live. |
| M2 Participant DELETE conversation | SQL | **SQL-only** (hardening_2). Unknown if live. |
| L1 Self-pin posts | SQL | **SQL-only** (hardening_2). Unknown if live. |
| Twilio inbound signature | Fixed in code | **Closed in code.** Fail-open if `TWILIO_AUTH_TOKEN` is unset (`valid === null` proceeds). |
| Stripe checkout `priceId` allowlist | Fixed in code | **Closed in code.** |
| Mention spam | Fixed in code | **Closed in code** (rate limit, post exists, author check, group tags staff-only). |
| Billing admin-only | Fixed in code | **Closed in code** (charge/refund/comp/subscription). |
| video-thumbnail auth | Fixed in code | **Closed in code.** |
| Security headers | Fixed | **Closed** in `next.config.ts`. |
| Cron fail-closed | Fixed in code | **Closed in code** for trials/expire, automations/run, push/event-reminders. |
| In-memory rate limiter | Left open | **Still open** (accepted limitation). |
| Public-write media bucket | Left open | **Still open.** |
| `event_rsvps` roster | Left open | **Still open.** `features_migration.sql`: SELECT `using (auth.uid() is not null)`. App only loads the viewer's own RSVPs; any member can still query the full table via the anon key. |
| Firebase client keys | Expected, check rules | **Confirmed expected.** `android/app/google-services.json` and `ios/App/App/GoogleService-Info.plist` are Firebase client config (project `winners-cirle`). **No `firestore.rules` / `storage.rules` in this repo.** Do not rotate those keys blindly. Confirm rules in Firebase Console; restrict the Browser keys in Google Cloud Console (project `497829319227`) to the Android package / iOS bundle. |

---

## Also still true (not in #1/#2, not patched here)

- **`POST /api/wentworth/register` is public** and can create/upgrade `tier=elite`, `is_comped=true`. Comment in code says this is intentional. Repo is public.
- **Course/channel paywall is UI-only.** RLS lets any authenticated user read published courses/lessons/`video_url` and channel posts. This branch strips gated media from the course RSC payload; it does not close direct PostgREST reads.
- **`/api/mastermind/register`** is an intentional public 30-day Core trial (rate limited).
