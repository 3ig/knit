# Email

Sending mail, mailers, templates and the test outbox. For concepts and examples, read the [guide](../email.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## `@knit-framework/core/mail`

### clearOutbox

Empties the outbox of `memory` mailers (between tests, say).

```ts
function clearOutbox(): void;
```

`import { clearOutbox } from '@knit-framework/core/mail'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L150)

### configureMail

Replaces the mail settings (Nitro does this at startup from `runtimeConfig.mail`).

```ts
function configureMail(settings: MailSettings): void;
```

`import { configureMail } from '@knit-framework/core/mail'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L130)

### DEFAULT_FROM

The sender used when neither the message nor the settings name one.

```ts
const DEFAULT_FROM: "Knit <webmaster@localhost>"
```

`import { DEFAULT_FROM } from '@knit-framework/core/mail'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L115)

### defineMailTemplate

A small typed template: render functions of the props.

```ts
function defineMailTemplate<P>(definition: MailTemplateDefinition<P>): MailTemplate<P>;
```

`import { defineMailTemplate } from '@knit-framework/core/mail'`

**Example**

```ts
const welcome = defineMailTemplate<{ name: string }>({
  subject: p => `Welcome, ${p.name}`,
  text: p => `Hi ${p.name}, thanks for signing up.`,
})
await welcome.send('ada@example.com', { name: 'Ada' })
```

**Example**

```ts
const welcome = defineMailTemplate<{ name: string }>({
  subject: p => `Welcome, ${p.name}`,
  text: p => `Hi ${p.name}, thanks for signing up.`,
})
await welcome.send('ada@example.com', { name: 'Ada' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L470)

### escapeMailHtml

Escapes text for interpolation into HTML email bodies.

```ts
function escapeMailHtml(value: string): string;
```

`import { escapeMailHtml } from '@knit-framework/core/mail'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L490)

### getOutbox

Messages sent through `memory` mailers, oldest first.

```ts
function getOutbox(): readonly SentMail[];
```

`import { getOutbox } from '@knit-framework/core/mail'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L145)

### MailAddress

An email address, optionally with a display name: `ada@example.com` or `Ada <ada@example.com>`.

```ts
type MailAddress = string;
```

`import { MailAddress } from '@knit-framework/core/mail'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L21)

### MailBackend

The mailer backends: `console`, `memory`, `smtp` or `custom`.

```ts
type MailBackend = MailerConfig['backend'];
```

`import { MailBackend } from '@knit-framework/core/mail'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L84)

### MailerConfig

One named mailer: `console` prints, `memory` appends to the outbox, `smtp` sends through a
connection URL, and `custom` hands each message to your `send` function (an HTTP email API, say).

```ts
type MailerConfig = {
    backend: 'console';
} | {
    backend: 'memory';
} | {
    backend: 'smtp';
    url: string;
} | {
    backend: 'custom';
    send: (message: SentMail) => Promise<void>;
};
```

`import { MailerConfig } from '@knit-framework/core/mail'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L77)

### MailMessage

What `sendMail()` takes. At least one of `to`, `cc` and `bcc` must name a recipient.

```ts
interface MailMessage {
    to: MailAddress | MailAddress[];
    subject: string;
    text: string;
    html?: string | undefined;
    from?: MailAddress;
    cc?: MailAddress | MailAddress[];
    bcc?: MailAddress | MailAddress[];
    replyTo?: MailAddress;
    headers?: Record<string, string>;
}
```

`import { MailMessage } from '@knit-framework/core/mail'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `to` | `MailAddress | MailAddress[]` |  | One or more recipients. |
| `subject` | `string` |  | Subject line. |
| `text` | `string` |  | Plain-text body (always sent, so every client can read the message). |
| `html?` | `string | undefined` |  | Optional HTML alternative. |
| `from?` | `MailAddress` |  | Defaults to the configured `defaultFrom`. |
| `cc?` | `MailAddress | MailAddress[]` |  | Carbon-copy recipients. |
| `bcc?` | `MailAddress | MailAddress[]` |  | Blind carbon-copy recipients. |
| `replyTo?` | `MailAddress` |  | The `Reply-To` address. |
| `headers?` | `Record<string, string>` |  | Extra headers, e.g. `{ 'List-Unsubscribe': '<https://example.com/unsubscribe>' }`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L24)

### MailSettings

What `configureMail()` takes and `getMailSettings()` returns.

```ts
interface MailSettings {
    defaultFrom: MailAddress;
    mailers: Record<string, MailerConfig> & {
        default: MailerConfig;
    };
    queueSecret?: string | undefined;
}
```

