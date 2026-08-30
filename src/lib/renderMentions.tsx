'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { GROUP_TOKENS } from '@/components/feed/MentionInput';

/**
 * Render post/comment text with @mentions highlighted.
 * - @username  → gold link to that member's profile, displayed as the member's
 *                full name (falls back to the username while loading, or if
 *                the token doesn't match a real member)
 * - @everyone / @tier → gold badge (not a link)
 *
 * Content keeps storing plain `@username` tokens (stable + unique); the
 * username → full name swap happens at render time via a small cached lookup,
 * so old posts display names too and nothing changes in the database.
 */

// Module-level cache shared by every mention on the page. null = looked up,
// no matching member (leave the raw token as-is).
const nameCache = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

function lookupName(username: string): Promise<string | null> {
  if (nameCache.has(username)) return Promise.resolve(nameCache.get(username) ?? null);
  const pending = inflight.get(username);
  if (pending) return pending;
  const p = (async () => {
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from('profiles_public')
        .select('full_name')
        .eq('username', username)
        .maybeSingle();
      const name = data?.full_name?.trim() || null;
      nameCache.set(username, name);
      return name;
    } catch {
      // Leave uncached so a transient failure can retry on a later render.
      return null;
    } finally {
      inflight.delete(username);
    }
  })();
  inflight.set(username, p);
  return p;
}

function MentionName({ username }: { username: string }) {
  const [name, setName] = useState<string | null>(nameCache.get(username) ?? null);
  useEffect(() => {
    let alive = true;
    if (!nameCache.has(username)) {
      lookupName(username).then((n) => { if (alive && n) setName(n); });
    } else {
      setName(nameCache.get(username) ?? null);
    }
    return () => { alive = false; };
  }, [username]);
  return (
    <Link
      href={`/profile/${username}`}
      style={{ color: 'var(--gold)', fontWeight: 600, textDecoration: 'none' }}
    >
      @{name || username}
    </Link>
  );
}

export function renderMentions(text: string): React.ReactNode {
  if (!text) return text;
  const parts: React.ReactNode[] = [];
  const regex = /@([a-zA-Z0-9_]+)/g;
  let last = 0;
  let key = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const name = m[1];
    if (GROUP_TOKENS.includes(name)) {
      parts.push(
        <span key={key++} style={{ color: 'var(--gold)', fontWeight: 700 }}>@{name}</span>
      );
    } else {
      parts.push(<MentionName key={key++} username={name} />);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
