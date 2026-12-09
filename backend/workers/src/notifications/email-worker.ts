import { Database, type AppConfig } from '@swolo/platform';
import type { Logger } from 'pino';
import { SmtpEmailAdapter } from '../adapters/smtp-email.adapter.js';

interface PendingEmail {
  delivery_id: string;
  type: string;
  payload: Record<string, unknown>;
  email: string;
  attempts: number;
}

const TICK_MS = 10_000;
const BATCH = 25;

function subjectFor(type: string): string {
  if (type.startsWith('booking') || type.startsWith('payment')) return 'Your SWOLO booking update';
  if (type.startsWith('event') || type.startsWith('rsvp') || type.startsWith('waitlist')) {
    return 'Your SWOLO event update';
  }
  if (type.startsWith('club') || type.startsWith('crew')) return 'Your SWOLO community update';
  if (type.startsWith('safety') || type.startsWith('moderation')) return 'Important SWOLO safety update';
  if (type.startsWith('matching') || type.startsWith('partner')) return 'New SWOLO activity match';
  return 'Your SWOLO update';
}

function bodyFor(item: PendingEmail): string {
  const preview =
    typeof item.payload.preview === 'string' && item.payload.preview.length > 0
      ? item.payload.preview.slice(0, 500)
      : 'You have a new update in SWOLO.';
  const deepLink =
    typeof item.payload.deep_link === 'string' ? item.payload.deep_link : 'swolo://notifications';
  const category = typeof item.payload.category === 'string' ? item.payload.category : 'social';
  return [
    preview,
    '',
    `Open SWOLO: ${deepLink}`,
    '',
    `You are receiving this because email notifications are enabled for ${category}.`,
    'Change this at any time in SWOLO Settings > Notifications.',
    'This message was sent automatically; replies are not monitored.',
  ].join('\n');
}

/**
 * Delivers only notification email rows that the preference layer created.
 * The notification itself is already durable before this worker sees it, so an
 * SMTP outage delays email rather than losing the update.
 */
export class EmailNotificationWorker {
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private readonly mailer: SmtpEmailAdapter;
  private readonly database: Database;

  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
    database?: Database,
  ) {
    this.database =
      database ??
      new Database({
        connectionString: config.databaseUrl,
        applicationName: 'swolo-worker-email',
        maxConnections: 2,
      });
    this.mailer = new SmtpEmailAdapter(config);
  }

  async start(): Promise<void> {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
    await this.tick();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.mailer.close();
    await this.database.close();
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const pending = await this.database.query<PendingEmail>(
        `SELECT nd.id AS delivery_id, n.type, n.payload, u.email, nd.attempts
           FROM notification_delivery nd
           JOIN notification n ON n.id = nd.notification_id
           JOIN app_user u ON u.id = n.recipient_id
          WHERE nd.channel = 'email' AND nd.state = 'pending'
            AND nd.attempts < 3 AND nd.deliver_after <= now()
            AND u.status = 'active'
          ORDER BY nd.deliver_after, nd.created_at
          LIMIT $1`,
        [BATCH],
      );
      for (const delivery of pending.rows) {
        await this.deliver(delivery);
      }
    } catch (error: unknown) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : 'unknown email notification error' },
        'notification email worker tick failed',
      );
    } finally {
      this.running = false;
    }
  }

  private async deliver(delivery: PendingEmail): Promise<void> {
    try {
      await this.mailer.send({
        from: this.config.emailFrom,
        to: delivery.email,
        subject: subjectFor(delivery.type),
        text: bodyFor(delivery),
      });
      await this.database.query(
        `UPDATE notification_delivery
            SET state = 'sent', attempts = attempts + 1, last_error = NULL,
                provider_reference = 'smtp', updated_at = now()
          WHERE id = $1`,
        [delivery.delivery_id],
      );
    } catch (error: unknown) {
      const attempts = delivery.attempts + 1;
      await this.database.query(
        `UPDATE notification_delivery
            SET state = $2, attempts = attempts + 1, last_error = $3,
                deliver_after = CASE WHEN $2 = 'pending'
                  THEN now() + ($4 || ' minutes')::interval ELSE deliver_after END,
                updated_at = now()
          WHERE id = $1`,
        [
          delivery.delivery_id,
          attempts >= 3 ? 'failed' : 'pending',
          (error instanceof Error ? error.message : 'email delivery failed').slice(0, 500),
          String(attempts * 5),
        ],
      );
    }
  }
}
