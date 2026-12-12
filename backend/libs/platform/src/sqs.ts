import { awsErrorMessage, awsJsonRequest } from './aws/http.js';
import type { AwsCredentialProvider } from './aws/credentials.js';

export interface SqsOptions {
  readonly queueUrl: string;
  readonly region: string;
  readonly credentials: AwsCredentialProvider;
}

export interface SqsMessage {
  readonly body: string;
  readonly receiptHandle: string;
}

interface SqsRawMessage {
  readonly Body?: unknown;
  readonly ReceiptHandle?: unknown;
}

/**
 * Minimal SQS client on the JSON protocol. Only the three calls the platform
 * needs are implemented: send, receive and delete.
 */
export class SqsClient {
  constructor(private readonly options: SqsOptions) {}

  private async call(target: string, body: Record<string, unknown>, timeoutMs = 15_000) {
    const response = await awsJsonRequest({
      url: this.options.queueUrl,
      region: this.options.region,
      service: 'sqs',
      credentials: await this.options.credentials.get(),
      target: `AmazonSQS.${target}`,
      contentType: 'application/x-amz-json-1.0',
      body: { QueueUrl: this.options.queueUrl, ...body },
      timeoutMs,
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`SQS ${target} failed: ${awsErrorMessage(response)}`);
    }
    return response.body as Record<string, unknown>;
  }

  async send(name: string, payload: Record<string, unknown>): Promise<void> {
    await this.call('SendMessage', {
      MessageBody: JSON.stringify({ name, payload, enqueued_at: new Date().toISOString() }),
    });
  }

  async receive(maxMessages = 10, waitSeconds = 20): Promise<SqsMessage[]> {
    const body = await this.call(
      'ReceiveMessage',
      {
        MaxNumberOfMessages: maxMessages,
        WaitTimeSeconds: waitSeconds,
        VisibilityTimeout: 90,
      },
      (waitSeconds + 15) * 1_000,
    );
    const messages = Array.isArray(body.Messages) ? (body.Messages as SqsRawMessage[]) : [];
    return messages
      .filter(
        (message): message is { Body: string; ReceiptHandle: string } =>
          typeof message.Body === 'string' && typeof message.ReceiptHandle === 'string',
      )
      .map((message) => ({ body: message.Body, receiptHandle: message.ReceiptHandle }));
  }

  async delete(receiptHandle: string): Promise<void> {
    await this.call('DeleteMessage', { ReceiptHandle: receiptHandle });
  }
}

/**
 * Long-polls the queue until stopped. A handler failure leaves the message for
 * redelivery, which is the SQS equivalent of a failed job attempt.
 */
export class SqsConsumer {
  private running = false;
  private controller: AbortController | undefined;
  private loopPromise: Promise<void> | undefined;

  constructor(private readonly client: SqsClient) {}

  start(handler: (message: SqsMessage) => Promise<void>): void {
    if (this.running) return;
    this.running = true;
    this.loopPromise = this.loop(handler);
  }

  private async loop(handler: (message: SqsMessage) => Promise<void>): Promise<void> {
    while (this.running) {
      try {
        const messages = await this.client.receive();
        for (const message of messages) {
          if (!this.running) return;
          await handler(message);
          await this.client.delete(message.receiptHandle);
        }
      } catch {
        if (!this.running) return;
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, 2_000);
          timer.unref();
        });
      }
    }
  }

  async stop(): Promise<void> {
    this.running = false;
    this.controller?.abort();
    this.controller = undefined;
    await Promise.race([
      this.loopPromise,
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 2_000);
        timer.unref();
      }),
    ]);
    this.loopPromise = undefined;
  }
}
