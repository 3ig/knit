# Email

Sending mail with `sendMail()`, the mailers, templates and the auth emails.

Call `sendMail()` from any server code. It sends through the default mailer, or through the one you name:

```ts
import { defineMailTemplate, sendMail } from '@knit-framework/core/mail'

await sendMail({ to: 'ada@example.com', subject: 'Hi', text: 'Hello!', html: '<p>Hello!</p>' })

const welcome = defineMailTemplate<{ name: string }>({
  subject: p => `Welcome, ${p.name}`,
  text: p => `Hi ${p.name}, thanks for signing up.`,
})
await welcome.send('ada@example.com', { name: 'Ada' })
```

| Mailer | When | What it does |
| --- | --- | --- |
| `console` | Default when `NUXT_MAIL_URL` is empty | Pretty-prints the message (headers, text, links) to the terminal |
| `smtp` | Default when `NUXT_MAIL_URL` is set | Sends with nodemailer, e.g. `smtp://user:pass@smtp.example.com:587` |
| `memory` | `NUXT_MAIL_MAILER=memory` | Appends to an in-process outbox: `getOutbox()`, `clearOutbox()` |

For more named mailers, call `configureMail({ defaultFrom, mailers: { default: {...}, bulk: { backend: 'smtp', url } } })` from a Nitro plugin, then `sendMail(message, { using: 'bulk' })`. A `{ backend: 'custom', send }` mailer plugs in any provider API. Check the setup with `pnpm manage sendtestemail you@example.com`.

## See also

- [Auth & permissions](auth.md)
- [Configuration](configuration.md)
