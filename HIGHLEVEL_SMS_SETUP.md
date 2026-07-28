# HighLevel SMS Integration

The portal now pushes every funnel lead into HighLevel as a tagged contact —
**HighLevel owns all SMS** (its registered A2P number, opt-outs, two-way
replies). The portal's built-in Twilio SMS stays dormant: no A2P 10DLC
registration needed, nothing to remove.

## How it works

On every successful registration the portal upserts a GHL contact
(matched by email/phone, so no duplicates):

| Funnel | Tag | Lead source |
|---|---|---|
| `/mastermind` | `mastermind-funnel` (+ `utm-<campaign>` when present) | "Mastermind Funnel (facebook)" |
| `/real-estate` RSVP | `re-mastermind-rsvp` | "Elevate RE Mastermind RSVP" |

Every contact also gets **`sms-consent-yes`** or **`sms-consent-no`** from the
form's SMS checkbox. Sync is best-effort — a GHL outage never breaks a
registration (failures just log).

Code: `src/lib/highlevel.ts` (upsert helper) called from
`src/app/api/mastermind/register/route.ts` and
`src/app/api/real-estate/register/route.ts`.

## Setup (one time)

1. **Token:** HighLevel → sub-account **Settings → Private Integrations →
   Create** — scopes: *View Contacts* + *Edit Contacts*. Copy the token.
2. **Location ID:** Settings → Business Profile (or the `location` param in
   the URL).
3. **Railway env vars** (integration is inert until both are set):
   ```
   GHL_PRIVATE_TOKEN=pit-...
   GHL_LOCATION_ID=...
   ```
4. Redeploy (or just `git push` with the rest).

## Build the workflows in HighLevel

Workflow A — Mastermind funnel:
- Trigger: **Contact Tag Added** → `mastermind-funnel`
- First: **If/Else** on tag `sms-consent-yes` — SMS steps ONLY on the yes
  branch (TCPA). The no branch can still do email/voicemail-drop if desired.
- Suggested cadence: instant welcome text (watch link), day 1 "did you take
  the 7-day challenge?", day 20 "10 days left on your free membership",
  day 27 upgrade push to `/upgrade`.

Workflow B — RE RSVP (`re-mastermind-rsvp`): call reminders (24h / 1h / at
start) via SMS on the consent branch. If you keep the portal's email
reminders, don't duplicate them here — pick one system per message.

## Verify

1. Set the env vars → deploy → submit a test registration on `/mastermind`
   with the SMS box checked.
2. GHL → Contacts: the test contact appears with `mastermind-funnel` +
   `sms-consent-yes`, phone in +1 format.
3. Workflow A shows the contact enrolled; the welcome text arrives.
4. Railway logs show no `[ghl]` errors.

## Notes

- The consent language lives on the funnel forms ("Text me my access link +
  occasional tips… Reply STOP to opt out"). Keep GHL's STOP handling on
  (default) — it manages opt-outs from there.
- The portal's own drip engine (`/admin/automations`) still handles EMAIL
  fine. Just don't add SMS steps to portal sequences — SMS lives in GHL now.
- `/admin/sms` (Twilio broadcasts) is superseded — use GHL bulk actions for
  text blasts instead.
