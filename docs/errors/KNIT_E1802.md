# KNIT_E1802: An email has no recipient

`sendMail()` got a message with no address in `to`, `cc` or `bcc`.

## What you see

```text
[knit:mail] A message needs at least one recipient.
```

## Why

Before sending, Knit trims every address in `to`, `cc` and `bcc` and drops the empty ones. If nothing is left, the message is refused before it reaches any mailer. This usually means the address came from data that was missing: a user without an email, an empty setting, or a list that was filtered down to nothing. `to: ''`, `to: []` and `to: [' ']` all count as no recipient.

## How to fix it

Check the address before you send, and decide what should happen when it's missing:

```ts [layers/shop/server/tasks/receipts.ts]
import { sendMail } from '@knit-framework/core/mail'

const to = order.customerEmail?.trim()
if (!to) {
  ctx.log(`order ${order.id} has no email; skipping the receipt`)
  return
}
await sendMail({ to, subject: `Receipt for order ${order.id}`, text: body })
```

With a template, the first argument is the recipient: `await welcome.send(user.email, { name: user.name })`. To check that mail works at all, send a test message:

```bash
pnpm manage sendtestemail you@example.com
```

## See also

- [Email](../email.md)
- [All error codes](index.md)
