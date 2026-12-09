import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppConfig } from '@swolo/platform';
import { JOB_QUEUE, type JobQueue } from '../common/jobs/job-queue.js';
import { APP_CONFIG } from '../tokens.js';

interface OutgoingEmail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

/**
 * Renders and queues transactional email. A delivery failure must never roll
 * back an account: the token row remains valid and the queue retries.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
  ) {}

  async sendVerification(to: string, token: string): Promise<void> {
    const link = `swolo://auth/verify-email?token=${encodeURIComponent(token)}`;
    await this.enqueue({
      to,
      subject: 'Verify your SWOLO email',
      text: [
        'Welcome to SWOLO.',
        '',
        'Open this link on your phone to verify your email address:',
        link,
        '',
        'The link expires in 24 hours. If you did not create this account, ignore this message.',
      ].join('\n'),
    });
  }

  async sendPasswordReset(to: string, token: string): Promise<void> {
    const link = `swolo://auth/reset-password?token=${encodeURIComponent(token)}`;
    await this.enqueue({
      to,
      subject: 'Reset your SWOLO password',
      text: [
        'A password reset was requested for this address.',
        '',
        `Open this link on your phone to choose a new password: ${link}`,
        '',
        'The link expires in 30 minutes. If you did not request it, no action is needed.',
      ].join('\n'),
    });
  }

  async sendEmailChange(to: string, token: string): Promise<void> {
    const link = `swolo://auth/verify-email?token=${encodeURIComponent(token)}`;
    await this.enqueue({
      to,
      subject: 'Confirm your new SWOLO email address',
      text: [
        'Confirm this address for your SWOLO account:',
        '',
        link,
        '',
        'The link expires in 24 hours.',
      ].join('\n'),
    });
  }

  async sendDeletionConfirmation(to: string, token: string): Promise<void> {
    const link = `${this.config.appOrigin}/account-deletion?token=${encodeURIComponent(token)}`;
    await this.enqueue({
      to,
      subject: 'Confirm your SWOLO account deletion request',
      text: [
        'A deletion request was submitted for the SWOLO account using this address.',
        '',
        `Confirm the request here: ${link}`,
        '',
        `The link expires in ${String(this.config.deletionRequestTtlHours)} hours.`,
        'If you did not request this, ignore the message; nothing will be deleted.',
      ].join('\n'),
    });
  }

  async sendDeletionCompleted(to: string): Promise<void> {
    await this.enqueue({
      to,
      subject: 'Your SWOLO account was deleted',
      text: [
        'The SWOLO account for this address was permanently deleted.',
        '',
        'Financial and moderation records required by law may be retained without your profile data.',
        'You may create a new account at any time.',
      ].join('\n'),
    });
  }

  async sendEmailChangedNotice(to: string): Promise<void> {
    await this.enqueue({
      to,
      subject: 'Your SWOLO email address changed',
      text: [
        'The email address on your SWOLO account was changed.',
        '',
        'If you did not make this change, reset your password immediately and contact support.',
      ].join('\n'),
    });
  }

  private async enqueue(email: OutgoingEmail): Promise<void> {
    try {
      await this.queue.enqueue('email.send', {
        to: email.to,
        subject: email.subject,
        text: email.text,
        from: this.config.emailFrom,
      });
    } catch (error) {
      this.logger.error(
        { err: error instanceof Error ? error.message : 'unknown' },
        'transactional email could not be queued',
      );
    }
  }
}