`import { MailSettings } from '@knit-framework/core/mail'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `defaultFrom` | `MailAddress` |  | Sender used when a message has no `from`. |
| `mailers` | `Record<string, MailerConfig> & { default: MailerConfig }` |  | Named mailers. `default` is used unless `sendMail(…, { using })` says otherwise. |
| `queueSecret?` | `string | undefined` |  | Encrypts messages queued with `queueMail()` while they wait in `knit_task`, so a reset link can't be read from the task table. Knit sets it from the auth secret. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L87)

### MailTemplate

A template made by `defineMailTemplate()`.

```ts
interface MailTemplate<P> {
    render: (props: P) => RenderedMail;
    send: (to: MailAddress | MailAddress[], props: P, overrides?: Omit<MailMessage, 'to' | 'subject' | 'text' | 'html'> & SendMailOptions) => Promise<SentMail>;
    queue: (to: MailAddress | MailAddress[], props: P, overrides?: Omit<MailMessage, 'to' | 'subject' | 'text' | 'html'> & SendMailOptions) => Promise<void>;
}
```

`import { MailTemplate } from '@knit-framework/core/mail'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `render` | `(props: P) => RenderedMail` |  | Renders the subject and bodies without sending (previews, tests). |
| `send` | `( to: MailAddress | MailAddress[], props: P, overrides?: Omit<MailMessage, 'to' | 'subject' | 'text' | 'html'> & SendMailOptions, ) => Promise<SentMail>` |  | Renders and sends to `to`; `overrides` sets other message fields and the mailer (`using`). |
| `queue` | `( to: MailAddress | MailAddress[], props: P, overrides?: Omit<MailMessage, 'to' | 'subject' | 'text' | 'html'> & SendMailOptions, ) => Promise<void>` |  | Renders and sends with `queueMail()`: a failing mailer doesn't fail the caller. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L441)

### MailTemplateDefinition

What `defineMailTemplate()` takes: render functions of the props `P`.

```ts
interface MailTemplateDefinition<P> {
    subject: string | ((props: P) => string);
    text: (props: P) => string;
    html?: (props: P) => string;
}
```

`import { MailTemplateDefinition } from '@knit-framework/core/mail'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `subject` | `string | ((props: P) => string)` |  | Subject line, fixed or built from the props. |
| `text` | `(props: P) => string` |  | Builds the plain-text body. |
| `html?` | `(props: P) => string` |  | Builds the HTML alternative. Escape interpolated values with `escapeMailHtml()`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L431)

### queueMail

> **Experimental.** May change in a minor release; the changelog says when it does.

Sends one email without letting the mailer fail the caller. Use it for mail a request triggers;
`sendMail()` when you need to know the message went out.

- `database` task backend: the message becomes a `knit.send-mail` task and this returns at once.
  A worker sends it, trying up to five times with a growing delay.
- `immediate` backend (the default): it is sent now, in this process. A failure is logged and
  not retried.

Throws `KNIT_E1802` at once when there is no recipient.

```ts
async function queueMail(message: MailMessage, options: SendMailOptions = {}): Promise<void>;
```

`import { queueMail } from '@knit-framework/core/mail'`

**Example**

```ts
await queueMail({ to: user.email, subject: 'Your export is ready', text: `Download it here: ${url}` })
```

**Example**

```ts
await queueMail({ to: user.email, subject: 'Your export is ready', text: `Download it here: ${url}` })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L391)

### RenderedMail

A template's output for one set of props.

```ts
interface RenderedMail {
    subject: string;
    text: string;
    html?: string | undefined;
}
```

