import { MailService } from '../mail.service';

describe('MailService', () => {
  let service: MailService;
  let config: any;
  let provider: { send: jest.Mock };

  beforeEach(() => {
    config = {
      get: jest.fn((key: string) => {
        const map: Record<string, string> = {
          APP_NAME: 'TestApp',
        };
        return map[key] ?? null;
      }),
    };
    provider = { send: jest.fn() };
    service = new MailService(config, provider);
    jest.clearAllMocks();
  });

  it('sendOtpEmail sends with correct subject and code', async () => {
    provider.send.mockResolvedValue(undefined);
    await service.sendOtpEmail('user@example.com', '123456');
    expect(provider.send).toHaveBeenCalledWith(
      expect.objectContaining({
        fromName: 'TestApp',
        to: 'user@example.com',
        subject: expect.stringContaining('Verification Code'),
        html: expect.stringContaining('123456'),
      }),
    );
  });

  it('sendOtpEmail throws on failure', async () => {
    provider.send.mockRejectedValue(new Error('send fail'));
    await expect(
      service.sendOtpEmail('user@example.com', '123456'),
    ).rejects.toThrow('send fail');
  });

  it('sendCredentialsEmail sends loginEmail and password', async () => {
    provider.send.mockResolvedValue(undefined);
    await service.sendCredentialsEmail(
      'recipient@example.com',
      'login@school.edu',
      'Pass123!',
    );
    expect(provider.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'recipient@example.com',
        html: expect.stringContaining('login@school.edu'),
      }),
    );
    expect(provider.send.mock.calls[0][0].html).toContain('Pass123!');
  });

  it('sendRejectionEmail includes reason when provided', async () => {
    provider.send.mockResolvedValue(undefined);
    await service.sendRejectionEmail('user@example.com', 'Missing docs');
    expect(provider.send.mock.calls[0][0].html).toContain('Missing docs');
  });

  it('sendRejectionEmail without reason still sends', async () => {
    provider.send.mockResolvedValue(undefined);
    await service.sendRejectionEmail('user@example.com');
    expect(provider.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'user@example.com' }),
    );
  });

  it('sendRevisionNeededEmail lists field notes', async () => {
    provider.send.mockResolvedValue(undefined);
    await service.sendRevisionNeededEmail('user@example.com', {
      full_name: 'fix name',
      plan: 'choose plan',
    });
    const html = provider.send.mock.calls[0][0].html;
    expect(html).toContain('full_name');
    expect(html).toContain('fix name');
    expect(html).toContain('plan');
  });

  it('sendStudentCredentialsEmail sends', async () => {
    provider.send.mockResolvedValue(undefined);
    await service.sendStudentCredentialsEmail(
      'personal@email.com',
      'student@school.edu',
      'StudPass!',
    );
    expect(provider.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'personal@email.com',
        html: expect.stringContaining('student@school.edu'),
      }),
    );
  });

  it('sendApplicationConfirmationEmail sends code and orgName', async () => {
    provider.send.mockResolvedValue(undefined);
    await service.sendApplicationConfirmationEmail(
      'app@example.com',
      'John',
      'CODE123',
      'Test School',
    );
    const html = provider.send.mock.calls[0][0].html;
    expect(html).toContain('John');
    expect(html).toContain('CODE123');
    expect(html).toContain('Test School');
  });

  it('sendConcernDigestEmail handles singular vs plural', async () => {
    provider.send.mockResolvedValue(undefined);
    await service.sendConcernDigestEmail('admin@school.edu', 1);
    expect(provider.send.mock.calls[0][0].subject).toContain('1 new concern ');
    provider.send.mockClear();
    await service.sendConcernDigestEmail('admin@school.edu', 5);
    expect(provider.send.mock.calls[0][0].subject).toContain('5 new concerns');
  });

  it('uses fallback APP_NAME when not set', async () => {
    config.get.mockImplementation((k: string) =>
      k === 'APP_NAME' ? undefined : null,
    );
    provider.send.mockResolvedValue(undefined);
    await service.sendOtpEmail('user@example.com', '123');
    expect(provider.send).toHaveBeenCalledWith(
      expect.objectContaining({ fromName: 'EduTool' }),
    );
  });
});