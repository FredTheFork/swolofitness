export type DeletionAuthorizationMethod =
  | 'provider_token'
  | 'username_confirmation'
  | 'required';

/**
 * Decides how a deletion request proves intent. The caller still verifies a
 * provided token; this function only chooses the acceptable path so the rule
 * can be tested without a database or a provider.
 */
export function chooseDeletionAuthorization(input: {
  readonly hasPassword: boolean;
  readonly username: string;
  readonly providedToken?: string;
  readonly confirmUsername?: string;
}): DeletionAuthorizationMethod {
  if (input.providedToken && input.providedToken.trim().length > 0) {
    return 'provider_token';
  }
  if (
    input.confirmUsername !== undefined &&
    input.confirmUsername.trim().toLowerCase() === input.username.toLowerCase()
  ) {
    return 'username_confirmation';
  }
  return 'required';
}
