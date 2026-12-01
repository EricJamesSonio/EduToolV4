import {
  buildRawMessage,
  encodeHeaderValue,
  formatAddress,
} from '../providers/gmail-mime.util';

function decode(raw: string) {
  const text = Buffer.from(raw, 'base64url').toString('utf8');
  const [headerBlock, ...rest] = text.split('\r\n\r\n');
  const body = Buffer.from(
    rest.join('').replace(/\r\n/g, ''),
    'base64',
  ).toString('utf8');
  return { headerBlock, body };
}

describe('gmail-mime.util', () => {
  it('builds a base64url message with the required headers and html body', () => {
    const raw = buildRawMessage({
      from: '"TestApp" <sender@gmail.com>',
      to: 'user@example.com',
      subject: 'Hello',
      html: '<p>Hi there</p>',
    });

    expect(raw).not.toMatch(/[+/=]/);

    const { headerBlock, body } = decode(raw);
    expect(headerBlock).toContain('From: "TestApp" <sender@gmail.com>');
    expect(headerBlock).toContain('To: user@example.com');
    expect(headerBlock).toContain('Subject: Hello');
    expect(headerBlock).toContain('MIME-Version: 1.0');
    expect(headerBlock).toContain('Content-Type: text/html; charset="UTF-8"');
    expect(headerBlock).toContain('Content-Transfer-Encoding: base64');
    expect(body).toBe('<p>Hi there</p>');
  });

  it('round-trips non-ASCII html and long bodies', () => {
    const html = `<p>${'Résumé — '.repeat(200)}</p>`;
    const { body } = decode(
      buildRawMessage({
        from: 'a@b.com',
        to: 'c@d.com',
        subject: 's',
        html,
      }),
    );
    expect(body).toBe(html);
  });

  it('encodes non-ASCII subjects as RFC 2047 encoded words', () => {
    const encoded = encodeHeaderValue('Org — Application Submitted');
    expect(encoded).toContain('=?UTF-8?B?');
    expect(encoded).not.toContain('—');
  });

  it('leaves ASCII subjects untouched', () => {
    expect(encodeHeaderValue('Plain subject')).toBe('Plain subject');
  });

  it('strips line breaks to prevent header injection', () => {
    const { headerBlock } = decode(
      buildRawMessage({
        from: 'a@b.com',
        to: 'victim@example.com\r\nBcc: attacker@example.com',
        subject: 'Hi\r\nBcc: attacker@example.com',
        html: '<p>x</p>',
      }),
    );
    expect(headerBlock).not.toMatch(/^Bcc:/m);
  });

  it('formats display names, escaping quotes', () => {
    expect(formatAddress('My "School"', 'a@b.com')).toBe(
      '"My \\"School\\"" <a@b.com>',
    );
    expect(formatAddress('', 'a@b.com')).toBe('a@b.com');
  });
});