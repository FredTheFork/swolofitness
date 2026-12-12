import { Inject, Injectable } from '@nestjs/common';
import { AwsCredentialProvider, SqsClient, type AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../../tokens.js';
import type { JobQueue } from './job-queue.js';

/**
 * SQS job producer. The queue URL is the queue's identity: every environment
 * gets its own queue and the API has no queue-creation permission.
 */
@Injectable()
export class SqsJobQueue implements JobQueue {
  private readonly client: SqsClient;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    if (!config.sqsQueueUrl || !config.sqsRegion) {
      throw new Error('QUEUE_DRIVER=sqs requires SQS_QUEUE_URL and SQS_REGION');
    }
    const credentials = new AwsCredentialProvider(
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
    this.client = new SqsClient({
      queueUrl: config.sqsQueueUrl,
      region: config.sqsRegion,
      credentials,
    });
  }

  async enqueue(name: string, payload: Record<string, unknown>): Promise<void> {
    await this.client.send(name, payload);
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}
