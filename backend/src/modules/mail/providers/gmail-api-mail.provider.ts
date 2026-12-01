import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { gmail_v1, google } from 'googleapis';
import { buildRawMessage, formatAddress } from './gmail-mime.util';
import { MailMessage, MailProvider } from './mail-provider.interface';

const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 500;
const REQUEST_TIMEOUT_MS = 15000;

const RATE_LIMIT_REASONS = ['rateLimitExceeded', 'userRateLimitExceeded'];
const QUOTA_REASONS = ['dailyLimitExceeded', 'quotaExceeded'];
const SAFE_RETRY_NETWORK_CODES = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED'];

export type GmailApiErrorKind =
  | 'config'
  | 'auth'
  | 'permission'
  | 'quota'
  | 'rate_limit'
  | 'invalid_recipient'
  | 'invalid_request'
  | 'unavailable'
  | 'network'
  | 'unknown';

export class GmailApiError extends Error {
  constructor(
    readonly kind: GmailApiErrorKind,
    message: string,
    readonly status?: number,
    readonly retryable: boolean = false,
  ) {
    super(message);
    this.name = 'GmailApiError';
  }
}

interface GoogleErrorLike {
  code?: number | string;
  status?: number;
  message?: string;
  response?: {
    status?: number;
    data?: {
      error?:
        | string
        | {
            message?: string;
            status?: string;
            errors?: { reason?: string }[];
          };
    };
  };
}

@Injectable()
export class GmailApiMailProvider implements MailProvider {
  private readonly logger = new Logger(GmailApiMailProvider.name);
  private client: gmail_v1.Gmail | null = null;

  constructor(private readonly configService: ConfigService) {}

  async send(message: MailMessage): Promise<void> {
    const client = this.getClient();
    const raw = buildRawMessage({
      from: this.resolveFrom(message.fromName),
      to: message.to,
      subject: message.subject,
      html: message.html,
    });

    for (let attempt = 1; ; attempt++) {
      try {
        await client.users.messages.send(
          { userId: 'me', requestBody: { raw } },
          { timeout: REQUEST_TIMEOUT_MS },
        );
        return;
      } catch (error) {
        const apiError = this.classify(error);

        if (!apiError.retryable || attempt >= MAX_ATTEMPTS) {
          this.logger.error(
            `Gmail API send failed (${apiError.kind}, status ${apiError.status ?? 'n/a'}, attempt ${attempt}/${MAX_ATTEMPTS})`,
          );
          throw apiError;
        }

        const waitMs = BASE_DELAY_MS * 2 ** (attempt - 1);
        this.logger.warn(
          `Gmail API ${apiError.kind}; retrying in ${waitMs}ms (attempt ${attempt}/${MAX_ATTEMPTS})`,
        );
        await this.delay(waitMs);
      }
    }
  }

  private getClient(): gmail_v1.Gmail {
    if (this.client) {
      return this.client;
    }

    const clientId = this.configService.get<string>('GMAIL_CLIENT_ID');
    const clientSecret = this.configService.get<string>('GMAIL_CLIENT_SECRET');
    const refreshToken = this.configService.get<string>('GMAIL_REFRESH_TOKEN');

    const missing = [
      !clientId && 'GMAIL_CLIENT_ID',
      !clientSecret && 'GMAIL_CLIENT_SECRET',
      !refreshToken && 'GMAIL_REFRESH_TOKEN',
      !this.configService.get<string>('GMAIL_SENDER_EMAIL') &&
        'GMAIL_SENDER_EMAIL',
    ].filter(Boolean);

    if (missing.length > 0) {
      throw new GmailApiError(
        'config',
        `Gmail API is not configured. Missing: ${missing.join(', ')}`,
      );
    }

    const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
    oauth2Client.setCredentials({ refresh_token: refreshToken });

    this.client = google.gmail({ version: 'v1', auth: oauth2Client });
    return this.client;
  }

  private resolveFrom(fromName: string): string {
    const senderEmail = this.configService.get<string>(
      'GMAIL_SENDER_EMAIL',
    ) as string;
    const configured = this.configService.get<string>('EMAIL_FROM')?.trim();

    if (!configured) {
      return formatAddress(fromName, senderEmail);
    }

    const match = configured.match(/^\s*"?([^"<]*?)"?\s*<([^<>]+)>\s*$/);

    if (match) {
      return formatAddress(match[1].trim() || fromName, match[2].trim());
    }

    return formatAddress(fromName, configured);
  }

  private classify(error: unknown): GmailApiError {
    if (error instanceof GmailApiError) {
      return error;
    }

    const err = (error ?? {}) as GoogleErrorLike;
    const status = this.extractStatus(err);
    const data = err.response?.data;
    const oauthError = typeof data?.error === 'string' ? data.error : undefined;
    const apiError =
      data?.error && typeof data.error === 'object' ? data.error : undefined;
    const reason = apiError?.errors?.[0]?.reason ?? apiError?.status;
    const message = String(err.message ?? '');
    const networkCode =
      typeof err.code === 'string' && /^E[A-Z0-9_]+$/.test(err.code)
        ? err.code
        : undefined;

    if (oauthError === 'invalid_grant' || /invalid_grant/i.test(message)) {
      return new GmailApiError(
        'auth',
        'Gmail refresh token is invalid, expired or revoked. Generate a new refresh token.',
        status,
      );
    }

    if (
      oauthError === 'invalid_client' ||
      oauthError === 'unauthorized_client' ||
      status === 401
    ) {
      return new GmailApiError(
        'auth',
        'Gmail OAuth client credentials were rejected. Check GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN.',
        status,
      );
    }

    if (status === 403) {
      if (reason && RATE_LIMIT_REASONS.includes(reason)) {
        return new GmailApiError(
          'rate_limit',
          'Gmail API rate limit exceeded',
          status,
          true,
        );
      }

      if (reason && QUOTA_REASONS.includes(reason)) {
        return new GmailApiError(
          'quota',
          'Gmail API quota exceeded',
          status,
        );
      }

      return new GmailApiError(
        'permission',
        'Gmail API permission denied. The refresh token needs the gmail.send scope.',
        status,
      );
    }

    if (status === 429) {
      return new GmailApiError(
        'rate_limit',
        'Gmail API rate limit exceeded',
        status,
        true,
      );
    }

    if (status === 400) {
      if (/invalid to header|recipient/i.test(message)) {
        return new GmailApiError(
          'invalid_recipient',
          'Gmail API rejected the recipient address',
          status,
        );
      }

      return new GmailApiError(
        'invalid_request',
        'Gmail API rejected the request',
        status,
      );
    }

    if (status !== undefined && status >= 500) {
      return new GmailApiError(
        'unavailable',
        'Gmail API is temporarily unavailable',
        status,
      );
    }

    if (networkCode) {
      return new GmailApiError(
        'network',
        `Network error while contacting Gmail API (${networkCode})`,
        undefined,
        SAFE_RETRY_NETWORK_CODES.includes(networkCode),
      );
    }

    return new GmailApiError(
      'unknown',
      'Unexpected error while sending email through Gmail API',
      status,
    );
  }

  private extractStatus(err: GoogleErrorLike): number | undefined {
    const candidate =
      err.response?.status ??
      err.status ??
      (typeof err.code === 'number' ? err.code : undefined);

    if (typeof candidate === 'number') {
      return candidate;
    }

    if (typeof err.code === 'string' && /^\d{3}$/.test(err.code)) {
      return Number(err.code);
    }

    return undefined;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}