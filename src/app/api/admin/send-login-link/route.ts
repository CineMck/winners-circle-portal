import { NextRequest, NextResponse } from 'next/server';
import { createClient as createServerClient } from '@/lib/supabase/server';
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { reEmailShell, escapeHtml, APP_URL } from '@/lib/reMarketing';

/**
 * POST /api/admin/send-login-link
 * Body: { userId: string }
 *
 * Admin-only. Emails the member a one-click magic sign-in link (branded, via
 * Resend) that lands on /auth/setup so they can set a password. If email
 * sending isn't available (Resend unconfigured / send failure), the link is
 * returned as `manualLink` so the admin can copy it and share another way
 * (text, GHL, etc.). Links expire after 24 hours — the member can always use
 * "Forgot password" on /login as a fallback.
 */
export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // Admin only — a login link grants account access (same sensitivity as
    // setting a password).
    const { data: me } = await supabase
      .from('profiles').select('role').eq('id', user.id).single();
    if (!me || me.role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden — admin only' }, { status: 403 });
    }

    const { userId } = await req.json();
    if (!userId || typeof userId !== 'string') {
      return NextResponse.json({ error: 'userId required' }, { status: 400 });
    }

    const admin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const { data: member } = await admin
      .from('profiles').select('email, full_name').eq('id', userId).maybeSingle();
    if (!member?.email) {
      return NextResponse.json({ error: 'Member not found.' }, { status: 404 });
    }

    const { data: link, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: member.email,
      options: { redirectTo: `${APP_URL}/auth/setup` },
    });
    const actionLink = link?.properties?.action_link;
    if (linkErr || !actionLink) {
      console.error('[send-login-link] generateLink failed:', linkErr?.message);
      return NextResponse.json({ error: linkErr?.message || 'Could not generate link.' }, { status: 500 });
    }

    console.info(`[admin-action] ${user.email} sent login link to ${member.email} at ${new Date().toISOString()}`);

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey || apiKey === 'REPLACE_ME') {
      return NextResponse.json({
        success: true,
        manualLink: actionLink,
        warning: 'Email is not configured — copy the link and share it directly. It expires in 24 hours.',
      });
    }

    const resend = new Resend(apiKey);
    const from = `The Winners Circle <${process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev'}>`;
    const first = (member.full_name || '').split(' ')[0] || 'there';

    const { error: sendErr } = await resend.emails.send({
      from,
      to: member.email,
      subject: 'Your Winners Circle sign-in link 🏆',
      html: reEmailShell(`
        <h2 style="margin:0 0 6px;color:#c9a84c;font-size:20px;">Here's your sign-in link, ${escapeHtml(first)}</h2>
        <p style="margin:0 0 18px;color:#bbb;font-size:14px;line-height:1.6;">Click the button below to sign in to your Winners Circle member account — you'll be able to set your password and jump straight into the community, courses, and live call schedule.</p>
        <div style="text-align:center;margin:8px 0 16px;"><a href="${escapeHtml(actionLink)}" style="display:inline-block;background:#c9a84c;color:#0a0a0a;font-weight:800;font-size:15px;text-decoration:none;padding:14px 32px;border-radius:10px;">Sign in to the Winners Circle →</a></div>
        <p style="margin:0;color:#666;font-size:12px;text-align:center;line-height:1.6;">This link signs you in once and expires in 24 hours.<br/>Missed it? Use "Forgot password" at ${APP_URL}/login with this email address.</p>
      `),
    });

    if (sendErr) {
      console.error('[send-login-link] email failed:', JSON.stringify(sendErr));
      return NextResponse.json({
        success: true,
        manualLink: actionLink,
        warning: 'Email failed to send — copy the link and share it directly. It expires in 24 hours.',
      });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[send-login-link] route error:', err);
    return NextResponse.json({ error: 'Failed to send login link.' }, { status: 500 });
  }
}
