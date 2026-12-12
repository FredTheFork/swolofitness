import { Redis } from 'ioredis';
import { Worker, type Job } from 'bullmq';
import { pino, type Logger } from 'pino';
import {
  AwsCredentialProvider,
  SqsClient,
  SqsConsumer,
  type AppConfig,
} from '@swolo/platform';
import { SesEmailAdapter } from './adapters/ses-email.adapter.js';
import { SmtpEmailAdapter, type EmailMessage } from './adapters/smtp-email.adapter.js';
import { EmailNotificationWorker } from './notifications/email-worker.js';
import { PushWorker } from './push/push-worker.js';

export const SYSTEM_QUEUE = 'system';
export const DOMAIN_QUEUE = 'swolo';
export const HEARTBEAT_INTERVAL_MS = 5_000;
export const HEARTBEAT_TTL_SECONDS = 30;

interface EmailJob {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly from?: string;
}

interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
  close(): void;
}

export function heartbeatKey(config: AppConfig): string {
  return `swolo:${config.appEnv}:worker:heartbeat`;
}

export interface WorkerRuntime {
  start(): Promise<void>;
  stop(): Promise<void>;
}

function closeWithin<T>(work: Promise<T>, milliseconds: number): Promise<T | void> {
  return Promise.race([
    work,
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, milliseconds);
      timer.unref();
    }),
  ]);
}

function queueOptions(redisUrl: string, connectionName: string) {
  const parsed = new URL(redisUrl);
  const db = parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : undefined;
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    db,
    maxRetriesPerRequest: null,
    connectionName,
  };
}

function withTimeout<T>(work: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    work,
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds);
      timer.unref();
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/** Validates a job payload, whatever transport carried it. */
function emailJob(data: unknown): EmailJob {
  const candidate = (data ?? {}) as Partial<EmailJob>;
  if (
    typeof candidate.to !== 'string' ||
    !/^[^\r\n]+@[^\r\n]+\.[^\r\n]+$/.test(candidate.to) ||
    typeof candidate.subject !== 'string' ||
    /[\r\n]/.test(candidate.subject) ||
    typeof candidate.text !== 'string'
  ) {
    throw new Error('email.send job has an invalid payload');
  }
  return {
    to: candidate.to,
    subject: candidate.subject,
    text: candidate.text,
    ...(typeof candidate.from === 'string' && !/[\r\n]/.test(candidate.from)
      ? { from: candidate.from }
      : {}),
  };
}

function sqsCredentials(): AwsCredentialProvider {
  return new AwsCredentialProvider(
    process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
      ? {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
          ...(process.env.AWS_SESSION_TOKEN
            ? { sessionToken: process.env.AWS_SESSION_TOKEN }
            : {}),
        }
      : undefined,
  );
}

