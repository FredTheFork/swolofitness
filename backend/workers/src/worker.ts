import { Redis } from 'ioredis';
import { Worker, type Job } from 'bullmq';
import { pino, type Logger } from 'pino';
import type { AppConfig } from '@swolo/platform';
import { SmtpEmailAdapter } from './adapters/smtp-email.adapter.js';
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

function emailJob(job: Job): EmailJob {
  const data = job.data as Partial<EmailJob>;
  if (
    typeof data.to !== 'string' ||
    !/^[^\r\n]+@[^\r\n]+\.[^\r\n]+$/.test(data.to) ||
    typeof data.subject !== 'string' ||
    /[\r\n]/.test(data.subject) ||
    typeof data.text !== 'string'
  ) {
    throw new Error('email.send job has an invalid payload');
  }
  return {
    to: data.to,
    subject: data.subject,
    text: data.text,
    ...(typeof data.from === 'string' && !/[\r\n]/.test(data.from) ? { from: data.from } : {}),
  };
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
  let queueConnection: Redis | undefined;
  let domainConnection: Redis | undefined;
  let queueWorker: Worker | undefined;
  let domainWorker: Worker | undefined;
  let mailer: SmtpEmailAdapter | undefined;
  let push: PushWorker | undefined;
  let notificationEmail: EmailNotificationWorker | undefined;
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

  function transport(): SmtpEmailAdapter {
    mailer ??= new SmtpEmailAdapter(config);
    return mailer;
  }

  async function stop(): Promise<void> {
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
    if (queueConnection) {
      queueConnection.disconnect();
      queueConnection = undefined;
    }
    if (domainConnection) {
      domainConnection.disconnect();
      domainConnection = undefined;
    }
    if (mailer) {
      mailer.close();
      mailer = undefined;
    }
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

        queueConnection = new Redis(config.redisUrl, {
          maxRetriesPerRequest: null,
          connectionName: 'swolo-worker-system',
        });
        queueWorker = new Worker(
          SYSTEM_QUEUE,
          (job: Job) => {
            if (job.name !== 'system.probe') {
              throw new Error(`Unknown system job: ${job.name}`);
            }
            return Promise.resolve({ worker: 'ready', at: new Date().toISOString() });
          },
          {
            connection: queueConnection,
            concurrency: 1,
            maxStalledCount: 2,
          },
        );

        domainConnection = new Redis(config.redisUrl, {
          maxRetriesPerRequest: null,
          connectionName: 'swolo-worker-domain',
        });
        domainWorker = new Worker(
          DOMAIN_QUEUE,
          async (job: Job) => {
            if (job.name !== 'email.send') {
              throw new Error(`Unknown domain job: ${job.name}`);
            }
            const email = emailJob(job);
            await transport().send({
              from: email.from ?? config.emailFrom,
              to: email.to,
              subject: email.subject,
              text: email.text,
            });
            // Subject and recipient are operational metadata; the body and any
            // link token are deliberately never logged.
            logger.info({ to: email.to, subject: email.subject }, 'transactional email delivered');
            return { delivered: true };
          },
          {
            connection: domainConnection,
            concurrency: 5,
            maxStalledCount: 2,
          },
        );

        queueWorker.on('failed', (job, error) => {
          logger.error(
            { jobId: job?.id, jobName: job?.name, err: error },
            'worker job failed',
          );
        });
        queueWorker.on('error', (error) => {
          logger.error({ err: error }, 'worker queue error');
        });
        domainWorker.on('failed', (job, error) => {
          logger.error(
            { jobId: job?.id, jobName: job?.name, err: error },
            'email job failed',
          );
        });
        domainWorker.on('error', (error) => {
          logger.error({ err: error }, 'email queue error');
        });

        await withTimeout(
          Promise.all([queueWorker.waitUntilReady(), domainWorker.waitUntilReady()]),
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
            queues: [SYSTEM_QUEUE, DOMAIN_QUEUE],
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
