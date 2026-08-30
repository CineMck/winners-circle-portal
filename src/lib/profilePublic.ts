/**
 * Columns that are safe to show to any signed-in member.
 * Keep in sync with supabase/security_hardening_3.sql (profiles_public view).
 *
 * After STEP 2 of that migration, cross-user reads MUST use the
 * `profiles_public` view (or this column list on the view). `profiles`
 * itself becomes own-row (plus staff) so `select('*')` on someone else
 * is denied.
 *
 * Service-role queries can keep reading `profiles` with this column list
 * (they bypass RLS). Prefer that for cached/admin paths so they work
 * even before the view exists.
 */
export const PROFILE_PUBLIC_COLUMNS =
  'id, full_name, username, avatar_url, bio, tier, role, xp_points, created_at';

/** User-scoped PostgREST embed. Requires the profiles_public view (STEP 1). */
export const PROFILE_AUTHOR_EMBED =
  `author:profiles_public!author_id(${PROFILE_PUBLIC_COLUMNS})`;

/**
 * Service-role / pre-view embed: same public columns, still on `profiles`.
 * Stops `select(*)` from stuffing email/phone/Stripe ids into shared RSC
 * payloads. After STEP 2, member-scoped clients cannot use this — they
 * must use PROFILE_AUTHOR_EMBED.
 */
export const PROFILE_AUTHOR_EMBED_TABLE =
  `author:profiles!author_id(${PROFILE_PUBLIC_COLUMNS})`;
