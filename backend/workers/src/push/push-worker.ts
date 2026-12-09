import { Database, type AppConfig } from '@swolo/platform';
import type { Logger } from 'pino';
import { PushNotConfiguredError, sendApns, sendFcm, type PushMessage } from './push-adapters.js';

interface PendingDelivery {
  id: string;
  recipient_id: string;
  type: string;
  payload: Record<string, unknown>;
  push_preview: boolean;
  attempts: number;
}

interface TokenRow {
  token: string;
  platform: 'ios' | 'android';
}

const TICK_MS = 5_000;
const BATCH = 25;

function titleFor(type: string): string {
  if (type.startsWith('message') || type.startsWith('conversation')) return 'SWOLO message';
  if (type.startsWith('booking') || type.startsWith('payment')) return 'SWOLO booking';
  if (type.startsWith('event') || type.startsWith('rsvp') || type.startsWith('waitlist')) {
    return 'SWOLO event';
  }
  if (type.startsWith('club') || type.startsWith('crew')) return 'SWOLO community';
  if (type.startsWith('moment')) return 'SWOLO Moment';
  if (type.startsWith('safety') || type.startsWith('moderation')) return 'SWOLO safety';
  return 'SWOLO';
}

function bodyFor(item: PendingDelivery): string {
  if (!item.push_preview) {
    if (item.type.startsWith('message')) return 'New message';
    if (item.type.startsWith('moment')) return 'New Moment';
    return 'New activity';
  }
  const preview = item.payload.preview;
  return typeof preview === 'string' && preview.length > 0 ? preview.slice(0, 120) : 'New activity';
}

function dataFor(item: PendingDelivery): Record<string, string> {
  const data: Record<string, string> = { type: item.type };
  for (const key of [
    'conversation_id',
    'message_id',
    'post_id',
    'moment_id',
    'club_id',
    'crew_id',
    'event_id',
    'booking_id',
    'deep_link',
    'category',
  ]) {
    const value = item.payload[key];
    if (typeof value === 'string') data[key] = value;
  }
  return data;
}

function tokenIsInvalid(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  return /APNs (404|410)|BadDeviceToken|DeviceTokenNotForTopic|Unregistered|FCM 404|UNREGISTERED/i.test(
    message,
  );
}

/**
 * At-least-once push worker. Providers are optional: when credentials are
 * absent a delivery is suppressed with an explicit reason rather than reported
 * as sent. The in-app notification is already durable.
 */
export class PushWorker {
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
    private readonly database = new Database({
      connectionString: config.databaseUrl,
      applicationName: 'swolo-worker-push',
      maxConnections: 2,
    }),
  ) {}

  async start(): Promise<void> {
    await this.database.query(
      `UPDATE notification_delivery
          SET state = 'pending', updated_at = now()
        WHERE channel = 'push' AND state = 'pending' AND attempts < 3`,
    );
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
    await this.tick();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.database.close();
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const pending = await this.database.query<PendingDelivery>(
        `SELECT nd.id, n.recipient_id, n.type, n.payload,
                COALESCE(np.push_preview, true) AS push_preview, nd.attempts
           FROM notification_delivery nd
           JOIN notification n ON n.id = nd.notification_id
           LEFT JOIN notification_preference np
             ON np.user_id = n.recipient_id
            AND np.category = n.dedupe_bucket
          WHERE nd.channel = 'push' AND nd.state = 'pending' AND nd.attempts < 3
            AND nd.deliver_after <= now()
          ORDER BY nd.deliver_after, nd.created_at
          LIMIT $1`,
        [BATCH],
      );
      for (const delivery of pending.rows) {
        await this.deliver(delivery);
      }
    } catch (error: unknown) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : 'unknown push error' },
        'push worker tick failed',
      );
    } finally {
      this.running = false;
    }
  }

  private async deliver(delivery: PendingDelivery): Promise<void> {
    const tokens = await this.database.query<TokenRow>(
      `SELECT token, platform FROM push_token
        WHERE user_id = $1 AND is_valid ORDER BY last_seen_at DESC LIMIT 3`,
      [delivery.recipient_id],
    );
    if (tokens.rows.length === 0) {
      const nextAttempt = delivery.attempts + 1;
      await this.database.query(
        `UPDATE notification_delivery
            SET state = $2, attempts = attempts + 1,
                deliver_after = CASE WHEN $2 = 'pending' THEN now() + interval '15 minutes' ELSE deliver_after END,
                last_error = 'no registered device token', updated_at = now()
          WHERE id = $1`,
        [delivery.id, nextAttempt >= 3 ? 'failed' : 'pending'],
      );
      return;
    }
    const messageBase = {
      title: titleFor(delivery.type),
      body: bodyFor(delivery),
      data: dataFor(delivery),
    };
    let lastError = '';
    for (const token of tokens.rows) {
      const message: PushMessage = { ...messageBase, token: token.token, platform: token.platform };
      try {
        if (token.platform === 'ios') await sendApns(message);
        else await sendFcm(message);
        await this.database.query(
          `UPDATE notification_delivery
              SET state = 'sent', attempts = attempts + 1, last_error = NULL,
                  provider_reference = $2, updated_at = now()
            WHERE id = $1`,
          [delivery.id, `${token.platform}:${token.token.slice(-12)}`],
        );
        return;
      } catch (error: unknown) {
        lastError = error instanceof Error ? error.message : 'push failed';
        if (error instanceof PushNotConfiguredError) {
          await this.database.query(
            `UPDATE notification_delivery
                SET state = 'suppressed', attempts = attempts + 1,
                    last_error = $2, updated_at = now()
              WHERE id = $1`,
            [delivery.id, lastError],
          );
          return;
        }
        if (tokenIsInvalid(error)) {
          await this.database.query(
            'UPDATE push_token SET is_valid = false WHERE token = $1',
            [token.token],
          ).catch(() => undefined);
        }
      }
    }
    const state = delivery.attempts + 1 >= 3 ? 'failed' : 'pending';
    await this.database.query(
      `UPDATE notification_delivery
          SET state = $2, attempts = attempts + 1, last_error = $3,
              deliver_after = CASE WHEN $2 = 'pending' THEN now() + interval '2 minutes' ELSE deliver_after END,
              updated_at = now()
        WHERE id = $1`,
      [delivery.id, state, lastError.slice(0, 500)],
    );
    void this.config;
  }
}
