/**
 * HighLevel (GHL) contact sync.
 *
 * The portal pushes funnel leads into HighLevel as upserted contacts with
 * tags; HighLevel workflows own ALL SMS from there (its registered A2P number,
 * opt-out handling, and two-way conversations) — so the portal's Twilio setup
 * can stay dormant and no separate A2P registration is needed.
 *
 * INERT until both env vars are set on Railway:
 *   GHL_PRIVATE_TOKEN  — Settings → Private Integrations token
 *                        (scopes: View Contacts + Edit Contacts)
 *   GHL_LOCATION_ID    — the sub-account/location ID
 *
 * Tags drive everything on the GHL side:
 *   mastermind-funnel | re-mastermind-rsvp  → which workflow fires
 *   sms-consent-yes | sms-consent-no        → gate SMS steps (TCPA)
 *
 * Best-effort by design: failures are logged, never thrown — a GHL outage
 * must never break a registration.
 */

const GHL_BASE = 'https://services.leadconnectorhq.com';
const GHL_API_VERSION = '2021-07-28';

export function ghlConfigured(): boolean {
  return !!(process.env.GHL_PRIVATE_TOKEN && process.env.GHL_LOCATION_ID);
}

/** Loose E.164 normalization; bare 10-digit numbers are assumed US. */
function normalizePhone(raw: string | undefined | null): string | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!digits) return undefined;
  if (trimmed.startsWith('+')) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return `+${digits}`;
}

export interface GhlContactParams {
  firstName: string;
  lastName?: string;
  email: string;
  phone?: string;
  /** e.g. ['mastermind-funnel', 'sms-consent-yes'] */
  tags: string[];
  /** Shown as the contact's lead source in GHL. */
  source?: string;
}

/**
 * Create-or-update a contact in HighLevel (matched by email/phone).
 * Never throws; returns true when GHL accepted the contact.
 */
export async function upsertGhlContact(params: GhlContactParams): Promise<boolean> {
  if (!ghlConfigured()) {
    console.warn('[ghl] sync SKIPPED — GHL_PRIVATE_TOKEN and/or GHL_LOCATION_ID not set on this environment');
    return false;
  }

  const body: Record<string, unknown> = {
    locationId: process.env.GHL_LOCATION_ID,
    firstName: params.firstName,
    email: params.email,
    tags: params.tags,
  };
  if (params.lastName) body.lastName = params.lastName;
  const phone = normalizePhone(params.phone);
  if (phone) body.phone = phone;
  if (params.source) body.source = params.source;

  try {
    const res = await fetch(`${GHL_BASE}/contacts/upsert`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.GHL_PRIVATE_TOKEN}`,
        Version: GHL_API_VERSION,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.error('[ghl] contact upsert failed:', res.status, text.slice(0, 500));
      return false;
    }
    return true;
  } catch (err) {
    console.error('[ghl] contact upsert threw:', err);
    return false;
  }
}
