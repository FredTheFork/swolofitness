import { Inject, Injectable, Logger } from '@nestjs/common';
import { Database, LocalStore, transcodeVideo, uuidv7 } from '@swolo/platform';
import sharp from 'sharp';
import { ModerationService } from '../common/moderation/moderation.service.js';
import type { MediaScreeningVerdict } from '../common/moderation/moderation-provider.js';

interface AssetRow {
  id: string;
  purpose: string;
  content_type: string;
  storage_key: string;
  byte_size: string;
}

interface VariantSpec {
  readonly variant: 'thumb' | 'small' | 'medium' | 'large' | 'poster' | 'playback';
  readonly storageKey: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly codec: string;
  readonly byteSize: number;
}

@Injectable()
export class MediaProcessingService {
  private readonly logger = new Logger(MediaProcessingService.name);

  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(LocalStore) private readonly store: LocalStore,
    @Inject(ModerationService) private readonly moderation: ModerationService,
  ) {}

  /**
   * Decodes the original, strips metadata, creates size variants and a
   * thumbnail, and records the processing job. A failed decode leaves the asset
   * retryable rather than publishing an unvalidated file.
   */
  async process(mediaId: string): Promise<void> {
    const result = await this.database.query<AssetRow>(
      `SELECT id, purpose, content_type, storage_key, byte_size
         FROM media_asset WHERE id = $1 AND deleted_at IS NULL`,
      [mediaId],
    );
    const asset = result.rows[0];
    if (!asset) return;
    const jobId = uuidv7();
    await this.database.query(
      `INSERT INTO media_processing_job (id, media_id, kind, state)
       VALUES ($1, $2, 'probe', 'running')`,
      [jobId, mediaId],
    );
    try {
      const original = await this.store.read('media', asset.storage_key);
      await this.database.query(
        "UPDATE media_asset SET status = 'processing', updated_at = now() WHERE id = $1",
        [mediaId],
      );

      // Screen the original before publishing or spending time on variants.
      // A rejection is final for this upload; an inconclusive verdict keeps the
      // asset pending, which no post, message or profile may publish.
      const verdict = await this.moderation.evaluateMedia({
        mediaId,
        purpose: asset.purpose,
        contentType: asset.content_type,
        bytes: original,
      });
      if (verdict.decision === 'reject') {
        await this.database.query(
          `UPDATE media_asset
              SET status = 'rejected', moderation_state = 'rejected', rejection_code = $2,
                  updated_at = now()
            WHERE id = $1`,
          [mediaId, verdict.reason?.slice(0, 120) ?? 'screening_rejected'],
        );
        await this.database.query(
          `UPDATE media_processing_job SET state = 'failed', last_error = $2, updated_at = now()
            WHERE id = $1`,
          [jobId, 'screening_rejected'],
        );
        return;
      }
      if (verdict.decision === 'review') {
        await this.database.query(
          `UPDATE media_asset
              SET status = 'ready', moderation_state = 'pending', rejection_code = 'pending_review',
                  updated_at = now()
            WHERE id = $1`,
          [mediaId],
        );
        await this.database.query(
          `UPDATE media_processing_job SET state = 'failed', last_error = $2, updated_at = now()
            WHERE id = $1`,
          [jobId, 'pending_human_review'],
        );
        return;
      }

      if (asset.content_type.startsWith('image/')) {
        await this.image(mediaId, asset, original, verdict);
      } else if (asset.content_type.startsWith('video/')) {
        await this.video(mediaId, asset, original, verdict);
      } else {
        throw new Error('Unsupported media type');
      }
      await this.database.query(
        `UPDATE media_processing_job SET state = 'done', updated_at = now() WHERE id = $1`,
        [jobId],
      );
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'unknown media error';
      this.logger.warn({ mediaId, err: message }, 'media processing failed');
      await this.database.query(
        `UPDATE media_processing_job
            SET state = 'failed', attempts = attempts + 1, last_error = $2, updated_at = now()
          WHERE id = $1`,
        [jobId, message.slice(0, 500)],
      );
      await this.database.query(
        "UPDATE media_asset SET status = 'uploaded', updated_at = now() WHERE id = $1",
        [mediaId],
      );
    }
  }

  private async image(
    mediaId: string,
    asset: AssetRow,
    original: Buffer,
    verdict: MediaScreeningVerdict,
  ): Promise<void> {
    const pipeline = sharp(original, { failOn: 'error', limitInputPixels: 80_000_000 }).rotate();
    const metadata = await pipeline.metadata();
    if (!metadata.width || !metadata.height) throw new Error('Image has no decodable dimensions');
    const extension = asset.content_type === 'image/png' ? '.png' : asset.content_type === 'image/webp' ? '.webp' : '.jpg';
    const specs: VariantSpec[] = [];
    const sizes: { variant: 'thumb' | 'small' | 'medium' | 'large'; width: number }[] = [
      { variant: 'thumb', width: 320 },
      { variant: 'small', width: 640 },
      { variant: 'medium', width: 1080 },
      { variant: 'large', width: 1600 },
    ];
    for (const size of sizes) {
      const output = await sharp(original, { failOn: 'error', limitInputPixels: 80_000_000 })
        .rotate()
        .resize({ width: size.width, withoutEnlargement: true })
        .toFormat(extension === '.png' ? 'png' : extension === '.webp' ? 'webp' : 'jpeg', {
          quality: 82,
          compressionLevel: 9,
        })
        .toBuffer({ resolveWithObject: true });
      const key = `${mediaId}-${size.variant}${extension}`;
      await this.store.write('media', key, output.data);
      specs.push({
        variant: size.variant,
        storageKey: key,
        width: output.info.width,
        height: output.info.height,
        codec: asset.content_type,
        byteSize: output.data.byteLength,
      });
    }
    await this.persist(mediaId, asset, metadata.width, metadata.height, null, specs, verdict);
  }

  private async video(
    mediaId: string,
    asset: AssetRow,
    original: Buffer,
    verdict: MediaScreeningVerdict,
  ): Promise<void> {
    const transcoded = await transcodeVideo(original);
    const playbackKey = `${mediaId}-playback.mp4`;
    const posterKey = `${mediaId}-poster.jpg`;
    await this.store.write('media', playbackKey, transcoded.playback);
    await this.store.write('media', posterKey, transcoded.poster);
    await this.persist(
      mediaId,
      asset,
      transcoded.width,
      transcoded.height,
      transcoded.durationMs,
      [
        {
          variant: 'playback',
          storageKey: playbackKey,
          width: transcoded.width,
          height: transcoded.height,
          codec: 'video/mp4; codecs="avc1.64001f, mp4a.40.2"',
          byteSize: transcoded.playback.byteLength,
        },
        {
          variant: 'poster',
          storageKey: posterKey,
          width: 640,
          height:
            transcoded.width && transcoded.height
              ? Math.round((640 * transcoded.height) / transcoded.width)
              : null,
          codec: 'image/jpeg',
          byteSize: transcoded.poster.byteLength,
        },
      ],
      verdict,
    );
  }

  private async persist(
    mediaId: string,
    asset: AssetRow,
    width: number | null,
    height: number | null,
    durationMs: number | null,
    specs: readonly VariantSpec[],
    verdict: MediaScreeningVerdict,
  ): Promise<void> {
    await this.database.transaction(async (client) => {
      for (const spec of specs) {
        await client.query(
          `INSERT INTO media_variant
             (id, media_id, variant, storage_key, width, height, codec, byte_size)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (media_id, variant) DO UPDATE SET
             storage_key = EXCLUDED.storage_key, width = EXCLUDED.width,
             height = EXCLUDED.height, codec = EXCLUDED.codec,
             byte_size = EXCLUDED.byte_size`,
          [uuidv7(), mediaId, spec.variant, spec.storageKey, spec.width, spec.height, spec.codec, spec.byteSize],
        );
      }
      await client.query(
        `UPDATE media_asset
            SET status = 'ready', width = $2, height = $3, duration_ms = $4,
                moderation_state = $5, rejection_code = $6, updated_at = now()
          WHERE id = $1`,
        [
          mediaId,
          width,
          height,
          durationMs,
          verdict.decision === 'approve' ? 'approved' : 'pending',
          verdict.reason?.slice(0, 120) ?? null,
        ],
      );
      await client.query(
        `INSERT INTO media_processing_job (id, media_id, kind, state)
         VALUES ($1, $2, 'thumbnail', 'done')`,
        [uuidv7(), mediaId],
      );
    });
    void asset;
  }
}
