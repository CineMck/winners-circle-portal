import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

/**
 * Auth callback — magic link, email confirmation, OAuth all redirect here
 * with either a `code` query param (PKCE flow) or `token_hash` + `type`
 * (legacy OTP verify flow).
 */

/** Only same-origin relative paths. Blocks `//evil`, `@evil.com`, `https://…`. */
function safeNextPath(next: string | null): string {
  if (!next) return '/home';
  if (!next.startsWith('/') || next.startsWith('//')) return '/home';
  if (next.includes('\\') || next.includes('://') || next.includes('@')) return '/home';
  return next;
}

function allowedHosts(): Set<string> {
  const hosts = new Set<string>([
    'winnerscircleportal.com',
    'www.winnerscircleportal.com',
    'winners-circle-portal-production.up.railway.app',
  ]);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    try {
      hosts.add(new URL(appUrl).host);
    } catch {
      /* ignore malformed APP_URL */
    }
  }
  return hosts;
}

/**
 * Public origin for post-auth redirects. Do not trust an arbitrary
 * X-Forwarded-Host — that lets an attacker bounce a just-authenticated
 * user onto a lookalike domain.
 */
function publicOrigin(request: Request, url: URL): string {
  const forwardedHost = (request.headers.get('x-forwarded-host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const forwardedProto = (request.headers.get('x-forwarded-proto') || 'https')
    .split(',')[0]
    .trim();
  const proto = forwardedProto === 'http' ? 'http' : 'https';

  if (forwardedHost && allowedHosts().has(forwardedHost)) {
    return `${proto}://${forwardedHost}`;
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    try {
      return new URL(appUrl).origin;
    } catch {
      /* fall through */
    }
  }
  return url.origin;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const { searchParams } = url;
  const code = searchParams.get('code');
  const next = safeNextPath(searchParams.get('next'));
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const origin = publicOrigin(request, url);

  const supabase = await createClient();

  // 1. Modern PKCE flow — most common for magic links and signup confirms
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error('[auth/callback] exchangeCodeForSession error:', error.message);
      return NextResponse.redirect(
        `${origin}/login?error=auth_callback_failed&reason=${encodeURIComponent(error.message)}`
      );
    }
    return NextResponse.redirect(`${origin}${next}`);
  }

  // 2. Legacy flow — token_hash + type
  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type: type as 'signup' | 'magiclink' | 'recovery' | 'invite' | 'email_change',
      token_hash: tokenHash,
    });
    if (error) {
      console.error('[auth/callback] verifyOtp error:', error.message);
      return NextResponse.redirect(
        `${origin}/login?error=auth_callback_failed&reason=${encodeURIComponent(error.message)}`
      );
    }
    return NextResponse.redirect(`${origin}${next}`);
  }

  // 3. No code or token — link is malformed
  console.error('[auth/callback] no code or token_hash in URL', { url: request.url });
  return NextResponse.redirect(
    `${origin}/login?error=auth_callback_failed&reason=no_code`
  );
}
