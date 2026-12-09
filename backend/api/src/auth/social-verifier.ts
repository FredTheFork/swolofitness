import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { JWTPayload, JWTVerifyGetKey } from 'jose';
import type { AppConfig } from '@swolo/platform';
import { Errors } from '../common/app-error.js';
import { APP_CONFIG } from '../tokens.js';

export type SocialProvider = 'apple' | 'google';

export interface ProviderIdentity {
  readonly provider: SocialProvider;
  readonly subject: string;
  readonly email: string | null;
  readonly emailVerified: boolean;
}

function claimedNonce(payload: JWTPayload): string | null {
  const nonce = payload.nonce;
  return typeof nonce === 'string' ? nonce : null;
}

/**
 * Verifies native identity tokens against the provider's published keys. No
 * client secret is involved. Until the owner supplies a client id the endpoint
 * answers 503 rather than accepting an unverifiable token.
 */
@Injectable()
export class SocialTokenVerifier {
  private readonly logger = new Logger(SocialTokenVerifier.name);
  private appleJwks: JWTVerifyGetKey | undefined;
  private googleJwks: JWTVerifyGetKey | undefined;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private async keySet(provider: SocialProvider) {
    // jose is ESM-only; a dynamic import keeps the unit-test runner from
    // loading it unless a social token is actually verified.
    const { createRemoteJWKSet } = await import('jose');
    if (provider === 'apple') {
      this.appleJwks ??= createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));
      return this.appleJwks;
    }
    this.googleJwks ??= createRemoteJWKSet(
      new URL('https://www.googleapis.com/oauth2/v3/certs'),
    );
    return this.googleJwks;
  }

  async verify(provider: SocialProvider, token: string, nonce?: string | null): Promise<ProviderIdentity> {
    const audience =
      provider === 'apple' ? this.config.appleClientId : this.config.googleClientId;
    if (!audience) {
      throw Errors.providerNotConfigured(provider === 'apple' ? 'Apple' : 'Google');
    }

    try {
      const { jwtVerify } = await import('jose');
      const { payload } = await jwtVerify(
        token,
        await this.keySet(provider),
        {
          issuer:
            provider === 'apple'
              ? 'https://appleid.apple.com'
              : ['https://accounts.google.com', 'accounts.google.com'],
          audience,
          clockTolerance: 30,
          algorithms: ['RS256'],
        },
      );

      if (nonce) {
        const claim = claimedNonce(payload);
        if (!claim) {
          throw new Error('Identity token has no nonce');
        }
        // Apple receives the SHA-256 of the raw nonce; Google typically receives
        // the raw value. Accept either only when it matches what was sent.
        const hashed = createHash('sha256').update(nonce).digest('hex');
        if (claim !== nonce && claim !== hashed) {
          throw new Error('Identity token nonce mismatch');
        }
      }

      if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
        throw new Error('Identity token has no subject');
      }
      const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
      const verifiedClaim = payload.email_verified;
      const emailVerified = verifiedClaim === true || verifiedClaim === 'true';

      return {
        provider,
        subject: payload.sub,
        email,
        emailVerified,
      };
    } catch (error) {
      this.logger.warn(
        { provider, err: error instanceof Error ? error.message : 'unknown' },
        'social identity token rejected',
      );
      throw Errors.unauthenticated('The identity token could not be verified');
    }
  }
}
