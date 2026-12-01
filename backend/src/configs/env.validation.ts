// src/configs/env.validation.ts
import * as Joi from 'joi';

// Required everywhere except NODE_ENV=test so e2e/unit runs boot without
// Gmail credentials. Sending without them fails at send time with a clear error.
const requiredOutsideTest = (name: string, description: string) =>
  Joi.string()
    .when('NODE_ENV', {
      is: 'test',
      then: Joi.optional(),
      otherwise: Joi.required(),
    })
    .messages({
      'any.required': `${name} is required (${description})`,
      'string.empty': `${name} must not be empty (${description})`,
    });

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').required(),

  PORT: Joi.number().default(3000),

  DATABASE_URL: Joi.string().required(),

  // Max connections held by this process's pg pool. Keep it low enough that
  // (instances x DB_POOL_MAX) stays under the Postgres connection limit.
  DB_POOL_MAX: Joi.number().integer().min(1).max(50).optional(),

  JWT_SECRET: Joi.string().required(),
  JWT_EXPIRES_IN: Joi.string().default('1d'),

  APP_NAME: Joi.string().default('EduTool'),

  // Comma-separated list of allowed CORS origins (e.g. https://app.onrender.com).
  CORS_ORIGIN: Joi.string().optional(),

  // Express `trust proxy`. Optional — when unset this resolves to 1 in
  // production and false elsewhere (see core/config/trust-proxy.util.ts).
  // Accepted values:
  //   - a non-negative integer  -> hop count, e.g. 1
  //   - "true" / "false"        -> trust (or ignore) all proxies
  //   - anything else           -> comma-separated IP/subnet list,
  //                                e.g. "10.0.0.1,192.168.0.0/16"
  // The hop count MUST match the real proxy chain. Too low and every user
  // shares one rate-limit bucket; too high and a client can spoof
  // X-Forwarded-For to evade limits. Not verified for Render — confirm with
  // TRUST_PROXY_DEBUG after deploy.
  TRUST_PROXY: Joi.string().optional(),

  // When true, log req.ip and X-Forwarded-For once on the first HTTP request
  // so the TRUST_PROXY value can be verified against the real proxy chain.
  // Temporary diagnostic — leave unset/false in production.
  TRUST_PROXY_DEBUG: Joi.string().optional(),

  // Gmail API (OAuth 2.0 over HTTPS) is the only mail sender.
  GMAIL_CLIENT_ID: requiredOutsideTest(
    'GMAIL_CLIENT_ID',
    'Google OAuth 2.0 client ID',
  ),
  GMAIL_CLIENT_SECRET: requiredOutsideTest(
    'GMAIL_CLIENT_SECRET',
    'Google OAuth 2.0 client secret',
  ),
  GMAIL_REFRESH_TOKEN: requiredOutsideTest(
    'GMAIL_REFRESH_TOKEN',
    'OAuth refresh token with the gmail.send scope',
  ),
  GMAIL_SENDER_EMAIL: Joi.string()
    .email()
    .when('NODE_ENV', {
      is: 'test',
      then: Joi.optional(),
      otherwise: Joi.required(),
    })
    .messages({
      'any.required':
        'GMAIL_SENDER_EMAIL is required (the Gmail account that authorized the refresh token)',
      'string.email': 'GMAIL_SENDER_EMAIL must be a valid email address',
    }),

  // Optional display name + address: "Name <address>" or a bare address.
  // Gmail only honors an address that is the authorized account or one of its
  // verified "Send mail as" aliases; otherwise Gmail rewrites it.
  EMAIL_FROM: Joi.string()
    .empty('')
    .custom((value: string, helpers) => {
      const match = value.match(/<([^<>]+)>\s*$/);
      const address = (match ? match[1] : value).trim();
      const { error } = Joi.string().email().validate(address);
      return error ? helpers.error('any.invalid') : value;
    })
    .messages({
      'any.invalid':
        'EMAIL_FROM must be an email address or "Name <email@example.com>"',
    })
    .optional(),

  // Giphy (Groupy GIF search). Optional — if unset the app still boots and
  // GIF search returns a clear "not configured" error at request time.
  GIPHY_API_KEY: Joi.string().optional(),
});