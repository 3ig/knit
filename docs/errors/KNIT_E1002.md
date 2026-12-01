# KNIT_E1002: A setting needs another one that isn't set

You chose an option that only works together with another setting, and that other setting is empty.

## What you see

```text
[knit:config] 1 setting(s) need fixing before Knit can start:
  - NUXT_MAIL_MAILER is smtp but NUXT_MAIL_URL is not set. SMTP connection URL. Example: NUXT_MAIL_URL=smtp://user:password@smtp.example.com:587 (KNIT_E1002: https://3ig.github.io/knit/docs/errors/KNIT_E1002)
```

Other pairs report the same way, or when the service is first created:

```text
NUXT_KNIT_CACHE_DRIVER is redis but NUXT_KNIT_CACHE_URL is not set.
NUXT_KNIT_STORAGE_DRIVER is s3 but NUXT_KNIT_STORAGE_S3_BUCKET is not set.
NUXT_KNIT_REALTIME_BACKEND is postgres, which needs DATABASE_URL.
S3 storage is missing: bucket, region (NUXT_KNIT_STORAGE_S3_*).
The fs storage driver needs a directory (NUXT_KNIT_STORAGE_DIR).
```

## Why

Some settings pick a backend, and the backend needs connection details:

| You set | It also needs |
| --- | --- |
| `NUXT_MAIL_MAILER=smtp` | `NUXT_MAIL_URL` |
| `NUXT_KNIT_CACHE_DRIVER=redis` | `NUXT_KNIT_CACHE_URL` |
| `NUXT_KNIT_STORAGE_DRIVER=s3` | `NUXT_KNIT_STORAGE_S3_ENDPOINT`, `_REGION`, `_BUCKET`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY` |
| `NUXT_KNIT_REALTIME_BACKEND=postgres` | `DATABASE_URL` (PGlite is single-process) |

Knit checks these pairs at startup, so a missing URL stops the server with the variable to set.

## How to fix it

Set the missing variable in `apps/web/.env` (or the server's environment):

```bash
NUXT_MAIL_MAILER=smtp
NUXT_MAIL_URL=smtp://user:password@smtp.example.com:587
```

Or go back to the default backend by removing the first setting (`console` mail, `memory` cache and realtime, `fs` storage). Then run:

```bash
pnpm manage check
```

## See also

- [Configuration: Email](../configuration.md#email), [Cache](../configuration.md#cache), [Storage](../configuration.md#storage), [Realtime](../configuration.md#realtime)
- [All error codes](index.md)
