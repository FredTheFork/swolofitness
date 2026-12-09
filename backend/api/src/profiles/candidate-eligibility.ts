/**
 * One definition of who may be discovered or recommended. Every candidate query
 * (people search, recommendations, partner search, groups) must compose this
 * fragment so a hard exclusion cannot drift between surfaces.
 *
 * `profile` is aliased `p`, `app_user` `u` and `profile_privacy` `pr` by every
 * caller. `viewerParam` is a SQL placeholder for the viewer id; it is never user
 * input. The conservative public-profile rule means a followers-only or private
 * profile is not surfaced to strangers by search or matching.
 */
export const MIN_MATCH_PROFILE_COMPLETENESS = 30;

export function candidateEligibilitySql(
  viewerParam = '$1',
  options: { readonly requireMatchingOptIn?: boolean } = {},
): string {
  const optIn = options.requireMatchingOptIn ?? true
    ? '\n          AND pr.matching_opt_out = false'
    : '';
  return `u.status = 'active'
          AND p.onboarding_completed_at IS NOT NULL
          AND pr.discoverable
          AND pr.profile_visibility = 'public'
          AND p.profile_completeness >= ${String(MIN_MATCH_PROFILE_COMPLETENESS)}${optIn}
          AND NOT EXISTS (
            SELECT 1 FROM mute m
             WHERE m.user_id = ${viewerParam}
               AND m.muted_user_id = p.user_id
               AND (m.expires_at IS NULL OR m.expires_at > now()))
          AND (
            SELECT c.granted
              FROM consent_record c
             WHERE c.user_id = p.user_id AND c.consent_type = 'terms'
             ORDER BY c.recorded_at DESC
             LIMIT 1) = true`;
}