export function createWorkerRuntime(
  config: AppConfig,
  logger: Logger = pino({
    level: config.logLevel,
    base: {
      service: `${config.otelServiceName}-worker`,
      environment: config.appEnv,
    },
  }),
): WorkerRuntime {
  let heartbeat: Redis | undefined;
  let queueWorker: Worker | undefined;
  let domainWorker: Worker | undefined;
  let mailer: EmailTransport | undefined;
  let push: PushWorker | undefined;
  let notificationEmail: EmailNotificationWorker | undefined;
  let sqsConsumer: SqsConsumer | undefined;
  let timer: NodeJS.Timeout | undefined;

  async function beat(): Promise<void> {
    if (!heartbeat) {
      return;
    }
    await heartbeat.set(
      heartbeatKey(config),
      JSON.stringify({ status: 'ready', at: new Date().toISOString() }),
      'EX',
      HEARTBEAT_TTL_SECONDS,
    );
  }

  function transport(): EmailTransport {
    if (!mailer) {
      mailer =
        config.emailDriver === 'ses'
          ? new SesEmailAdapter(config)
          : new SmtpEmailAdapter(config);
    }
    return mailer;
  }

  async function deliverEmail(data: unknown): Promise<void> {
    const email = emailJob(data);
    await transport().send({
      from: email.from ?? config.emailFrom,
      to: email.to,
      subject: email.subject,
      text: email.text,
    });
    // Subject and recipient are operational metadata; the body and any link
    // token are deliberately never logged.
    logger.info({ to: email.to, subject: email.subject }, 'transactional email delivered');
  }

  async function stop(): Promise<void> {
    if (sqsConsumer) {
      const consumer = sqsConsumer;
      sqsConsumer = undefined;
      await closeWithin(consumer.stop(), 3_000).catch(() => undefined);
    }
    if (push) {
      await closeWithin(push.stop(), 2_000).catch(() => undefined);
      push = undefined;
    }
    if (notificationEmail) {
      await closeWithin(notificationEmail.stop(), 2_000).catch(() => undefined);
      notificationEmail = undefined;
    }
    if (timer) {
      clearInterval(timer);
      timer = undefined;
    }
    if (queueWorker) {
      const worker = queueWorker;
      queueWorker = undefined;
      await closeWithin(worker.close(), 2_000).catch(() => undefined);
      await closeWithin(worker.disconnect(), 2_000).catch(() => undefined);
    }
    if (domainWorker) {
      const worker = domainWorker;
      domainWorker = undefined;
      await closeWithin(worker.close(), 2_000).catch(() => undefined);
      await closeWithin(worker.disconnect(), 2_000).catch(() => undefined);
    }

    mailer?.close();
    mailer = undefined;
    if (heartbeat) {
      const client = heartbeat;
      heartbeat = undefined;
      await closeWithin(
        client.del(heartbeatKey(config)).catch(() => undefined),
        500,
      );
      client.disconnect();
    }
  }

  function startSqsConsumer(): void {
    if (!config.sqsQueueUrl || !config.sqsRegion) {
      throw new Error('QUEUE_DRIVER=sqs requires SQS_QUEUE_URL and SQS_REGION');
    }
    const client = new SqsClient({
      queueUrl: config.sqsQueueUrl,
      region: config.sqsRegion,
      credentials: sqsCredentials(),
    });
    sqsConsumer = new SqsConsumer(client);
    sqsConsumer.start(async (message) => {
      let parsed: { name?: unknown; payload?: unknown };
      try {
        parsed = JSON.parse(message.body) as typeof parsed;
      } catch {
        throw new Error('SQS job body is not JSON');
      }
      if (parsed.name !== 'email.send') {
        throw new Error(`Unknown domain job: ${String(parsed.name)}`);
      }
      await deliverEmail(parsed.payload);
    });
  }

  return {
    async start() {
      try {
        heartbeat = new Redis(config.redisUrl, {
          maxRetriesPerRequest: 1,
          connectTimeout: 3_000,
          connectionName: 'swolo-worker-heartbeat',
        });
        heartbeat.on('error', (error) => {
          logger.warn({ err: error }, 'worker heartbeat Redis error');
        });
        await heartbeat.ping();

        queueWorker = new Worker(
          SYSTEM_QUEUE,
          (job: Job) => {
            if (job.name !== 'system.probe') {
              throw new Error(`Unknown system job: ${job.name}`);
            }
            return Promise.resolve({ worker: 'ready', at: new Date().toISOString() });
          },
          {
            connection: queueOptions(config.redisUrl, 'swolo-worker-system'),
            concurrency: 1,
            maxStalledCount: 2,
          },
        );

        if (config.queueDriver === 'sqs') {
          startSqsConsumer();
        } else {
          domainWorker = new Worker(
            DOMAIN_QUEUE,
            async (job: Job) => {
              if (job.name !== 'email.send') {
                throw new Error(`Unknown domain job: ${job.name}`);
              }
              await deliverEmail(job.data);
              return { delivered: true };
            },
            {
              connection: queueOptions(config.redisUrl, 'swolo-worker-domain'),
              concurrency: 5,
              maxStalledCount: 2,
            },
          );
        }

        queueWorker.on('failed', (job, error) => {
          logger.error({ jobId: job?.id, jobName: job?.name, err: error }, 'worker job failed');
        });
        queueWorker.on('error', (error) => {
          logger.error({ err: error }, 'worker queue error');
        });
        domainWorker?.on('failed', (job, error) => {
          logger.error({ jobId: job?.id, jobName: job?.name, err: error }, 'email job failed');
        });
        domainWorker?.on('error', (error) => {
          logger.error({ err: error }, 'email queue error');
        });

        await withTimeout(
          Promise.all([
            queueWorker.waitUntilReady(),
            ...(domainWorker ? [domainWorker.waitUntilReady()] : []),
          ]),
          10_000,
          'worker queues did not become ready within 10s',
        );
        push = new PushWorker(config, logger);
        await push.start();
        notificationEmail = new EmailNotificationWorker(config, logger);
        await notificationEmail.start();
        await beat();
        timer = setInterval(() => {
          void beat().catch((error: unknown) => {
            logger.warn(
              { err: error instanceof Error ? error.message : 'unknown' },
              'worker heartbeat failed',
            );
          });
        }, HEARTBEAT_INTERVAL_MS);
        timer.unref();
        logger.info(
          {
            queues:
              config.queueDriver === 'sqs'
                ? ['sqs', SYSTEM_QUEUE]
                : [SYSTEM_QUEUE, DOMAIN_QUEUE],
            heartbeatKey: heartbeatKey(config),
          },
          'SWOLO worker ready',
        );
      } catch (error) {
        // Partial startup must not leave Redis clients keeping the process
        // alive. Close them before rethrowing to the process entrypoint.
        await stop();
        throw error;
      }
    },

    stop,
  };
}
