# KNIT_E1803: A queued email cannot be read

The worker picked up a `knit.send-mail` task and could not decrypt the message in it.

## What you see

```text
[knit:mail] This email was queued encrypted, and this process cannot read it: NUXT_BETTER_AUTH_SECRET is missing or differs from the one it was queued with.
```

The task shows as failed in the admin under Tasks, after its retries.

## Why

`queueMail()` stores a waiting message encrypted with `NUXT_BETTER_AUTH_SECRET`, so a password-reset link can't be read from the `knit_task` table. The process that sends it needs the same secret. This error means the web server and the worker (`pnpm manage worker`) run with different secrets, the worker has none, or the secret was changed while messages were waiting.

## How to fix it

Give every process of the app the same secret:

```bash
NUXT_BETTER_AUTH_SECRET=… pnpm manage worker
```

On a host with separate services for the web server and the worker, set the variable on both. Messages queued under the old secret can't be recovered; they are short-lived by nature (a reset link, an invitation), so ask for them again.

## See also

- [Email](../email.md#mail-that-must-not-fail-the-request)
- [Background tasks](../tasks.md)
- [All error codes](index.md)
