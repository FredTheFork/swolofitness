import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { Database, LocalStore, S3Store, uuidv7, type AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../tokens.js';
import { AppError, Errors } from '../common/app-error.js';
import { MediaProcessingService } from './media-processing.service.js';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic']);
const ALLOWED_VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm']);
const IMAGE_MAX_BYTES = 15 * 1024 * 1024;
const VIDEO_MAX_BYTES = 150 * 1024 * 1024;
const TICKET_TTL_SECONDS = 15 * 60;

export interface CreateUploadInput {
  readonly purpose: string;
  readonly content_type: string;
  readonly byte_size: number;
  readonly checksum_sha256: string;
}

export interface UploadTicketResponse {
  readonly media_id: string;
  readonly upload_url: string;
  readonly method: 'PUT';
  readonly expires_at: string;
  readonly headers: Record<string, string>;
}

interface MediaRow {
  id: string;
  owner_id: string;
  purpose: string;
  status: string;
  content_type: string;
  byte_size: string;
  checksum_sha256: string;
  storage_key: string;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  moderation_state: string;
  rejection_code: string | null;
  created_at: Date;
}

interface VariantRow {
  variant: string;
  storage_key: string;
  width: number | null;
  height: number | null;
}

export interface MediaResponse {
  readonly id: string;
  readonly purpose: string;
  readonly status: string;
  readonly content_type: string;
  readonly byte_size: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly duration_ms: number | null;
  readonly moderation_state: string;
  readonly rejection_code: string | null;
  readonly variants: {
    kind: string;
    url: string;
    width: number | null;
    height: number | null;
    expires_at: string;
  }[];
  readonly created_at: string;
  readonly url: string | null;
}

@Injectable()
export class MediaService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(LocalStore) private readonly store: LocalStore,
    @Inject(MediaProcessingService) private readonly processing: MediaProcessingService,
  ) {}

  private validate(input: CreateUploadInput): void {
    const isImage = ALLOWED_IMAGE_TYPES.has(input.content_type);
    const isVideo = ALLOWED_VIDEO_TYPES.has(input.content_type);
    if (!isImage && !isVideo) {
      throw new AppError(415, 'media_type_rejected', 'That content type is not accepted');
    }
    if (isImage && input.byte_size > IMAGE_MAX_BYTES) {
      throw Errors.validation([
        { field: 'byte_size', code: 'too_large', message: 'images may not exceed 15 MB' },
      ]);
    }
    if (isVideo && input.byte_size > VIDEO_MAX_BYTES) {
      throw Errors.validation([
        { field: 'byte_size', code: 'too_large', message: 'videos may not exceed 150 MB' },
      ]);
    }
    if (!/^[0-9a-f]{64}$/.test(input.checksum_sha256)) {
      throw Errors.validation([
        {
          field: 'checksum_sha256',
          code: 'invalid_value',
          message: 'must be a lowercase SHA-256 hex digest',
        },
      ]);
    }
  }

  async createTicket(
    userId: string,
    input: CreateUploadInput,
    requestOrigin?: string,
  ): Promise<UploadTicketResponse> {
    this.validate(input);
    const mediaId = uuidv7();
    const extension =
      input.content_type === 'image/png'
        ? '.png'
        : input.content_type === 'image/webp'
          ? '.webp'
          : input.content_type === 'video/mp4'
            ? '.mp4'
            : input.content_type === 'video/webm'
              ? '.webm'
              : input.content_type === 'image/heic'
                ? '.heic'
                : input.content_type === 'video/quicktime'
                  ? '.mov'
                  : '.jpg';
    const storageKey = `${mediaId}${extension}`;
    const token = this.store.sign('media', mediaId, TICKET_TTL_SECONDS);
    const expiresAt = new Date(Date.now() + TICKET_TTL_SECONDS * 1000);
    let uploadUrl: string;
    let uploadHeaders: Record<string, string>;
    if (this.store.isLocal) {
      uploadUrl = `${requestOrigin ?? this.config.appOrigin}/_local/storage/${encodeURIComponent(token)}`;
      uploadHeaders = { 'content-type': input.content_type };
    } else {
      const presigned = (this.store as S3Store).presignPut(
        'media',
        storageKey,
        input.content_type,
        TICKET_TTL_SECONDS,
      );
      uploadUrl = presigned.url;
      uploadHeaders = presigned.headers;
    }

    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO media_asset
           (id, owner_id, purpose, status, content_type, byte_size, checksum_sha256, storage_key, visibility)
         VALUES ($1, $2, $3, 'pending', $4, $5, $6, $7, 'private')`,
        [mediaId, userId, input.purpose, input.content_type, input.byte_size, input.checksum_sha256, storageKey],
      );
      await client.query(
        `INSERT INTO media_upload_ticket (media_id, token_hash, content_type, max_bytes, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [mediaId, createHash('sha256').update(token).digest('hex'), input.content_type, input.byte_size, expiresAt],
      );
    });

    return {
      media_id: mediaId,
      upload_url: uploadUrl,
      method: 'PUT',
      expires_at: expiresAt.toISOString(),
      headers: uploadHeaders,
    };
  }

  /** Local adapter only; the route is not mounted in production. */
  async receiveUpload(token: string, body: Buffer, contentType: string): Promise<void> {
    const { reference } = this.store.verify('media', token);
    const result = await this.database.query<MediaRow>(
      `SELECT id, owner_id, purpose, status, content_type, byte_size,
              checksum_sha256, storage_key, width, height, duration_ms,
              moderation_state, rejection_code, created_at
         FROM media_asset WHERE id = $1`,
      [reference],
    );
    const media = result.rows[0];
    if (!media || media.status !== 'pending') {
      throw Errors.notFound('Upload ticket not found');
    }
    const ticketHash = createHash('sha256').update(token).digest('hex');
    const ticket = await this.database.query(
      `SELECT 1 FROM media_upload_ticket
        WHERE media_id = $1 AND token_hash = $2 AND consumed_at IS NULL AND expires_at > now()`,
      [media.id, ticketHash],
    );
    if (ticket.rows.length === 0) {
      throw Errors.notFound('Upload ticket not found or already used');
    }
    if (contentType.split(';', 1)[0] !== media.content_type) {
      throw new AppError(415, 'media_type_rejected', 'Content-Type does not match the ticket');
    }
    if (body.byteLength > Number(media.byte_size)) {
      throw new AppError(413, 'payload_too_large', 'Upload exceeds the declared size');
    }
    if (body.byteLength !== Number(media.byte_size)) {
      throw Errors.validation([
        { field: 'byte_size', code: 'mismatch', message: 'uploaded bytes differ from the ticket' },
      ]);
    }
    const digest = createHash('sha256').update(body).digest('hex');
    if (digest !== media.checksum_sha256) {
      throw new AppError(400, 'checksum_mismatch', 'The uploaded file does not match its checksum');
    }

    await this.store.write('media', media.storage_key, body);
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE media_asset SET status = 'uploaded', updated_at = now() WHERE id = $1`,
        [media.id],
      );
      await client.query(
        'UPDATE media_upload_ticket SET consumed_at = now() WHERE token_hash = $1',
        [ticketHash],
      );
    });
  }

  async complete(
    userId: string,
    mediaId: string,
    requestOrigin?: string,
  ): Promise<MediaResponse> {
    const result = await this.database.query<MediaRow>(
      `SELECT id, owner_id, purpose, status, content_type, byte_size, checksum_sha256,
              storage_key, width, height, duration_ms, moderation_state,
              rejection_code, created_at
         FROM media_asset WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
      [mediaId, userId],
    );
    const media = result.rows[0];
    if (!media) throw Errors.notFound('Media not found');
    const directUpload = !this.store.isLocal && media.status === 'pending';
    if (media.status !== 'uploaded' && media.status !== 'processing' && !directUpload) {
      throw Errors.conflict('conflict', `Media is ${media.status} and cannot be completed`);
    }

    if (directUpload) {
      // The client uploaded directly to object storage, so the API confirms the
      // object and its size before it runs the decoder.
      const object = await (this.store as S3Store).head('media', media.storage_key);
      if (!object) {
        throw Errors.conflict('upload_incomplete', 'The uploaded file was not found in storage');
      }
      if (object.contentLength !== Number(media.byte_size)) {
        throw Errors.validation([
          {
            field: 'byte_size',
            code: 'mismatch',
            message: 'the stored object does not match the declared size',
          },
        ]);
      }
      await this.database.query(
        "UPDATE media_asset SET status = 'uploaded', updated_at = now() WHERE id = $1",
        [media.id],
      );
      await this.database.query(
        'UPDATE media_upload_ticket SET consumed_at = now() WHERE media_id = $1',
        [media.id],
      );
    }

    await this.processing.process(media.id);
    const refreshed = await this.database.query<MediaRow>(
      `SELECT id, owner_id, purpose, status, content_type, byte_size, checksum_sha256,
              storage_key, width, height, duration_ms, moderation_state,
              rejection_code, created_at
         FROM media_asset WHERE id = $1`,
      [media.id],
    );
    return this.toResponse(refreshed.rows[0] ?? media, requestOrigin);
  }

  async get(userId: string, mediaId: string, requestOrigin?: string): Promise<MediaResponse> {
    const result = await this.database.query<MediaRow>(
      `SELECT id, owner_id, purpose, status, content_type, byte_size, checksum_sha256,
              storage_key, width, height, duration_ms, moderation_state,
              rejection_code, created_at
         FROM media_asset WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
      [mediaId, userId],
    );
    const media = result.rows[0];
    if (!media) throw Errors.notFound('Media not found');
    return this.toResponse(media, requestOrigin);
  }

  async delete(userId: string, mediaId: string): Promise<void> {
    const result = await this.database.query<MediaRow>(
      `SELECT id, owner_id, purpose, status, content_type, byte_size, checksum_sha256,
              storage_key, width, height, duration_ms, moderation_state,
              rejection_code, created_at
         FROM media_asset WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
      [mediaId, userId],
    );
    const media = result.rows[0];
    if (!media) throw Errors.notFound('Media not found');
    const usage = await this.database.query('SELECT 1 FROM media_usage WHERE media_id = $1 LIMIT 1', [
      mediaId,
    ]);
    if (usage.rows.length > 0) {
      throw Errors.conflict('conflict', 'Media is still referenced by published content');
    }
    await this.database.query(
      `UPDATE media_asset SET status = 'deleted', deleted_at = now(), updated_at = now() WHERE id = $1`,
      [mediaId],
    );
    await this.store.delete('media', media.storage_key).catch(() => undefined);
  }

  signedUrl(mediaId: string, ttlSeconds = 3600, requestOrigin?: string, variant?: string): string {
    const reference = variant ? `${mediaId}:${variant}` : mediaId;
    const token = this.store.sign('media', reference, ttlSeconds);
    const origin = requestOrigin ?? this.config.appOrigin;
    // Both adapters return an app URL. The local route streams the bytes; the
    // object-storage route redirects to a fresh, short-lived presigned URL.
    return this.store.isLocal
      ? `${origin}/_local/media/${encodeURIComponent(token)}`
      : `${origin}/v1/media/content/${encodeURIComponent(token)}`;
  }

  /**
   * Resolves the opaque media token to a presigned object-storage URL. Only
   * used by the redirect route when STORAGE_DRIVER=s3.
   */
  async presignedContentUrl(token: string): Promise<string> {
    if (this.store.isLocal) throw Errors.notFound();
    const { reference } = this.store.verify('media', token);
    const [mediaId, variant] = reference.split(':', 2);
    const ready = await this.database.query(
      "SELECT 1 FROM media_asset WHERE id = $1 AND status = 'ready' AND deleted_at IS NULL",
      [mediaId],
    );
    if (ready.rows.length === 0) throw Errors.notFound('Media not found');
    let key = `${mediaId}`;
    if (variant) {
      const derivative = await this.database.query<{ storage_key: string }>(
        'SELECT storage_key FROM media_variant WHERE media_id = $1 AND variant = $2',
        [mediaId, variant],
      );
      const row = derivative.rows[0];
      if (!row) throw Errors.notFound('Media variant not found');
      key = row.storage_key;
    } else {
      const original = await this.database.query<{ storage_key: string }>(
        'SELECT storage_key FROM media_asset WHERE id = $1',
        [mediaId],
      );
      key = original.rows[0]?.storage_key ?? `${mediaId}`;
    }
    return (this.store as S3Store).presignGet('media', key, 300);
  }

  async urlIfReady(mediaId: string | null, requestOrigin?: string): Promise<string | null> {
    if (!mediaId) return null;
    const result = await this.database.query(
      "SELECT 1 FROM media_asset WHERE id = $1 AND status = 'ready' AND deleted_at IS NULL",
      [mediaId],
    );
    return result.rows.length > 0
      ? `${requestOrigin ?? this.config.appOrigin}/_local/media/${encodeURIComponent(
          this.store.sign('media', mediaId, 3600),
        )}`
      : null;
  }

  async readForToken(token: string): Promise<{ data: Buffer; contentType: string }> {
    const { reference } = this.store.verify('media', token);
    const [mediaId, variant] = reference.split(':', 2);
    const result = await this.database.query<MediaRow>(
      `SELECT id, owner_id, purpose, status, content_type, byte_size, checksum_sha256,
              storage_key, width, height, duration_ms, moderation_state,
              rejection_code, created_at
         FROM media_asset WHERE id = $1 AND status = 'ready' AND deleted_at IS NULL`,
      [mediaId],
    );
    const media = result.rows[0];
    if (!media) throw Errors.notFound('Media not found');
    if (!variant) {
      return { data: await this.store.read('media', media.storage_key), contentType: media.content_type };
    }
    const derivative = await this.database.query<{ storage_key: string; codec: string | null }>(
      'SELECT storage_key, codec FROM media_variant WHERE media_id = $1 AND variant = $2',
      [mediaId, variant],
    );
    const row = derivative.rows[0];
    if (!row) throw Errors.notFound('Media variant not found');
    return {
      data: await this.store.read('media', row.storage_key),
      contentType: row.codec?.split(';', 1)[0] ?? media.content_type,
    };
  }

  private async toResponse(media: MediaRow, requestOrigin?: string): Promise<MediaResponse> {
    const variants = await this.database.query<VariantRow>(
      `SELECT variant, storage_key, width, height FROM media_variant
        WHERE media_id = $1 ORDER BY variant`,
      [media.id],
    );
    const expiresAt = new Date(Date.now() + 3600_000).toISOString();
    return {
      id: media.id,
      purpose: media.purpose,
      status: media.status,
      content_type: media.content_type,
      byte_size: Number(media.byte_size),
      width: media.width,
      height: media.height,
      duration_ms: media.duration_ms,
      moderation_state: media.moderation_state,
      rejection_code: media.rejection_code,
      variants: variants.rows.map((variant) => ({
        kind: variant.variant,
        url: this.signedUrl(media.id, 3600, requestOrigin, variant.variant),
        width: variant.width,
        height: variant.height,
        expires_at: expiresAt,
      })),
      created_at: media.created_at.toISOString(),
      url: media.status === 'ready' ? this.signedUrl(media.id, 3600, requestOrigin) : null,
    };
  }

  async ownsReadyMedia(userId: string, mediaId: string): Promise<boolean> {
    const result = await this.database.query(
      `SELECT 1 FROM media_asset
        WHERE id = $1 AND owner_id = $2 AND status = 'ready' AND deleted_at IS NULL`,
      [mediaId, userId],
    );
    return result.rows.length > 0;
  }

  async ownsReadyAvatarMedia(userId: string, mediaId: string): Promise<boolean> {
    const result = await this.database.query(
      `SELECT 1 FROM media_asset
        WHERE id = $1 AND owner_id = $2 AND purpose = 'avatar'
          AND status = 'ready' AND deleted_at IS NULL
          AND content_type IN ('image/jpeg', 'image/png', 'image/webp')`,
      [mediaId, userId],
    );
    return result.rows.length > 0;
  }
}
