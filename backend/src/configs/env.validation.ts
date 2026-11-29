// src/configs/env.validation.ts
import * as Joi from 'joi';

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

  // Active mail sender. "resend" (default, HTTPS API, works on Render Free)
  // or "smtp" (Gmail via Nodemailer, blocked on Render Free).
  MAIL_PROVIDER: Joi.string().valid('resend', 'smtp').default('resend'),

  // Resend. Optional at boot: if unset the app still starts and only
  // email-dependent flows (OTP / credentials) fail at send time.
  // EMAIL_FROM is either a bare address on your verified domain
  // (noreply@example.com) or a full "Name <noreply@example.com>" string.
  RESEND_API_KEY: Joi.string().optional(),
  EMAIL_FROM: Joi.string().optional(),

  // SMTP (Gmail) sender, only used when MAIL_PROVIDER=smtp.
  GMAIL_EMAIL: Joi.string().email().optional(),
  GMAIL_APP_PASSWORD: Joi.string().optional(),

  // Giphy (Groupy GIF search). Optional — if unset the app still boots and
  // GIF search returns a clear "not configured" error at request time.
  GIPHY_API_KEY: Joi.string().optional(),
});