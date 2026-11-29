import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { MailMessage, MailProvider } from './mail-provider.interface';

export class ResendMailProvider implements MailProvider {
  private readonly logger = new Logger(ResendMailProvider.name);
  private readonly client: Resend | null;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('RESEND_API_KEY');
    this.client = apiKey ? new Resend(apiKey) : null;

    if (!apiKey) {
      this.logger.warn(
        'RESEND_API_KEY is not set. Emails will fail at send time.',
      );
    }
  }

  async send(message: MailMessage): Promise<void> {
    if (!this.client) {
      throw new Error('RESEND_API_KEY is not configured');
    }

    const { error } = await this.client.emails.send({
      from: this.resolveFrom(message.fromName),
      to: message.to,
      subject: message.subject,
      html: message.html,
    });

    if (error) {
      throw new Error(`Resend failed to send email: ${error.message}`);
    }
  }

  private resolveFrom(fromName: string): string {
    const from = this.configService.get<string>('EMAIL_FROM');

    if (!from) {
      throw new Error('EMAIL_FROM is not configured');
    }

    return from.includes('<') ? from : `${fromName} <${from}>`;
  }
}