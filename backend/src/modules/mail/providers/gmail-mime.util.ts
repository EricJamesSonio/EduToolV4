const ASCII_PRINTABLE = /^[\x20-\x7E]*$/;
const ENCODED_WORD_MAX_BYTES = 45;

export interface RawMessageInput {
  from: string;
  to: string;
  subject: string;
  html: string;
}

export function stripLineBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function encodeWord(text: string): string {
  return `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`;
}

export function encodeHeaderValue(value: string): string {
  const clean = stripLineBreaks(value);

  if (ASCII_PRINTABLE.test(clean)) {
    return clean;
  }

  const words: string[] = [];
  let chunk = '';

  for (const char of clean) {
    if (
      chunk &&
      Buffer.byteLength(chunk + char, 'utf8') > ENCODED_WORD_MAX_BYTES
    ) {
      words.push(encodeWord(chunk));
      chunk = '';
    }
    chunk += char;
  }

  if (chunk) {
    words.push(encodeWord(chunk));
  }

  return words.join('\r\n ');
}

export function formatAddress(name: string, address: string): string {
  const cleanAddress = stripLineBreaks(address);
  const cleanName = stripLineBreaks(name);

  if (!cleanName) {
    return cleanAddress;
  }

  if (ASCII_PRINTABLE.test(cleanName)) {
    return `"${cleanName.replace(/(["\\])/g, '\\$1')}" <${cleanAddress}>`;
  }

  return `${encodeHeaderValue(cleanName)} <${cleanAddress}>`;
}

export function buildRawMessage(input: RawMessageInput): string {
  const body = Buffer.from(input.html, 'utf8')
    .toString('base64')
    .replace(/(.{76})/g, '$1\r\n');

  const headers = [
    `From: ${stripLineBreaks(input.from)}`,
    `To: ${stripLineBreaks(input.to)}`,
    `Subject: ${encodeHeaderValue(input.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
  ];

  const message = `${headers.join('\r\n')}\r\n\r\n${body}`;

  return Buffer.from(message, 'utf8').toString('base64url');
}