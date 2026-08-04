import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { rateLimit, clientIp, tooManyRequests } from '@/lib/rateLimit';
import { reEmailShell, escapeHtml, APP_URL } from '@/lib/reMarketing';
import { upsertGhlContact } from '@/lib/highlevel';

/**
 * POST /api/wentworth/register
 * Body: { firstName, lastName, email, phone? }
 *
 * Signup for John Wentworth's own team (Wentworth Real Estate Group).
 * The /wentworth page is UNLISTED — the link is shared privately with the
 * team; there is no code gate by design (Luke's call, Aug 2026).
 *
 *  1. Creates a portal account (or finds the existing one). No card, ever.
 *  2. Grants comped Elevate FOREVER: tier='elite', is_comped=true,
 *     subscription_status='comped' — the same flags the admin "comp" feature
 *     sets, so these members show the 🎁 Comped badge in /admin/members and
 *     are never touched by the trial-expiry cron (which only looks at
 *     subscription_status='trial').
 *  3. Existing members: 1-1 Elite (founding) members are left untouched
 *     (already above Elevate); anyone else is upgraded to comped Elevate.
 *     If they have an active Stripe subscription we do NOT auto-cancel it —
 *     the host notification flags it for manual handling instead (money
 *     movement stays a human decision).
 *  4. Emails a welcome with an account-activation (magic sign-in) link and
 *     notifies John of each signup.
 */

function admin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

