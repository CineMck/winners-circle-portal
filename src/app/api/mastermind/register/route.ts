import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { rateLimit, clientIp, tooManyRequests } from '@/lib/rateLimit';
import { reEmailShell, escapeHtml, APP_URL } from '@/lib/reMarketing';
import { sendMetaLeadEvent } from '@/lib/metaCapi';
import { upsertGhlContact } from '@/lib/highlevel';

/**
 * POST /api/mastermind/register
 * Body: { firstName, lastName, email, phone, smsConsent?, eventId?, utm? }
 *
 * The /mastermind funnel registration:
 *  1. Creates a portal account (or finds the existing one) — no card required.
 *  2. Grants a 30-day Core trial: tier='core', subscription_status='trial',
 *     trial_expires_at=+30d. Existing paid members are never downgraded.
 *  3. Logs the lead (+ UTM) in mastermind_registrations for ROI reporting.
 *  4. Enrolls the lead in the 'mastermind_signup' drip (best-effort).
 *  5. Fires the server-side Meta Lead event (deduped with the browser Pixel).
 *  6. Emails a welcome with the watch link, slides PDF, and an account
 *     activation (magic sign-in) link.
 *
 * The cron route /api/trials/expire handles reminder + downgrade at day 30.
 */

const TRIAL_DAYS = 30;
const PAID_TIERS = ['base', 'core', 'elite', 'founding', 're_promo'];

