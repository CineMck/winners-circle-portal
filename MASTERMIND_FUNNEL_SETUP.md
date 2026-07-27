# Mastermind Funnel Setup (/mastermind — FB/IG ads → 30-day free Core trial)

The paid-ads funnel for new realtors:

**Ad → `/mastermind` (landing) → registration (no card) → `/mastermind/watch`
(pre-recorded webinar + slide deck PDF) → 30 days of free Core membership →
reminder + downgrade emails at day 27/30.**

## What was added

| File | Purpose |
|---|---|
| `src/app/mastermind/*` | Landing page (scoped CSS class `.mmlp`) |
| `src/app/mastermind/watch/*` | Delivery page: video + slides + CTAs (noindex) |
| `src/app/api/mastermind/register/route.ts` | Creates account, grants trial, logs lead + UTM, Meta Lead (Pixel+CAPI dedup), drip enrollment, welcome email |
| `src/app/api/trials/expire/route.ts` | Cron: "3 days left" reminder + day-30 downgrade to `free` |
| `supabase/mastermind_funnel.sql` | `profiles.trial_expires_at` / `trial_reminder_sent_at`, `mastermind_registrations` lead table, inactive `mastermind_signup` drip slot |
| `public/mastermind-slides.pdf` | The "Be Seen, Be Heard, Be Relational" deck |
| `src/middleware.ts` | `/mastermind*`, `/api/mastermind/register`, `/api/trials/expire` added to public routes |

## Deploy checklist (in order)

1. **Database:** run `supabase/mastermind_funnel.sql` in the Supabase SQL editor
   (BEFORE pushing the code — the register route writes the new columns/table).
2. **Video:** the unlisted Vimeo recording is baked in as the default
   (`https://vimeo.com/1213411152/28d6a37def` in
   `src/app/mastermind/watch/page.tsx`). To swap it later without a code
   change, set on Railway:
   ```
   NEXT_PUBLIC_MASTERMIND_VIDEO_URL=<Vimeo / YouTube / Mux .m3u8 / direct .mp4 URL>
   ```
   Vimeo tip: on the video's Advanced settings, set "Where can this be
   embedded?" to allow winnerscircleportal.com (or "Anywhere"), or the player
   will refuse to load on the site.
3. **Trial cron:** schedule (every few hours is fine, daily minimum):
   ```
   POST https://winnerscircleportal.com/api/trials/expire
   Header: x-cron-secret: $CRON_SECRET
   ```
   Same `CRON_SECRET` already used by `/api/automations/run`.
4. **Push:** `git push origin main` (Railway auto-deploys).
5. **Verify:** register a test email on `/mastermind` →
   - lands on `/mastermind/watch?registered=1`, PDF downloads
   - welcome email arrives (watch link + activation link)
   - profile shows tier `core`, status `trial`, `trial_expires_at` ≈ +30 days
   - Meta Events Manager Test Events shows ONE Lead (browser+server deduped)
   - hit the cron route with the secret → `{ ok: true, reminded: 0, expired: 0 }`

## How the trial works (no card)

- Register → `tier='core'`, `subscription_status='trial'`,
  `trial_expires_at=+30d`. No Stripe object exists, so nothing can auto-bill.
- Upgrading mid-trial via Stripe checkout overwrites `subscription_status`
  (webhook), which removes them from all trial queries automatically.
- Cron: `trial` + expires within 3 days + not yet reminded → reminder email;
  `trial` + past expiry → `tier='free'`, `subscription_status='trial_expired'`
  + final upgrade email. Existing paid members who register just get the
  training (never downgraded, trial not applied).
- Re-registration is idempotent: an active trialist keeps their original expiry.

## Ads side (Meta)

- Optimize the campaign for the **Lead** event (same as `/real-estate`), pixel
  `1517559003151909`. Landing page fires Lead on successful registration with
  a shared `eventID`; the server fires the CAPI twin.
- Point ads at `https://winnerscircleportal.com/mastermind` and append UTMs —
  they're captured per lead in `mastermind_registrations`:
  `?utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}`
- ROI per campaign = join `mastermind_registrations` (utm_campaign) against
  `profiles` (user_id) where the member later shows a paid
  `subscription_status`.

## Nurture (optional but recommended)

`/admin/automations` → the inactive **"Mastermind Funnel Nurture"** sequence
(trigger `mastermind_signup`) was pre-created. Add steps (e.g. day 0 recap +
challenge kickoff, day 3 check-in, day 20 "10 days left", day 27 upgrade case)
and flip it active. The engine already exits anyone who converts to a paid
tier.
