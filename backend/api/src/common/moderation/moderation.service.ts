import { Inject, Injectable, Logger } from '@nestjs/common';
import { Database, type AppConfig } from '@swolo/platform';
import { AppError, Errors } from '../app-error.js';
import { APP_CONFIG } from '../../tokens.js';
import {
  createModerationProvider,
  type MediaScreeningVerdict,
  type ModerationProvider,
} from './moderation-provider.js';

/**
 * Baseline text and media screening. The text filter is conservative and
 * explainable; a rejected post is never published. Media is approved only when
 * the configured screening provider returns an approval. A provider failure
 * leaves the asset pending, which the publication gate rejects.
 *
 * The local adapter is structural and is refused in production; the licensed
 * adapter classifies the file and is required there.
 */
@Injectable()
export class ModerationService {
  private readonly logger = new Logger(ModerationService.name);
  private readonly provider: ModerationProvider;

  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.provider = createModerationProvider(config);
  }

  private static readonly BLOCKED_PATTERNS: readonly RegExp[] = [
    /\b(?:kill|murder)\s+(?:you|him|her|them)\b/i,
    /\b(?:child|minor)\s+(?:porn|sexual)\b/i,
    /\b(?:buy|sell)\s+(?:fentanyl|meth|heroin|cocaine)\b/i,
    /\b(?:swat|dox)\s+(?:you|him|her|them)\b/i,
  ];

  screenText(body: string): { state: 'approved' | 'rejected'; reason: string | null } {
    for (const pattern of ModerationService.BLOCKED_PATTERNS) {
      if (pattern.test(body)) {
        return { state: 'rejected', reason: 'baseline_text_policy' };
      }
    }
    return { state: 'approved', reason: null };
  }

  private allowedStates(): readonly string[] {
    return this.config.moderationDriver === 'licensed'
      ? ['approved']
      : ['approved', 'not_required'];
  }

  async assertPublishable(userId: string, body: string, mediaIds: readonly string[]): Promise<void> {
    const text = this.screenText(body);
    if (text.state === 'rejected') {
      throw new AppError(422, 'content_rejected', 'This content is not allowed');
    }
    if (mediaIds.length === 0) return;
    const media = await this.database.query<{
      id: string;
      status: string;
      moderation_state: string;
      owner_id: string;
    }>(
      `SELECT id, status, moderation_state, owner_id FROM media_asset
        WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL`,
      [mediaIds],
    );
    if (media.rows.length !== new Set(mediaIds).size) {
      throw Errors.validation([
        { field: 'media_ids', code: 'invalid_value', message: 'one or more media items do not exist' },
      ]);
    }
    const allowed = this.allowedStates();
    for (const asset of media.rows) {
      if (asset.owner_id !== userId) {
        throw Errors.validation([
          { field: 'media_ids', code: 'invalid_value', message: 'one or more media items are not yours' },
        ]);
      }
      if (asset.status !== 'ready') {
        throw Errors.conflict('media_not_ready', 'Wait for media processing to finish before publishing');
      }
      if (!allowed.includes(asset.moderation_state)) {
        throw new AppError(422, 'media_pending_review', 'One or more media items are not approved');
      }
    }
  }

  /**
   * Runs the configured provider. A failure is returned as `review`, never as
   * an approval, and is logged without file content.
   */
  async evaluateMedia(input: {
    readonly mediaId: string;
    readonly purpose: string;
    readonly contentType: string;
    readonly bytes: Buffer;
  }): Promise<MediaScreeningVerdict> {
    try {
      return await this.provider.screenMedia(input);
    } catch (error: unknown) {
      this.logger.warn(
        {
          mediaId: input.mediaId,
          provider: this.provider.name,
          err: error instanceof Error ? error.message : 'unknown',
        },
        'media screening failed; the asset stays pending',
      );
      return {
        decision: 'review',
        labels: ['provider_error'],
        score: null,
        reason: 'Screening could not complete',
        provider: this.provider.name,
      };
    }
  }
}
