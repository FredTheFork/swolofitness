import {
  AwsCredentialProvider,
  awsErrorMessage,
  awsJsonRequest,
  type AppConfig,
} from '@swolo/platform';
import type { EmailMessage } from './smtp-email.adapter.js';

export interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
  close(): void;
}

/**
 * Amazon SES v2 adapter. It uses the same SigV4 helper as storage and queues,
 * so the worker carries no AWS SDK. The sender address is verified in SES; the
 * API only states which verified identity to use.
 */
export class SesEmailAdapter implements EmailTransport {
  private readonly credentials: AwsCredentialProvider;

  constructor(private readonly config: AppConfig) {
    if (!config.sesRegion) {
      throw new Error('EMAIL_DRIVER=ses requires SES_REGION');
    }
    this.credentials = new AwsCredentialProvider(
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

  private address(value: string): string {
    // "SWOLO <no-reply@example.com>" is valid for SMTP; SES wants the address.
    const match = /<([^>]+)>/.exec(value);
    return (match?.[1] ?? value).trim();
  }

  async send(message: EmailMessage): Promise<void> {
    const region = this.config.sesRegion;
    if (!region) throw new Error('SES region is not configured');
    if (!/^[^\r\n]+@[^\r\n]+\.[^\r\n]+$/.test(message.to)) {
      throw new Error('email.send job has an invalid recipient');
    }
    const response = await awsJsonRequest({
      url: `https://email.${region}.amazonaws.com/v2/email/outbound-emails`,
      region,
      service: 'ses',
      credentials: await this.credentials.get(),
      contentType: 'application/json',
      body: {
        FromEmailAddress: this.address(message.from),
        Destination: { ToAddresses: [message.to] },
        ...(this.config.sesConfigurationSet
          ? { ConfigurationSetName: this.config.sesConfigurationSet }
          : {}),
        Content: {
          Simple: {
            Subject: { Data: message.subject, Charset: 'UTF-8' },
            Body: { Text: { Data: message.text, Charset: 'UTF-8' } },
          },
        },
      },
    });
    if (response.status !== 200) {
      throw new Error(`SES rejected the message: ${awsErrorMessage(response)}`);
    }
  }

  close(): void {
    // No pooled connection to close.
  }
}
