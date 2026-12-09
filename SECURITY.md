# Security policy

## Reporting a vulnerability

Please **do not** open a public issue for security problems.

Report them privately through GitHub: open the repository's **Security** tab and choose
**Report a vulnerability**. Include what you found, how to reproduce it and what an attacker could
do with it. We aim to answer within a week; fixes are released on `main` and credited to you
unless you prefer otherwise.

## Scope

Only the latest `main` is supported. Things worth reporting include authentication or permission
bypasses between workspaces and roles, ways to read another workspace's content or encrypted social
sessions, server-side request forgery through link imports or image search, command injection in the
render or update pipeline, and secrets that end up in logs or in the browser.

## Running your own instance

- Generate fresh values for `SESSION_SECRET`, `SOCIAL_SECRETS_KEY`, `SOCIAL_SERVICE_TOKEN` and the
  VAPID keys; never reuse the examples.
- Keep `apps/social-service` and the optional Steel browser bound to `127.0.0.1`.
- Leave `SELF_UPDATE` off unless you need in-app updates (see [PRODUCTION.md](PRODUCTION.md) §10).
- Never commit `.env` files or database dumps; `.gitignore` already excludes them.
