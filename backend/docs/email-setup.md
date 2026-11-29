# Email setup (Gmail API)

The backend sends all email through the official Gmail API over HTTPS using
OAuth 2.0. There is no SMTP, so it works on Render Free (which blocks outbound
SMTP ports 25, 465 and 587).

Architecture:

    Application services -> MailService -> GmailApiMailProvider
      -> OAuth 2.0 client (googleapis) -> Gmail API (HTTPS)

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| GMAIL_CLIENT_ID | yes (not in NODE_ENV=test) | Google OAuth 2.0 client ID |
| GMAIL_CLIENT_SECRET | yes (not in NODE_ENV=test) | Google OAuth 2.0 client secret |
| GMAIL_REFRESH_TOKEN | yes (not in NODE_ENV=test) | Refresh token with the gmail.send scope |
| GMAIL_SENDER_EMAIL | yes (not in NODE_ENV=test) | The Gmail account that authorized the token |
| EMAIL_FROM | no | `Name <address>` or a bare address for the From header |

The app refuses to start outside NODE_ENV=test when a required variable is
missing or invalid. Never commit real values and never expose them to the
frontend.

About EMAIL_FROM: Gmail only keeps a From address that is the authorized
account or one of its verified "Send mail as" aliases. Any other address is
rewritten to the authorized account. If EMAIL_FROM is unset, the From header is
`"<APP_NAME>" <GMAIL_SENDER_EMAIL>`.

## 1. Google Cloud setup

1. Open the Google Cloud Console and create a project.
2. APIs and Services > Library > enable **Gmail API**.
3. APIs and Services > OAuth consent screen:
   - Choose the user type (External for a normal @gmail.com account).
   - Fill in the app name and support email.
   - Add the scope `https://www.googleapis.com/auth/gmail.send` (only this
     scope is needed).
   - While in Testing status, add the sending Gmail account as a test user.
4. APIs and Services > Credentials > Create credentials > OAuth client ID:
   - Application type: **Web application**.
   - Authorized redirect URI: `https://developers.google.com/oauthplayground`
   - Copy the client ID and client secret.

Do not use a service account. A service account cannot send as an ordinary
consumer Gmail account (domain-wide delegation only exists for Google
Workspace).

## 2. Generate the refresh token

Creating credentials does not give you a refresh token. It must come from an
authorized OAuth flow run by the sending Gmail account. One way:

1. Open the Google OAuth 2.0 Playground.
2. Click the gear icon, tick **Use your own OAuth credentials**, and enter the
   client ID and secret. The access type must be **offline**.
3. In Step 1, enter the scope `https://www.googleapis.com/auth/gmail.send`
   and click Authorize APIs.
4. Sign in with the Gmail account that will send the emails and approve.
5. In Step 2, click **Exchange authorization code for tokens** and copy the
   **refresh token**.

Set GMAIL_SENDER_EMAIL to that same account.

## 3. Refresh token lifetime (important)

- With the consent screen in **Testing** status, refresh tokens for an
  External app expire after 7 days, and email will start failing with an
  `auth` error. Testing mode is fine for a quick trial only.
- For continuous use, set the publishing status to **In production**. The
  `gmail.send` scope is classified as sensitive: an unverified production app
  shows a "Google hasn't verified this app" screen during consent and is
  capped at 100 users. That is workable when one account of yours authorizes
  the app. Broader use requires Google's app verification.
- A Google Workspace account can use the Internal user type, which avoids
  these limits.
- A refresh token that includes Gmail scopes can also stop working if the
  account password changes, if access is revoked in the Google account
  security page, or after long inactivity. When that happens the logs show an
  `auth` error. Repeat step 2 and update GMAIL_REFRESH_TOKEN.
- Check Google's current OAuth documentation for the exact rules, since they
  change.

Gmail also limits how many messages an account may send per day (consumer
accounts are far lower than Workspace). Rate limit and quota errors surface as
`rate_limit` and `quota` errors.

## 4. Local development

Copy `backend/.env.example` to `backend/.env` and fill in the four Gmail
variables.

## 5. Render deployment

In the Render service, add GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET,
GMAIL_REFRESH_TOKEN, GMAIL_SENDER_EMAIL and optionally EMAIL_FROM as
environment variables, then redeploy. Access tokens refresh automatically
through the Google client.

## 6. Verify delivery

Trigger a real email flow (for example the registration OTP) to an inbox you
can check, and confirm it arrives. Until you have done this, treat Gmail API
delivery as untested.

## Failure behavior

Failures are thrown as `GmailApiError` with a `kind`: `config`, `auth`,
`permission`, `quota`, `rate_limit`, `invalid_recipient`, `invalid_request`,
`unavailable`, `network` or `unknown`. Only rate limits and DNS or
connection-refused errors are retried (up to 3 attempts, exponential backoff).
Server errors and timeouts are not retried, because the email may already have
been sent and a retry could duplicate it. Logs contain the error kind and HTTP
status, never message content, OTPs or credentials.