function usernameFrom(email: string): string {
  const base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 24) || 'member';
  return `${base}_${Math.random().toString(36).slice(2, 6)}`;
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(`ww-register:${clientIp(req)}`, 5, 10 * 60_000); // 5 per 10 min
  if (!rl.ok) return tooManyRequests(rl.retryAfter);

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });

  const firstName = String(body.firstName || '').trim().slice(0, 100);
  const lastName = String(body.lastName || '').trim().slice(0, 100);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 200);
  const phone = String(body.phone || '').trim().slice(0, 50);

  if (!firstName || !lastName || !email) {
    return NextResponse.json({ error: 'Please fill in all required fields.' }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }

  const db = admin();
  const fullName = `${firstName} ${lastName}`.trim();

  // ── Find or create the portal account ──
  let userId: string | null = null;
  let isNewUser = false;
  let alreadyTopTier = false;
  let hadStripeSub = false;

  const { data: existing } = await db
    .from('profiles')
    .select('id, tier, subscription_status, stripe_subscription_id')
    .eq('email', email)
    .maybeSingle();

  if (existing) {
    userId = existing.id;
    hadStripeSub = !!existing.stripe_subscription_id && existing.subscription_status === 'active';
    if (existing.tier === 'founding') {
      // Already 1-1 Elite — never downgrade.
      alreadyTopTier = true;
    } else {
      const { error } = await db.from('profiles').update({
        tier: 'elite',
        is_comped: true,
        subscription_status: 'comped',
        trial_expires_at: null,
        trial_reminder_sent_at: null,
        ...(phone ? { phone } : {}),
      }).eq('id', existing.id);
      if (error) {
        console.error('[ww-register] comp grant on existing profile failed:', error.message);
        return NextResponse.json(
          { error: 'We could not set up your membership right now. Please try again.' },
          { status: 500 }
        );
      }
    }
  } else {
    const { data: created, error: createErr } = await db.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (createErr || !created?.user) {
      console.error('[ww-register] createUser failed:', createErr?.message);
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
      tier: 'elite',
      is_comped: true,
      subscription_status: 'comped',
      ...(phone ? { phone } : {}),
    }, { onConflict: 'id', ignoreDuplicates: false });
    if (profErr) {
      console.error('[ww-register] profile upsert failed:', profErr.message);
      return NextResponse.json(
        { error: 'We could not set up your membership right now. Please try again.' },
        { status: 500 }
      );
    }
  }

  // ── HighLevel sync (best-effort; inert until GHL_* env vars are set) ──
  try {
    await upsertGhlContact({
      firstName,
      lastName,
      email,
      phone,
      tags: ['wentworth-team'],
      source: 'Wentworth Team Signup',
    });
  } catch (err) {
    console.error('[ww-register] GHL sync threw:', err);
  }

  // ── Emails: welcome + activation link, and host notification ──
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
      console.error('[ww-register] magiclink failed:', err instanceof Error ? err.message : JSON.stringify(err));
    }

    const inner = alreadyTopTier
      ? `
        <h2 style="margin:0 0 6px;color:#c9a84c;font-size:20px;">You're already all set, ${escapeHtml(firstName)}</h2>
        <p style="margin:0 0 18px;color:#bbb;font-size:14px;line-height:1.6;">You already have 1-1 Elite access — the top membership tier — so there's nothing to change. Jump back into the portal below.</p>
        <div style="text-align:center;margin:8px 0 4px;"><a href="${APP_URL}/login" style="display:inline-block;background:#c9a84c;color:#0a0a0a;font-weight:800;font-size:15px;text-decoration:none;padding:14px 32px;border-radius:10px;">Open the portal →</a></div>
      `
      : `
        <h2 style="margin:0 0 6px;color:#c9a84c;font-size:20px;">Welcome to the Winners Circle, ${escapeHtml(firstName)}! 🏆</h2>
        <p style="margin:0 0 18px;color:#bbb;font-size:14px;line-height:1.6;">As part of the <strong style="color:#f5f5f5;">Wentworth Real Estate Group</strong>, your <strong style="color:#c9a84c;">Elevate membership</strong> is active now — free, forever, compliments of John. No card, no trial, nothing to cancel.</p>
        <table role="presentation" width="100%" style="background:#161616;border-radius:10px;margin-bottom:18px;">
          <tr><td style="padding:12px 16px;color:#f5f5f5;font-size:14px;">✔ Everything in Core — live Zoom lessons, community, courses &amp; challenges</td></tr>
          <tr><td style="padding:12px 16px;color:#f5f5f5;font-size:14px;">✔ 2 additional live group calls every month</td></tr>
          <tr><td style="padding:12px 16px;color:#f5f5f5;font-size:14px;">✔ Monthly group marketing call + group coaching call</td></tr>
          <tr><td style="padding:12px 16px;color:#f5f5f5;font-size:14px;">✔ Small-group access — limited to 10 people</td></tr>
        </table>
        <div style="text-align:center;margin:8px 0 4px;"><a href="${escapeHtml(activateUrl)}" style="display:inline-block;background:#c9a84c;color:#0a0a0a;font-weight:800;font-size:15px;text-decoration:none;padding:14px 32px;border-radius:10px;">Activate your account →</a></div>
        <p style="margin:14px 0 0;color:#666;font-size:12px;text-align:center;line-height:1.6;">The activation link signs you in once so you can set your password — it expires in 24 hours.<br/>Miss it? Use "Forgot password" at ${APP_URL}/login with this email address.</p>
      `;

    try {
      const { error } = await resend.emails.send({
        from,
        to: email,
        subject: alreadyTopTier
          ? "You're already in the Winners Circle 🏆"
          : 'Your Elevate membership is active — welcome to the Winners Circle 🏆',
        html: reEmailShell(inner),
      });
      if (error) console.error('[ww-register] welcome email failed:', JSON.stringify(error));
    } catch (err) {
      console.error('[ww-register] welcome email threw:', err);
    }

    // Host notification
    try {
      const row = (l: string, v: string) => `<tr><td style="padding:8px 12px;color:#888;font-size:13px;white-space:nowrap;">${l}</td><td style="padding:8px 12px;color:#f5f5f5;font-size:14px;">${escapeHtml(v)}</td></tr>`;
      await resend.emails.send({
        from,
        to: process.env.RE_NOTIFY_EMAIL || process.env.AGENT_JOHN_EMAIL || 'john@wentworthre.com',
        subject: `🏡 Wentworth team signup: ${firstName} ${lastName}`,
        html: reEmailShell(`
          <h2 style="margin:0 0 12px;color:#c9a84c;font-size:18px;">New team member on the portal</h2>
          <table role="presentation" width="100%" style="background:#161616;border-radius:10px;">
            ${row('Name', fullName)}${row('Email', email)}${row('Phone', phone || '—')}
            ${row('Status', alreadyTopTier
              ? 'Existing 1-1 Elite member — left unchanged'
              : isNewUser
                ? 'New account → comped Elevate (free forever)'
                : 'Existing account → upgraded to comped Elevate')}
            ${hadStripeSub && !alreadyTopTier ? row('⚠ Action needed', 'This member has an ACTIVE Stripe subscription. Cancel it from Admin → Members → Billing so they stop being charged.') : ''}
          </table>`),
      });
    } catch (err) {
      console.error('[ww-register] host notification threw:', err);
    }
  } else {
    console.error('[ww-register] RESEND_API_KEY not set — emails skipped.');
  }

  return NextResponse.json({ ok: true, alreadyMember: alreadyTopTier });
}
