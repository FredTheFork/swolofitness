import { Inject, Injectable } from '@nestjs/common';
import { Database } from '@swolo/platform';
import { AppError, Errors } from '../app-error.js';

/**
 * Baseline text and media screening. The text filter is deliberately
 * conservative and explainable; a rejected post is never published. Media is
 * only publishable when the processing pipeline marked it approved (or when the
 * local structural adapter marked it not_required). This is not an ML safety
 * classifier, and it is not represented as one.
 */
@Injectable()
export class ModerationService {
  constructor(@Inject(Database) private readonly database: Database) {}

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
    for (const asset of media.rows) {
      if (asset.owner_id !== userId) {
        throw Errors.validation([
          { field: 'media_ids', code: 'invalid_value', message: 'one or more media items are not yours' },
        ]);
      }
      if (asset.status !== 'ready') {
        throw Errors.conflict('media_not_ready', 'Wait for media processing to finish before publishing');
      }
      if (!['approved', 'not_required'].includes(asset.moderation_state)) {
        throw new AppError(422, 'media_pending_review', 'One or more media items are not approved');
      }
    }
  }

  async screenMedia(mediaId: string): Promise<'approved' | 'rejected'> {
    const result = await this.database.query<{ content_type: string }>(
      'SELECT content_type FROM media_asset WHERE id = $1',
      [mediaId],
    );
    const type = result.rows[0]?.content_type ?? '';
    // Structural screening: only browser-decodable, non-script media types are
    // accepted. A provider adapter can replace this decision without changing
    // the publication gate.
    if (type.startsWith('image/') || type.startsWith('video/')) return 'approved';
    return 'rejected';
  }
}
