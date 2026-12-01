# KNIT_E1003: The auth secret is not set in production

The production server has no `NUXT_BETTER_AUTH_SECRET`, so it refuses to start.

## What you see

When the built server starts:

```text
[knit:config] 1 setting(s) need fixing before Knit can start:
  - NUXT_BETTER_AUTH_SECRET is not set, and production needs it. Signs sessions and tokens. Required in production: at least 32 random characters (`openssl rand -base64 32`). Example: NUXT_BETTER_AUTH_SECRET=$(openssl rand -base64 32) (KNIT_E1003: https://3ig.github.io/knit/docs/errors/KNIT_E1003)
```

Or from `pnpm manage check --deploy`:

```text
NUXT_BETTER_AUTH_SECRET is not set
  → Generate one: openssl rand -base64 32
```

## Why

The secret signs sessions and tokens. In development (`pnpm dev`) Knit uses a built-in, insecure secret so you can start without setup. A production build has no such fallback: anyone who knew a default secret could forge sessions. So Knit stops at startup instead of serving requests with no secret.

## How to fix it

Generate a random secret of at least 32 characters:

```bash
openssl rand -base64 32
```

Set it as `NUXT_BETTER_AUTH_SECRET` in the server's environment (your host's settings, Docker Compose `environment:`, or a secrets manager). Keep it the same across restarts and instances: changing it signs everyone out.

Check before you deploy:

```bash
NUXT_BETTER_AUTH_SECRET=… pnpm manage check --deploy
```

`check --deploy` also rejects a secret that is too short or is the development secret.

## See also

- [Configuration: Auth](../configuration.md#auth)
- [Deployment checklist](../deployment/index.md#checklist)
- [All error codes](index.md)
