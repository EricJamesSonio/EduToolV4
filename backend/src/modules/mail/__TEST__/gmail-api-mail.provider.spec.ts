import { google } from 'googleapis';
import {
  GmailApiError,
  GmailApiMailProvider,
} from '../providers/gmail-api-mail.provider';

const mockSend = jest.fn();
const mockSetCredentials = jest.fn();

jest.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: jest
        .fn()
        .mockImplementation(() => ({ setCredentials: mockSetCredentials })),
    },
    gmail: jest
      .fn()
      .mockImplementation(() => ({ users: { messages: { send: mockSend } } })),
  },
}));

function buildConfig(overrides: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    GMAIL_CLIENT_ID: 'cid-123',
    GMAIL_CLIENT_SECRET: 'secret-xyz',
    GMAIL_REFRESH_TOKEN: 'rt-123',
    GMAIL_SENDER_EMAIL: 'sender@gmail.com',
    ...overrides,
  };
  return { get: jest.fn((key: string) => values[key]) } as any;
}

function buildProvider(overrides: Record<string, string | undefined> = {}) {
  const provider = new GmailApiMailProvider(buildConfig(overrides));
  jest.spyOn(provider as any, 'delay').mockResolvedValue(undefined);
  return provider;
}

function googleError(status: number, error?: unknown, message = 'api error') {
  return Object.assign(new Error(message), {
    response: { status, data: { error } },
  });
}

function sentMessage(index = 0) {
  const raw: string = mockSend.mock.calls[index][0].requestBody.raw;
  const text = Buffer.from(raw, 'base64url').toString('utf8');
  const [headerBlock, ...rest] = text.split('\r\n\r\n');
  const body = Buffer.from(
    rest.join('').replace(/\r\n/g, ''),
    'base64',
  ).toString('utf8');
  return { raw, headerBlock, body };
}

const message = {
  fromName: 'TestApp',
  to: 'user@example.com',
  subject: 'Hello',
  html: '<p>Hi</p>',
};

describe('GmailApiMailProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSend.mockResolvedValue({ data: { id: 'msg-1' } });
  });

  it('sends through users.messages.send as the authenticated user', async () => {
    await buildProvider().send(message);

    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0][0]).toEqual({
      userId: 'me',
      requestBody: { raw: expect.any(String) },
    });
  });

  it('encodes recipient, sender, subject and html correctly', async () => {
    await buildProvider().send(message);

    const { raw, headerBlock, body } = sentMessage();
    expect(raw).not.toMatch(/[+/=]/);
    expect(headerBlock).toContain('To: user@example.com');
    expect(headerBlock).toContain('From: "TestApp" <sender@gmail.com>');
    expect(headerBlock).toContain('Subject: Hello');
    expect(body).toBe('<p>Hi</p>');
  });

  it('uses EMAIL_FROM with a display name when configured', async () => {
    await buildProvider({
      EMAIL_FROM: 'My School <noreply@school.edu>',
    }).send(message);

    expect(sentMessage().headerBlock).toContain(
      'From: "My School" <noreply@school.edu>',
    );
  });

  it('wraps a bare EMAIL_FROM address with the app name', async () => {
    await buildProvider({ EMAIL_FROM: 'noreply@school.edu' }).send(message);

    expect(sentMessage().headerBlock).toContain(
      'From: "TestApp" <noreply@school.edu>',
    );
  });

  it('encodes non-ASCII subjects', async () => {
    await buildProvider().send({ ...message, subject: 'Org — Submitted' });

    expect(sentMessage().headerBlock).toContain('=?UTF-8?B?');
  });

  it('authenticates with the OAuth refresh token and builds the client once', async () => {
    const provider = buildProvider();
    await provider.send(message);
    await provider.send(message);

    expect(google.auth.OAuth2).toHaveBeenCalledTimes(1);
    expect(google.auth.OAuth2).toHaveBeenCalledWith('cid-123', 'secret-xyz');
    expect(mockSetCredentials).toHaveBeenCalledWith({
      refresh_token: 'rt-123',
    });
    expect(google.gmail).toHaveBeenCalledWith(
      expect.objectContaining({ version: 'v1' }),
    );
  });

  it('fails clearly when OAuth credentials are missing', async () => {
    const provider = buildProvider({
      GMAIL_CLIENT_SECRET: undefined,
      GMAIL_REFRESH_TOKEN: undefined,
    });

    await expect(provider.send(message)).rejects.toMatchObject({
      kind: 'config',
      message: expect.stringContaining('GMAIL_CLIENT_SECRET'),
    });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('maps a revoked or expired refresh token to an auth error without retrying', async () => {
    mockSend.mockRejectedValue(
      googleError(400, 'invalid_grant', 'invalid_grant'),
    );

    await expect(buildProvider().send(message)).rejects.toMatchObject({
      kind: 'auth',
    });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('maps insufficient permissions without retrying', async () => {
    mockSend.mockRejectedValue(
      googleError(403, {
        message: 'Request had insufficient authentication scopes.',
        errors: [{ reason: 'insufficientPermissions' }],
      }),
    );

    await expect(buildProvider().send(message)).rejects.toMatchObject({
      kind: 'permission',
    });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('maps daily quota errors without retrying', async () => {
    mockSend.mockRejectedValue(
      googleError(403, { errors: [{ reason: 'dailyLimitExceeded' }] }),
    );

    await expect(buildProvider().send(message)).rejects.toMatchObject({
      kind: 'quota',
    });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('retries rate limiting with a bound, then fails', async () => {
    mockSend.mockRejectedValue(googleError(429, { message: 'slow down' }));

    await expect(buildProvider().send(message)).rejects.toMatchObject({
      kind: 'rate_limit',
    });
    expect(mockSend).toHaveBeenCalledTimes(3);
  });

  it('succeeds when a rate limit clears on retry', async () => {
    mockSend
      .mockRejectedValueOnce(googleError(429, { message: 'slow down' }))
      .mockResolvedValueOnce({ data: { id: 'msg-2' } });

    await expect(buildProvider().send(message)).resolves.toBeUndefined();
    expect(mockSend).toHaveBeenCalledTimes(2);
  });

  it('maps an invalid recipient without retrying', async () => {
    mockSend.mockRejectedValue(
      googleError(400, { message: 'Invalid To header' }, 'Invalid To header'),
    );

    await expect(buildProvider().send(message)).rejects.toMatchObject({
      kind: 'invalid_recipient',
    });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('does not retry 5xx responses, to avoid duplicate sends', async () => {
    mockSend.mockRejectedValue(googleError(503, { message: 'unavailable' }));

    await expect(buildProvider().send(message)).rejects.toMatchObject({
      kind: 'unavailable',
    });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('does not retry connection resets, since delivery is uncertain', async () => {
    mockSend.mockRejectedValue(
      Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }),
    );

    await expect(buildProvider().send(message)).rejects.toMatchObject({
      kind: 'network',
    });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it('retries DNS failures, where nothing could have been sent', async () => {
    mockSend.mockRejectedValue(
      Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }),
    );

    await expect(buildProvider().send(message)).rejects.toMatchObject({
      kind: 'network',
    });
    expect(mockSend).toHaveBeenCalledTimes(3);
  });

  it('never leaks credentials in thrown errors', async () => {
    mockSend.mockRejectedValue(
      googleError(401, 'invalid_client', 'bad creds rt-123 secret-xyz'),
    );

    const error = await buildProvider()
      .send(message)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GmailApiError);
    expect((error as Error).message).not.toContain('rt-123');
    expect((error as Error).message).not.toContain('secret-xyz');
  });
});