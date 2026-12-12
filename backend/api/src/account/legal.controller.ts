import { Controller, Get, Inject } from '@nestjs/common';
import type { AppConfig } from '@swolo/platform';
import { Public } from '../common/http/decorators.js';
import { APP_CONFIG } from '../tokens.js';

interface LegalDocument {
  readonly version: string;
  readonly url: string | null;
  readonly path: string;
  readonly published: boolean;
}

function document(version: string, url: string | undefined, path: string): LegalDocument {
  return {
    version,
    url: url ?? null,
    path,
    published: typeof url === 'string' && url.length > 0,
  };
}

/**
 * Machine-readable legal entry points. A document without a configured live
 * URL is reported as unpublished so a client hides the link instead of opening
 * a dead page. The shape is final: setting TERMS_URL, PRIVACY_URL,
 * COMMUNITY_GUIDELINES_URL, SUPPORT_URL and ACCOUNT_DELETION_URL publishes the
 * links without a client release.
 */
@Controller('v1')
export class LegalController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Public()
  @Get('legal')
  legal() {
    return {
      terms: document(this.config.termsVersion, this.config.termsUrl, '/legal/terms'),
      privacy: document(this.config.privacyVersion, this.config.privacyUrl, '/legal/privacy'),
      community_guidelines: document(
        this.config.termsVersion,
        this.config.communityGuidelinesUrl,
        '/legal/community-guidelines',
      ),
      support: {
        email: this.config.supportEmail,
        url: this.config.supportUrl ?? null,
        path: '/support',
        published: Boolean(this.config.supportUrl),
      },
      account_deletion: {
        url: this.config.accountDeletionUrl ?? null,
        path: '/delete-account',
        published: Boolean(this.config.accountDeletionUrl),
      },
      minimum_age: 18,
      generated_at: new Date().toISOString(),
    };
  }
}
