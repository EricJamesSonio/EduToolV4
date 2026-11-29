export const MAIL_PROVIDER = 'MAIL_PROVIDER';

export interface MailMessage {
  fromName: string;
  to: string;
  subject: string;
  html: string;
}

export interface MailProvider {
  send(message: MailMessage): Promise<void>;
}