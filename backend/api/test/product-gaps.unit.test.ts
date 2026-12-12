import {
  outboxFailureOutcome,
  outboxRetryDelaySeconds,
} from '../src/common/outbox/outbox-dispatcher.js';
import { chooseDeletionAuthorization } from '../src/account/deletion-authorization.js';

describe('outbox retry policy', () => {
  it('backs off exponentially from five seconds', () => {
    expect(outboxRetryDelaySeconds(0)).toBe(5);
    expect(outboxRetryDelaySeconds(1)).toBe(10);
    expect(outboxRetryDelaySeconds(4)).toBe(80);
  });

  it('caps the delay at fifteen minutes', () => {
    expect(outboxRetryDelaySeconds(30)).toBe(900);
  });

  it('retries until the attempt limit and then dead-letters', () => {
    expect(outboxFailureOutcome(1, 'boom')).toEqual({ kind: 'retry', delay_seconds: 10 });
    expect(outboxFailureOutcome(7, 'boom').kind).toBe('retry');
    expect(outboxFailureOutcome(8, 'boom')).toEqual({ kind: 'dead_letter', error: 'boom' });
  });
});

describe('account deletion authorization', () => {
  it('accepts a provider token for a social-only account', () => {
    expect(
      chooseDeletionAuthorization({
        hasPassword: false,
        username: 'rider',
        providedToken: 'provider-jwt',
      }),
    ).toBe('provider_token');
  });

  it('accepts an exact username confirmation without a password', () => {
    expect(
      chooseDeletionAuthorization({
        hasPassword: false,
        username: 'Rider.One',
        confirmUsername: 'rider.one',
      }),
    ).toBe('username_confirmation');
  });

  it('refuses an empty confirmation', () => {
    expect(
      chooseDeletionAuthorization({ hasPassword: true, username: 'rider', confirmUsername: '  ' }),
    ).toBe('required');
    expect(chooseDeletionAuthorization({ hasPassword: true, username: 'rider' })).toBe('required');
  });

  it('refuses a mismatched username', () => {
    expect(
      chooseDeletionAuthorization({
        hasPassword: false,
        username: 'rider',
        confirmUsername: 'someone-else',
      }),
    ).toBe('required');
  });
});
