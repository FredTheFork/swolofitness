import type { AppConfig } from '@swolo/platform';

/**
 * Media-screening port. The provider decides whether an uploaded file may be
 * published. It never decides ownership, size, type or checksum; those are
 * validated before it is called.
 *
 * A provider failure is not an approval. The caller stores `pending`, which
 * the publication gate rejects, so the asset stays invisible until a verdict
 * exists.
 */
export type ModerationDecision = 'approve' | 'reject' | 'review';

export interface MediaScreeningVerdict {
  readonly decision: ModerationDecision;
  readonly labels: readonly string[];
  readonly score: number | null;
  readonly reason: string | null;
  readonly provider: 'local' | 'licensed';
}

export interface MediaScreeningInput {
  readonly mediaId: string;
  readonly purpose: string;
  readonly contentType: string;
  readonly bytes: Buffer;
}

export interface ModerationProvider {
  readonly name: 'local' | 'licensed';
  screenMedia(input: MediaScreeningInput): Promise<MediaScreeningVerdict>;
}

/**
 * Zero-cost structural screening. It verifies that the file signature matches
 * the declared type; it does not classify the content. It is refused in
 * production by configuration when MODERATION_DRIVER=local.
 */
export class LocalModerationProvider implements ModerationProvider {
  readonly name = 'local' as const;

  screenMedia(input: MediaScreeningInput): Promise<MediaScreeningVerdict> {
    const signatureOk = matchesSignature(input.bytes, input.contentType);
    return Promise.resolve(
      signatureOk
        ? {
            decision: 'approve',
            labels: [],
            score: null,
            reason: null,
            provider: 'local',
          }
        : {
            decision: 'reject',
            labels: ['file_signature_mismatch'],
            score: null,
            reason: 'The file does not match its declared media type',
            provider: 'local',
          },
    );
  }
}

export class HttpModerationProvider implements ModerationProvider {
  readonly name = 'licensed' as const;

  constructor(private readonly config: AppConfig) {}

  async screenMedia(input: MediaScreeningInput): Promise<MediaScreeningVerdict> {
    if (!this.config.moderationApiUrl || !this.config.moderationApiKey) {
      throw new Error('The licensed moderation provider is not configured');
    }
    const form = new FormData();
    form.set('media_id', input.mediaId);
    form.set('purpose', input.purpose);
    form.set('content_type', input.contentType);
    form.set(
      'file',
      new Blob([new Uint8Array(input.bytes)], { type: input.contentType }),
      input.mediaId,
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    timer.unref?.();
    let response: Response;
    try {
      response = await fetch(this.config.moderationApiUrl, {
        method: 'POST',
        headers: { authorization: `Bearer ${this.config.moderationApiKey}` },
        body: form,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      throw new Error(`Moderation provider returned ${String(response.status)}`);
    }
    const payload = (await response.json()) as Record<string, unknown>;
    const decision = payload.decision;
    if (decision !== 'approve' && decision !== 'reject' && decision !== 'review') {
      throw new Error('Moderation provider returned an unrecognised decision');
    }
    const labels = Array.isArray(payload.labels)
      ? payload.labels.filter((label): label is string => typeof label === 'string').slice(0, 50)
      : [];
    const score =
      typeof payload.score === 'number' && Number.isFinite(payload.score)
        ? Math.max(0, Math.min(1, payload.score))
        : null;
    return {
      decision,
      labels,
      score,
      reason: typeof payload.reason === 'string' ? payload.reason.slice(0, 500) : null,
      provider: 'licensed',
    };
  }
}

/**
 * True when the first bytes match the declared container. This catches a
 * script or archive uploaded as an image before a decoder ever sees it.
 */
export function matchesSignature(bytes: Buffer, contentType: string): boolean {
  if (bytes.length < 12) return false;
  switch (contentType) {
    case 'image/jpeg':
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/png':
      return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/webp':
      return bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'image/heic':
      return bytes.subarray(4, 8).toString('ascii') === 'ftyp';
    case 'video/mp4':
    case 'video/quicktime':
      return bytes.subarray(4, 8).toString('ascii') === 'ftyp';
    case 'video/webm':
      return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
    default:
      return false;
  }
}

export function createModerationProvider(config: AppConfig): ModerationProvider {
  return config.moderationDriver === 'licensed'
    ? new HttpModerationProvider(config)
    : new LocalModerationProvider();
}