`import { RenderedMail } from '@knit-framework/core/mail'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `subject` | `string` |  | Subject line. |
| `text` | `string` |  | Plain-text body. |
| `html?` | `string | undefined` |  | HTML alternative, when the template has one. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L421)

### sendMail

Sends one email through a configured mailer and resolves with the message as sent.
Throws `KNIT_E1801` for an unknown mailer and `KNIT_E1802` when there is no recipient.

```ts
async function sendMail(message: MailMessage, options: SendMailOptions = {}): Promise<SentMail>;
```

`import { sendMail } from '@knit-framework/core/mail'`

**Example**

```ts
await sendMail({
  to: user.email,
  subject: 'Your export is ready',
  text: `Download it here: ${url}`,
  html: `<p><a href="${escapeMailHtml(url)}">Download your export</a></p>`,
})
await sendMail({ to: 'ops@example.com', subject: 'Nightly report', text: report }, { using: 'bulk' })
```

**Example**

```ts
await sendMail({
  to: user.email,
  subject: 'Your export is ready',
  text: `Download it here: ${url}`,
  html: `<p><a href="${escapeMailHtml(url)}">Download your export</a></p>`,
})
await sendMail({ to: 'ops@example.com', subject: 'Nightly report', text: report }, { using: 'bulk' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L244)

### SendMailOptions

The second argument of `sendMail()`.

```ts
interface SendMailOptions {
    using?: string | undefined;
}
```

`import { SendMailOptions } from '@knit-framework/core/mail'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `using?` | `string | undefined` | `'default'` | Name of the mailer to use. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L100)

### SentMail

A message after defaults are applied, as handed to a backend and stored in the outbox.

```ts
interface SentMail {
    messageId: string;
    mailer: string;
    from: MailAddress;
    to: MailAddress[];
    cc: MailAddress[];
    bcc: MailAddress[];
    replyTo?: MailAddress | undefined;
    subject: string;
    text: string;
    html?: string | undefined;
    headers: Record<string, string>;
    date: Date;
}
```

`import { SentMail } from '@knit-framework/core/mail'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `messageId` | `string` |  | The `Message-ID` header; the SMTP server's id when it returns one. |
| `mailer` | `string` |  | Name of the mailer that sent it. |
| `from` | `MailAddress` |  | Sender (the message's `from`, or the configured `defaultFrom`). |
| `to` | `MailAddress[]` |  | Recipients, trimmed, empty entries removed. |
| `cc` | `MailAddress[]` |  | Carbon-copy recipients. |
| `bcc` | `MailAddress[]` |  | Blind carbon-copy recipients. |
| `replyTo?` | `MailAddress | undefined` |  | The `Reply-To` address. |
| `subject` | `string` |  | Subject line. |
| `text` | `string` |  | Plain-text body. |
| `html?` | `string | undefined` |  | HTML alternative, if any. |
| `headers` | `Record<string, string>` |  | Extra headers. |
| `date` | `Date` |  | When it was sent. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/index.ts#L46)

## `@knit-framework/core/mail/templates`

### invitationEmail

The organization invitation email Knit's auth sends: a link to `url` (`/accounts/invitations/<id>`),
where the invited person accepts or declines. Written in English, German or Spanish (`locale`).

```ts
const invitationEmail: MailTemplate<InvitationEmailProps>
```

`import { invitationEmail } from '@knit-framework/core/mail/templates'`

**Example**

```ts
await invitationEmail.send('grace@example.com', { name: 'grace@example.com', inviter: 'Ada', organization: 'Acme', role: 'member', url, siteName: 'Knit', locale: 'de' })
```

**Example**

```ts
await invitationEmail.send('grace@example.com', { name: 'grace@example.com', inviter: 'Ada', organization: 'Acme', role: 'member', url, siteName: 'Knit', locale: 'de' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/templates.ts#L199)

### invitationEmailLocale

Picks the invitation email's language from a `Cookie` header (`knit_locale`) and an
`Accept-Language` header; English when neither names `de` or `es`.

```ts
function invitationEmailLocale(cookie: string | null | undefined, acceptLanguage: string | null | undefined): InvitationEmailLocale;
```

`import { invitationEmailLocale } from '@knit-framework/core/mail/templates'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/templates.ts#L178)

### InvitationEmailLocale

The languages the invitation email is written in.

```ts
type InvitationEmailLocale = 'en' | 'de' | 'es';
```

`import { InvitationEmailLocale } from '@knit-framework/core/mail/templates'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/templates.ts#L102)

### InvitationEmailProps

What the invitation email shows.

```ts
interface InvitationEmailProps extends ActionEmailProps {
    inviter: string;
    organization: string;
    role: string;
    locale?: InvitationEmailLocale;
}
```

`import { InvitationEmailProps } from '@knit-framework/core/mail/templates'`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `inviter` | `string` |  | Who invited them (name, or email). |
| `organization` | `string` |  | The organization's name. |
| `role` | `string` |  | The role they will have (`member`, `admin`, `owner`). |
| `locale?` | `InvitationEmailLocale` |  | The language: the inviter's (`knit_locale` cookie, then `Accept-Language`). Default: `en`. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/templates.ts#L105)

### passwordResetEmail

The password-reset email Knit's auth sends: a link to `url` that expires in one hour.

```ts
const passwordResetEmail: MailTemplate<ActionEmailProps>
```

`import { passwordResetEmail } from '@knit-framework/core/mail/templates'`

**Example**

```ts
await passwordResetEmail.send(user.email, { name: user.name, url: resetUrl, siteName: 'Acme' })
```

**Example**

```ts
await passwordResetEmail.send(user.email, { name: user.name, url: resetUrl, siteName: 'Acme' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/templates.ts#L30)

### testEmail

The message `pnpm manage sendtestemail` sends to check the mail setup.

```ts
const testEmail: MailTemplate<{ siteName: string; mailer: string; }>
```

`import { testEmail } from '@knit-framework/core/mail/templates'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/templates.ts#L215)

### verifyEmailEmail

The email-verification email Knit's auth sends: a link to `url` that confirms the address.

```ts
const verifyEmailEmail: MailTemplate<ActionEmailProps>
```

`import { verifyEmailEmail } from '@knit-framework/core/mail/templates'`

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/templates.ts#L80)

### welcomeEmail

> **Experimental.** May change in a minor release; the changelog says when it does.

The email a user added in the admin without a password gets: a link to `url` where they choose
one. The link works for 7 days; after that, "Forgot password" sends a new one.

```ts
const welcomeEmail: MailTemplate<ActionEmailProps>
```

`import { welcomeEmail } from '@knit-framework/core/mail/templates'`

**Example**

```ts
await welcomeEmail.send(user.email, { name: user.name, url: setPasswordUrl, siteName: 'Acme' })
```

**Example**

```ts
await welcomeEmail.send(user.email, { name: user.name, url: setPasswordUrl, siteName: 'Acme' })
```

[Source](https://github.com/3ig/knit/blob/main/packages/core/server/lib/mail/templates.ts#L58)

## See also

- [API reference](index.md)
