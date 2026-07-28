/**
 * One-off backfill: push existing /mastermind funnel signups into HighLevel.
 *
 * For registrations that happened BEFORE the GHL sync was deployed. Safe to
 * re-run: GHL upserts match by email/phone, so no duplicates — already-synced
 * contacts just get their tags re-applied.
 *
 * Tags applied per lead (same as the live sync):
 *   mastermind-funnel  +  sms-consent-yes | sms-consent-no
 * Applying 'mastermind-funnel' fires the GHL workflow, so consented leads
 * will receive SMS #1 (the watch-link welcome) — that's the point.
 *
 * Run from the repo root:
 *   NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   GHL_PRIVATE_TOKEN=pit-... \
 *   GHL_LOCATION_ID=0DEshbKtOg3cDPzGlW9f \
 *   node scripts/backfill-ghl.mjs
 *
 * Add DRY_RUN=1 to preview what would be sent without writing to GHL.
 */

import { createClient } from '@supabase/supabase-js';

const {
  NEXT_PUBLIC_SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  GHL_PRIVATE_TOKEN,
  GHL_LOCATION_ID,
  DRY_RUN,
} = process.env;

for (const [name, val] of Object.entries({
  NEXT_PUBLIC_SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  GHL_PRIVATE_TOKEN,
  GHL_LOCATION_ID,
})) {
  if (!val) {
    console.error(`Missing env var: ${name}`);
    process.exit(1);
  }
}

const db = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function normalizePhone(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!digits) return undefined;
  if (trimmed.startsWith('+')) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return `+${digits}`;
}

async function upsertGhl(lead) {
  const body = {
    locationId: GHL_LOCATION_ID,
    firstName: lead.first_name,
    email: lead.email,
    tags: [
      'mastermind-funnel',
      lead.sms_consent ? 'sms-consent-yes' : 'sms-consent-no',
      ...(lead.utm_campaign
        ? [`utm-${lead.utm_campaign.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`]
        : []),
    ],
    source: lead.utm_source ? `Mastermind Funnel (${lead.utm_source})` : 'Mastermind Funnel',
  };
  if (lead.last_name) body.lastName = lead.last_name;
  const phone = normalizePhone(lead.phone);
  if (phone) body.phone = phone;

  if (DRY_RUN) {
    console.log('[dry-run] would upsert:', JSON.stringify(body));
    return true;
  }

  const res = await fetch('https://services.leadconnectorhq.com/contacts/upsert', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${GHL_PRIVATE_TOKEN}`,
      Version: '2021-07-28',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.error(`  FAILED ${lead.email}: ${res.status} ${text.slice(0, 300)}`);
    return false;
  }
  return true;
}

const { data: leads, error } = await db
  .from('mastermind_registrations')
  .select('first_name, last_name, email, phone, sms_consent, utm_source, utm_campaign, created_at')
  .order('created_at', { ascending: true });

if (error) {
  console.error('Supabase query failed:', error.message);
  process.exit(1);
}

// One row per email (latest wins) — re-registrations shouldn't double-send.
const byEmail = new Map();
for (const l of leads || []) byEmail.set(l.email.toLowerCase(), l);
const unique = [...byEmail.values()];

console.log(`${unique.length} unique lead(s) to sync${DRY_RUN ? ' (DRY RUN)' : ''}…`);

let ok = 0;
let failed = 0;
for (const lead of unique) {
  const consent = lead.sms_consent ? 'sms-consent-yes' : 'sms-consent-no';
  console.log(`→ ${lead.email} (${lead.phone || 'no phone'}, ${consent})`);
  (await upsertGhl(lead)) ? ok++ : failed++;
  // Gentle pacing for GHL rate limits.
  await new Promise((r) => setTimeout(r, 300));
}

console.log(`\nDone: ${ok} synced, ${failed} failed.`);
