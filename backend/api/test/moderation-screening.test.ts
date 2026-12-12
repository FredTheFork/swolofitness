import { createTestConfig } from '@swolo/platform';
import type { Database } from '@swolo/platform';
import {
  createModerationProvider,
  HttpModerationProvider,
  LocalModerationProvider,
  matchesSignature,
} from '../src/common/moderation/moderation-provider.js';
import { ModerationService } from '../src/common/moderation/moderation.service.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(16),
]);

const input = {
  mediaId: '018f0000-0000-7000-8000-000000000001',
  purpose: 'post',
  contentType: 'image/jpeg',
  bytes: JPEG,
};

describe('media signature screening', () => {
  it('matches known containers and rejects a mismatch', () => {
    expect(matchesSignature(JPEG, 'image/jpeg')).toBe(true);
    expect(matchesSignature(PNG, 'image/png')).toBe(true);
    expect(matchesSignature(PNG, 'image/jpeg')).toBe(false);
    expect(matchesSignature(Buffer.from('<script>alert(1)</script>'), 'image/jpeg')).toBe(false);
  });

  it('rejects a file whose bytes do not match the declared type', async () => {
    const provider = new LocalModerationProvider();
    const verdict = await provider.screenMedia({ ...input, bytes: PNG });
    expect(verdict.decision).toBe('reject');
    expect(verdict.labels).toContain('file_signature_mismatch');
  });

  it('approves a structurally valid file in the local adapter', async () => {
    const verdict = await new LocalModerationProvider().screenMedia(input);
    expect(verdict.decision).toBe('approve');
    expect(verdict.provider).toBe('local');
  });
});

describe('licensed moderation provider', () => {
  const config = createTestConfig({
    MODERATION_DRIVER: 'licensed',
    MODERATION_API_URL: 'https://moderation.example/check',
    MODERATION_API_KEY: 'key',
  });

  it('is selected by configuration', () => {
    expect(createModerationProvider(config)).toBeInstanceOf(HttpModerationProvider);
    expect(
      createModerationProvider(createTestConfig()).name,
    ).toBe('local');
  });

  it('maps an allow verdict and clamps the score', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({ decision: 'approve', labels: ['safe'], score: 1.8, reason: null }),
    });
    const original = global.fetch;
    global.fetch = fetchMock as unknown as typeof fetch;
    try {
      const verdict = await new HttpModerationProvider(config).screenMedia(input);
      expect(verdict).toMatchObject({ decision: 'approve', labels: ['safe'], score: 1 });
      const call = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(call[0]).toBe('https://moderation.example/check');
      expect((call[1].headers as Record<string, string>).authorization).toBe('Bearer key');
    } finally {
      global.fetch = original;
    }
  });

  it('rejects an unrecognised decision instead of guessing', async () => {
    const original = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ decision: 'maybe' }),
    }) as unknown as typeof fetch;
    try {
      await expect(new HttpModerationProvider(config).screenMedia(input)).rejects.toThrow(
        'unrecognised decision',
      );
    } finally {
      global.fetch = original;
    }
  });

  it('fails closed when the provider is unavailable', async () => {
    const original = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: () => Promise.resolve({}),
    }) as unknown as typeof fetch;
    try {
      const service = new ModerationService({} as Database, config);
      const verdict = await service.evaluateMedia(input);
      expect(verdict.decision).toBe('review');
      expect(verdict.labels).toContain('provider_error');
    } finally {
      global.fetch = original;
    }
  });
});