function admin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function usernameFrom(email: string): string {
  const base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 24) || 'member';
  // Suffix keeps collisions with existing usernames vanishingly unlikely.
  return `${base}_${Math.random().toString(36).slice(2, 6)}`;
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(`mm-register:${clientIp(req)}`, 5, 10 * 60_000); // 5 per 10 min
  if (!rl.ok) return tooManyRequests(rl.retryAfter);

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });

  const firstName = String(body.firstName || '').trim().slice(0, 100);
  const lastName = String(body.lastName || '').trim().slice(0, 100);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 200);
  const phone = String(body.phone || '').trim().slice(0, 50);
  const smsConsent = body.smsConsent === true || body.smsConsent === 'on';
  const eventId = String(body.eventId || '').trim();
  const utm = {
    utm_source: String(body.utmSource || '').trim().slice(0, 100) || null,
    utm_medium: String(body.utmMedium || '').trim().slice(0, 100) || null,
    utm_campaign: String(body.utmCampaign || '').trim().slice(0, 200) || null,
    utm_content: String(body.utmContent || '').trim().slice(0, 200) || null,
  };

  if (!firstName || !lastName || !email || !phone) {
    return NextResponse.json({ error: 'Please fill in all required fields.' }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }

  const db = admin();
  const fullName = `${firstName} ${lastName}`.trim();
  const trialEnds = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60_000);

  // ── Find or create the portal account ──
  let userId: string | null = null;
  let isNewUser = false;
  let alreadyMember = false;

  const { data: existing } = await db
    .from('profiles')
    .select('id, tier, subscription_status')
    .eq('email', email)
    .maybeSingle();

  if (existing) {
    userId = existing.id;
    if (PAID_TIERS.includes(existing.tier) && existing.subscription_status !== 'trial') {
      // Already a paying (or previously-granted) member — never touch their tier.
      alreadyMember = true;
    } else if (existing.subscription_status !== 'trial') {
      // Grandfathered free member registering for the funnel → grant the trial.
      const { error } = await db.from('profiles').update({
        tier: 'core',
        subscription_status: 'trial',
        trial_expires_at: trialEnds.toISOString(),
        trial_reminder_sent_at: null,
        ...(phone ? { phone } : {}),
        ...(smsConsent ? { sms_consent: true } : {}),
      }).eq('id', existing.id);
      if (error) console.error('[mm-register] trial grant on existing profile failed:', error.message);
    }
    // Already trialing → idempotent, keep their existing expiry.
  } else {
    const { data: created, error: createErr } = await db.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (createErr || !created?.user) {
      console.error('[mm-register] createUser failed:', createErr?.message);
      return NextResponse.json(
        { error: 'We could not process your registration right now. Please try again.' },
        { status: 500 }
      );
    }
    userId = created.user.id;
    isNewUser = true;

    // The signup trigger may have pre-created a profile row — upsert either way.
    const { error: profErr } = await db.from('profiles').upsert({
      id: userId,
      email,
      full_name: fullName,
      username: usernameFrom(email),
      role: 'member',
      tier: 'core',
      subscription_status: 'trial',
      trial_expires_at: trialEnds.toISOString(),
      ...(phone ? { phone } : {}),
      sms_consent: smsConsent,
    }, { onConflict: 'id', ignoreDuplicates: false });
    if (profErr) console.error('[mm-register] profile upsert failed:', profErr.message);
  }

  // ── Log the lead (+ UTM attribution) ──
  let unsubToken = '';
  try {
    const { data } = await db.from('mastermind_registrations').insert({
      user_id: userId,
      first_name: firstName,
      last_name: lastName,
      email,
      phone: phone || null,
      sms_consent: smsConsent,
      ...utm,
    }).select('unsubscribe_token').single();
    unsubToken = data?.unsubscribe_token || '';
  } catch (err) {
    console.error('[mm-register] lead insert failed:', err);
  }

  // ── HighLevel sync (best-effort; inert until GHL_* env vars are set) ──
  // GHL workflows own SMS: trigger on the 'mastermind-funnel' tag and gate
  // text steps on 'sms-consent-yes'.
  try {
    await upsertGhlContact({
      firstName,
      lastName,
      email,
      phone,
      tags: [
        'mastermind-funnel',
        smsConsent ? 'sms-consent-yes' : 'sms-consent-no',
        ...(utm.utm_campaign ? [`utm-${utm.utm_campaign.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`] : []),
      ],
      source: utm.utm_source ? `Mastermind Funnel (${utm.utm_source})` : 'Mastermind Funnel',
    });
  } catch (err) {
    console.error('[mm-register] GHL sync threw:', err);
  }

  // ── Drip enrollment (best-effort; inert until the sequence is activated) ──
  try {
    const { data: seq } = await db
      .from('email_sequences').select('id').eq('trigger', 'mastermind_signup').eq('is_active', true)
      .limit(1).maybeSingle();
    if (seq) {
      const { data: firstStep } = await db
        .from('sequence_steps').select('delay_minutes')
        .eq('sequence_id', seq.id).eq('is_active', true)
        .order('step_order', { ascending: true }).limit(1).maybeSingle();
      const delayMin = firstStep?.delay_minutes ?? 0;
      await db.from('sequence_enrollments').insert({
        sequence_id: seq.id,
        registration_id: null, // funnel leads live in mastermind_registrations
        email,
        phone: phone || null,
        current_step: 0,
        status: 'active',
        next_run_at: new Date(Date.now() + delayMin * 60_000).toISOString(),
      });
    }
  } catch (err) {
    console.error('[mm-register] enrollment failed:', err);
  }

  // ── Meta Conversions API: server-side Lead, deduped with the browser Pixel ──
  try {
    await sendMetaLeadEvent({
      eventId: eventId || `mm-lead-${userId}`,
      email,
      phone,
      firstName,
      lastName,
      clientIp: clientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
      fbp: req.cookies.get('_fbp')?.value,
      fbc: req.cookies.get('_fbc')?.value,
      eventSourceUrl: req.headers.get('referer') || undefined,
      contentName: 'Free Mastermind + 30-Day Core Trial',
    });
  } catch (err) {
    console.error('[mm-register] Meta CAPI threw:', err);
  }

  // ── Welcome email: watch link + slides + account activation ──
  const apiKey = process.env.RESEND_API_KEY;
  if (apiKey) {
    const resend = new Resend(apiKey);
    const from = `John Wentworth <${process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev'}>`;

    // Magic sign-in link so they can set a password / land in the portal.
    // Best-effort: if it fails they can always use /forgot-password.
    let activateUrl = `${APP_URL}/login`;
    try {
      const { data: link } = await db.auth.admin.generateLink({
        type: 'magiclink',
        email,
        options: { redirectTo: `${APP_URL}/auth/setup` },
      });
      if (link?.properties?.action_link) activateUrl = link.properties.action_link;
    } catch (err) {
      console.error('[mm-register] magiclink failed:', err instanceof Error ? err.message : JSON.stringify(err));
    }

    const trialEndsLabel = new Intl.DateTimeFormat('en-US', {
      month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York',
    }).format(trialEnds);

    const inner = alreadyMember
      ? `
        <h2 style="margin:0 0 6px;color:#c9a84c;font-size:20px;">The training is ready for you, ${escapeHtml(firstName)}</h2>
        <p style="margin:0 0 18px;color:#bbb;font-size:14px;line-height:1.6;">You're already a Winners Circle member, so no trial needed — jump straight into the free training below.</p>
        <div style="text-align:center;margin:8px 0 4px;"><a href="${APP_URL}/mastermind/watch" style="display:inline-block;background:#c9a84c;color:#0a0a0a;font-weight:800;font-size:15px;text-decoration:none;padding:14px 32px;border-radius:10px;">Watch the training →</a></div>
      `
      : `
        <h2 style="margin:0 0 6px;color:#c9a84c;font-size:20px;">You're in, ${escapeHtml(firstName)}! 🎉</h2>
        <p style="margin:0 0 18px;color:#bbb;font-size:14px;line-height:1.6;">Two things just happened:</p>
        <table role="presentation" width="100%" style="background:#161616;border-radius:10px;margin-bottom:18px;">
          <tr><td style="padding:14px 16px;color:#888;font-size:13px;white-space:nowrap;">1 — Training</td><td style="padding:14px 16px;color:#f5f5f5;font-size:14px;">Your free mastermind training (plus the slide deck) is unlocked below.</td></tr>
          <tr><td style="padding:14px 16px;color:#888;font-size:13px;white-space:nowrap;">2 — Membership</td><td style="padding:14px 16px;color:#f5f5f5;font-size:14px;">Your <strong style="color:#c9a84c;">30 days of FREE Core membership</strong> are active now through <strong>${trialEndsLabel}</strong>. No credit card. Nothing to cancel.</td></tr>
        </table>
        <div style="text-align:center;margin:8px 0 16px;"><a href="${APP_URL}/mastermind/watch" style="display:inline-block;background:#c9a84c;color:#0a0a0a;font-weight:800;font-size:15px;text-decoration:none;padding:14px 32px;border-radius:10px;">Watch the training →</a></div>
        <div style="text-align:center;margin:0 0 4px;"><a href="${escapeHtml(activateUrl)}" style="display:inline-block;background:transparent;border:1px solid #c9a84c;color:#c9a84c;font-weight:700;font-size:14px;text-decoration:none;padding:12px 28px;border-radius:10px;">Activate your member account →</a></div>
        <p style="margin:14px 0 0;color:#666;font-size:12px;text-align:center;line-height:1.6;">The activation link signs you in once so you can set your password — it expires in 24 hours.<br/>Miss it? Use "Forgot password" at ${APP_URL}/login with this email address.</p>
      `;

    try {
      const { error } = await resend.emails.send({
        from,
        to: email,
        subject: alreadyMember
          ? 'Your free training is ready 🏆'
          : `You're in — training + 30 days of Core membership 🏆`,
        html: reEmailShell(inner, unsubToken ? { unsubscribeToken: unsubToken } : undefined),
      });
      if (error) console.error('[mm-register] welcome email failed:', JSON.stringify(error));
    } catch (err) {
      console.error('[mm-register] welcome email threw:', err);
    }

    // Host notification
    try {
      const row = (l: string, v: string) => `<tr><td style="padding:8px 12px;color:#888;font-size:13px;white-space:nowrap;">${l}</td><td style="padding:8px 12px;color:#f5f5f5;font-size:14px;">${escapeHtml(v)}</td></tr>`;
      await resend.emails.send({
        from,
        to: process.env.RE_NOTIFY_EMAIL || process.env.AGENT_JOHN_EMAIL || 'john@wentworthre.com',
        subject: `🏆 Mastermind funnel signup: ${firstName} ${lastName}`,
        html: reEmailShell(`
          <h2 style="margin:0 0 12px;color:#c9a84c;font-size:18px;">New funnel registration</h2>
          <table role="presentation" width="100%" style="background:#161616;border-radius:10px;">
            ${row('Name', fullName)}${row('Email', email)}${row('Phone', phone || '—')}
            ${row('Status', alreadyMember ? 'Existing member' : isNewUser ? 'New account + 30-day Core trial' : 'Existing account → trial granted')}
            ${utm.utm_source ? row('Source', `${utm.utm_source} / ${utm.utm_medium || ''} / ${utm.utm_campaign || ''}`) : ''}
          </table>`),
      });
    } catch (err) {
      console.error('[mm-register] host notification threw:', err);
    }
  } else {
    console.error('[mm-register] RESEND_API_KEY not set — emails skipped.');
  }

  return NextResponse.json({ ok: true, alreadyMember });
}
