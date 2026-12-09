import nodemailer, { type Transporter } from 'nodemailer';
import type { AppConfig } from '@swolo/platform';

export interface EmailMessage {
  readonly from: string;
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

/**
 * The only place the SMTP provider SDK is imported. Keeping delivery behind
 * this adapter preserves the provider boundary checked by check-architecture.
 */
export class SmtpEmailAdapter {
  private transporter: Transporter | undefined;

  constructor(private readonly config: AppConfig) {}

  async send(message: EmailMessage): Promise<void> {
    await this.transport().sendMail(message);
  }

  close(): void {
    this.transporter?.close();
    this.transporter = undefined;
  }

  private transport(): Transporter {
    this.transporter ??= nodemailer.createTransport({
      host: this.config.smtpHost,
      port: this.config.smtpPort,
      secure: this.config.smtpPort === 465,
      ...(this.config.smtpUser && this.config.smtpPassword
        ? { auth: { user: this.config.smtpUser, pass: this.config.smtpPassword } }
        : {}),
    });
    return this.transporter;
  }
}
