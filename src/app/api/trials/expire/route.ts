import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { createAdminClient } from '@/lib/supabase/admin';
import { reEmailShell, escapeHtml, APP_URL } from '@/lib/reMarketing';

export const dynamic = 'force-dynamic';

/**
 * Trial lifecycle cron — run every few hours (daily works too):
 *   POST /api/trials/expire   Header: x-cron-secret: $CRON_SECRET
 *
 * 1. Reminder: trials ending within 3 days that haven't been reminded get a
 *    "your free month ends soon" email with an upgrade CTA.
 * 2. Expiry: trials past trial_expires_at are downgraded to the free tier
 *    (subscription_status 'trial_expired') and get a final upgrade email.
 *
 * Members who upgraded to a paid plan mid-trial are excluded automatically:
 * the Stripe webhook overwrites subscription_status, so they no longer match
 * subscription_status = 'trial'.
 */

const REMIND_DAYS_BEFORE = 3;

export async function POST(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get('x-cron-secret') !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = createAdminClient();
  const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
  const from = `John Wentworth <${process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev'}>`;
  const now = new Date();
  let reminded = 0;
  let expired = 0;
  let healed = 0;

  // ── 0. Self-heal: funnel registrants whose trial grant failed at signup ──
  // Observed July 2026: some /mastermind signups intermittently kept the
  // signup-trigger default profile (tier 'free', status null, no phone)
  // because the register route's profile upsert failed. Until root-caused,
  // repair them here every run. Guards: status must still be NULL (so
  // expired/cancelled trials are never re-granted) and no Stripe sub.
  try {
    const { data: regs } = await db
      .from('mastermind_registrations')
      .select('user_id, phone, created_at')
      .not('user_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(500);
    const byUser = new Map<string, { phone: string | null; created_at: string }>();
    for (const r of regs || []) {
      if (r.user_id && !byUser.has(r.user_id)) byUser.set(r.user_id, { phone: r.phone, created_at: r.created_at });
    }
    if (byUser.size > 0) {
      const { data: broken } = await db
        .from('profiles')
        .select('id, phone')
        .in('id', [...byUser.keys()])
        .eq('tier', 'free')
        .is('subscription_status', null)
        .is('stripe_subscription_id', null);
      for (const p of broken || []) {
        const reg = byUser.get(p.id)!;
        const { error } = await db.from('profiles').update({
          tier: 'core',
          subscription_status: 'trial',
          trial_expires_at: new Date(new Date(reg.created_at).getTime() + 30 * 24 * 60 * 60_000).toISOString(),
          ...(p.phone ? {} : reg.phone ? { phone: reg.phone } : {}),
        }).eq('id', p.id).is('subscription_status', null);
        if (error) console.error('[trials-expire] self-heal failed for', p.id, error.message);
        else {
          healed++;
          console.warn('[trials-expire] self-healed missing trial grant for', p.id, '— register-route upsert still failing');
        }
      }
    }
  } catch (err) {
    console.error('[trials-expire] self-heal step threw:', err);
  }

  // ── 1. Ending-soon reminders ──
  const remindCutoff = new Date(now.getTime() + REMIND_DAYS_BEFORE * 24 * 60 * 60_000);
  const { data: endingSoon } = await db
    .from('profiles')
    .select('id, email, full_name, trial_expires_at')
    .eq('subscription_status', 'trial')
    .is('trial_reminder_sent_at', null)
    .gt('trial_expires_at', now.toISOString())
    .lte('trial_expires_at', remindCutoff.toISOString())
    .limit(200);

  for (const p of endingSoon || []) {
    if (resend && p.email) {
      const first = (p.full_name || '').split(' ')[0] || 'there';
      const endsLabel = new Intl.DateTimeFormat('en-US', {
        weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York',
      }).format(new Date(p.trial_expires_at));
      try {
        await resend.emails.send({
          from,
          to: p.email,
          subject: `Your free month of Core membership ends ${endsLabel}`,
          html: reEmailShell(`
            <h2 style="margin:0 0 6px;color:#c9a84c;font-size:20px;">Don't lose your seat, ${escapeHtml(first)}</h2>
            <p style="margin:0 0 18px;color:#bbb;font-size:14px;line-height:1.6;">Your free 30 days of Winners Circle Core membership end on <strong style="color:#f5f5f5;">${endsLabel}</strong>. After that, access to the weekly Zoom lessons, community, courses, and challenges pauses — unless you keep your membership going.</p>
            <p style="margin:0 0 18px;color:#bbb;font-size:14px;line-height:1.6;">No card was collected, so nothing bills automatically. Keeping your access takes one minute:</p>
            <div style="text-align:center;margin:8px 0 4px;"><a href="${APP_URL}/upgrade" style="display:inline-block;background:#c9a84c;color:#0a0a0a;font-weight:800;font-size:15px;text-decoration:none;padding:14px 32px;border-radius:10px;">Keep my membership →</a></div>
          `),
        });
        reminded++;
      } catch (err) {
        console.error('[trials-expire] reminder email failed:', err);
      }
    }
    await db.from('profiles').update({ trial_reminder_sent_at: now.toISOString() }).eq('id', p.id);
  }

  // ── 2. Expire past-due trials ──
  const { data: past } = await db
    .from('profiles')
    .select('id, email, full_name')
    .eq('subscription_status', 'trial')
    .lte('trial_expires_at', now.toISOString())
    .limit(200);

  for (const p of past || []) {
    const { error } = await db.from('profiles').update({
      tier: 'free',
      subscription_status: 'trial_expired',
    }).eq('id', p.id).eq('subscription_status', 'trial'); // guard against a mid-run upgrade
    if (error) {
      console.error('[trials-expire] downgrade failed:', error.message);
      continue;
    }
    expired++;
    if (resend && p.email) {
      const first = (p.full_name || '').split(' ')[0] || 'there';
      try {
        await resend.emails.send({
          from,
          to: p.email,
          subject: 'Your free month ended — here\'s how to keep your access',
          html: reEmailShell(`
            <h2 style="margin:0 0 6px;color:#c9a84c;font-size:20px;">Your 30 free days are up, ${escapeHtml(first)}</h2>
            <p style="margin:0 0 18px;color:#bbb;font-size:14px;line-height:1.6;">Your Core membership trial has ended, so the weekly lessons, community, courses, and challenges are paused on your account. Your profile and progress are saved — pick up right where you left off:</p>
            <div style="text-align:center;margin:8px 0 16px;"><a href="${APP_URL}/upgrade" style="display:inline-block;background:#c9a84c;color:#0a0a0a;font-weight:800;font-size:15px;text-decoration:none;padding:14px 32px;border-radius:10px;">Rejoin the Winners Circle →</a></div>
            <p style="margin:0;color:#666;font-size:12px;text-align:center;">Questions? Just reply to this email.</p>
          `),
        });
      } catch (err) {
        console.error('[trials-expire] expiry email failed:', err);
      }
    }
  }

  return NextResponse.json({ ok: true, healed, reminded, expired });
}
