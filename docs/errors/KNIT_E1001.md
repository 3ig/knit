# KNIT_E1001: A setting has a value Knit can't use

An environment variable is set, but its value is not one Knit accepts.

## What you see

When the server starts (or in `pnpm manage check`):

```text
[knit:config] 1 setting(s) need fixing before Knit can start:
  - NUXT_KNIT_AUTO_MIGRATE is "true": it must be dev, always or never (for "true", write always). Apply pending migrations at startup: `dev` (only under `nuxt dev`), `always` or `never`. Example: NUXT_KNIT_AUTO_MIGRATE=always (KNIT_E1001: https://3ig.github.io/knit/docs/errors/KNIT_E1001)
```

Some values are checked where they are used, with the same code:

```text
DATABASE_URL must start with postgres:// or postgresql:// (got "mysql:…").
[knit:mail] Unknown mailer "sendgrid". Use console, smtp or memory.
Unknown realtime backend "redis" (use "memory" or "postgres").
```

## Why

Knit checks every setting against its type before anything else starts: true or false, a whole number in range, one of a fixed list of choices, a URL with an allowed scheme (`postgres://`, `smtp://`, `redis://`…), or a list of origins, paths or MIME types. A value that doesn't fit stops startup instead of failing later at the first request that needs it. Each line names the variable, what was wrong, what the setting does and an example. Secret values are shown as `(hidden)`.

## How to fix it

1. Read the line: it says which values are allowed.
2. Fix the variable in `apps/web/.env` (in production, in the server's environment).
3. Check it without starting the server:

```bash
pnpm manage check
```

An empty value means "use the default", so you can also delete the line.

## See also

- [Configuration: every setting](../configuration.md#settings)
- [All error codes](index.md)
