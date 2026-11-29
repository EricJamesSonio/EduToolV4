import { ResendMailProvider } from '../providers/resend-mail.provider';

const mockResendSend = jest.fn();

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: mockResendSend },
  })),
}));

function buildConfig(values: Record<string, string | undefined>) {
  return {
    get: jest.fn((key: string) => values[key]),
  } as any;
}

describe('ResendMailProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sends with the bare EMAIL_FROM wrapped in the display name', async () => {
    mockResendSend.mockResolvedValue({ data: { id: '1' }, error: null });
    const provider = new ResendMailProvider(
      buildConfig({
        RESEND_API_KEY: 're_test',
        EMAIL_FROM: 'noreply@example.com',
      }),
    );

    await provider.send({
      fromName: 'TestApp',
      to: 'user@example.com',
      subject: 'Hello',
      html: '<p>Hi</p>',
    });

    expect(mockResendSend).toHaveBeenCalledWith({
      from: 'TestApp <noreply@example.com>',
      to: 'user@example.com',
      subject: 'Hello',
      html: '<p>Hi</p>',
    });
  });

  it('uses EMAIL_FROM as-is when it already has a display name', async () => {
    mockResendSend.mockResolvedValue({ data: { id: '1' }, error: null });
    const provider = new ResendMailProvider(
      buildConfig({
        RESEND_API_KEY: 're_test',
        EMAIL_FROM: 'My School <noreply@example.com>',
      }),
    );

    await provider.send({
      fromName: 'TestApp',
      to: 'user@example.com',
      subject: 'Hello',
      html: '<p>Hi</p>',
    });

    expect(mockResendSend).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'My School <noreply@example.com>' }),
    );
  });

  it('throws when Resend returns an error', async () => {
    mockResendSend.mockResolvedValue({
      data: null,
      error: { message: 'domain not verified' },
    });
    const provider = new ResendMailProvider(
      buildConfig({
        RESEND_API_KEY: 're_test',
        EMAIL_FROM: 'noreply@example.com',
      }),
    );

    await expect(
      provider.send({
        fromName: 'TestApp',
        to: 'user@example.com',
        subject: 'Hello',
        html: '<p>Hi</p>',
      }),
    ).rejects.toThrow('domain not verified');
  });

  it('throws when RESEND_API_KEY is missing', async () => {
    const provider = new ResendMailProvider(
      buildConfig({ EMAIL_FROM: 'noreply@example.com' }),
    );

    await expect(
      provider.send({
        fromName: 'TestApp',
        to: 'user@example.com',
        subject: 'Hello',
        html: '<p>Hi</p>',
      }),
    ).rejects.toThrow('RESEND_API_KEY');
  });

  it('throws when EMAIL_FROM is missing', async () => {
    const provider = new ResendMailProvider(
      buildConfig({ RESEND_API_KEY: 're_test' }),
    );

    await expect(
      provider.send({
        fromName: 'TestApp',
        to: 'user@example.com',
        subject: 'Hello',
        html: '<p>Hi</p>',
      }),
    ).rejects.toThrow('EMAIL_FROM');
  });
});