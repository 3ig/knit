# KNIT_E1801: No mailer with that name

`sendMail()` was asked to use a named mailer that isn't configured in this process.

## What you see

```text
[knit:mail] No mailer named "bulk" is configured.
```

## Why

`sendMail(message, { using: 'bulk' })` looks the name up in the current mail settings. Out of the box there is only one mailer, `default`, built from `NUXT_MAIL_URL` and `NUXT_MAIL_MAILER`. Other names exist only after `configureMail()` has added them.

Three things commonly go wrong:

- The name is misspelled, or `configureMail()` was never called.
- `configureMail()` replaces all mail settings. Knit calls it at startup from `NUXT_MAIL_*`, so a call that runs before Knit's own is overwritten.
- Settings are per process. A Nitro plugin doesn't run in `pnpm manage worker`, `pnpm manage runtask` or custom commands, so a task that sends with `using: 'bulk'` fails there.

## How to fix it

Configure every mailer you use, including `default`, from a Nitro plugin in your app:

```ts [apps/web/server/plugins/mail.ts]
import { configureMail } from '@knit-framework/core/mail'

export default defineNitroPlugin(() => {
  configureMail({
    defaultFrom: 'Shop <shop@example.com>',
    mailers: {
      default: { backend: 'smtp', url: process.env.NUXT_MAIL_URL! },
      bulk: { backend: 'smtp', url: process.env.BULK_MAIL_URL! },
    },
  })
})
```

If the same code also runs from the CLI, call `configureMail()` there too, or leave out `using` so the `default` mailer is used. `getMailSettings()` returns what is configured right now.

## See also

- [Email](../email.md)
- [Configuration](../configuration.md)
- [All error codes](index.md)
