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

## Mail that must not fail the request

`sendMail()` waits for the mailer and throws when it fails. That is right for a script, and wrong for a request: a mail server that is down for a minute shouldn't turn a sign-up into an error. Use `queueMail()` there (or `template.queue()`), with the same arguments:

```ts
import { queueMail } from '@knit-framework/core/mail'

await queueMail({ to: user.email, subject: 'Your export is ready', text: `Download it here: ${url}` })
await welcome.queue(user.email, { name: user.name })
```

What happens next depends on the [task backend](tasks.md):

| `NUXT_KNIT_TASKS_BACKEND` | What `queueMail()` does |
| --- | --- |
| `database` | Stores a `knit.send-mail` task and returns at once. A worker sends it, trying up to five times, with a delay that starts at 30 seconds and doubles. |
| `immediate` (the default) | Sends now, in the same process. A failure is logged and not retried. |

Either way the caller never sees a mailer error; only a message without a recipient throws (`KNIT_E1802`). Knit's own emails (password reset, email verification, organization invitations) are sent this way.

- A waiting message is stored encrypted with `NUXT_BETTER_AUTH_SECRET`, and the task empties its payload once the message is sent or has failed for good, so a reset link never sits readable in `knit_task`. The web server and the worker need the same secret ([`KNIT_E1803`](errors/KNIT_E1803.md)). In development without a secret the message waits unencrypted.
- A failed message shows in the admin under Tasks, with the mailer's error. "Retry selected" does not bring it back, because the payload is gone: send it again from your code.
- In development, the outbox (DevTools, the `knit_outbox` MCP tool) lists what this server process sent. Mail sent by a separate `pnpm manage worker` shows in that worker's terminal instead.

## See also

- [Auth & permissions](auth.md)
- [Configuration](configuration.md)
