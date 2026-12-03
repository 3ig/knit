/**
 * Framework-agnostic email, shared by Nitro and the `manage` CLI.
 *
 * Named mailers map to a backend:
 * - `console`: pretty-prints every message to the terminal (the development default)
 * - `smtp`: sends through nodemailer, configured with a connection URL (`smtp://user:pass@host:587`)
 * - `memory`: appends to an in-process `outbox` array, for tests and scripts
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { Transporter } from 'nodemailer'
import { knitError } from '../../../shared/errors'
import { recordRecent } from '../dev/recent'
import { getLogger } from '../logger'
import { knitTask } from '../tasks/schema'
import { defineTask } from '../tasks/registry'
import { enqueue, getTaskRuntime } from '../tasks/runner'
import { withSpan } from '../telemetry'
import { eq } from 'drizzle-orm'

/** An email address, optionally with a display name: `ada@example.com` or `Ada <ada@example.com>`. */
export type MailAddress = string

/** What `sendMail()` takes. At least one of `to`, `cc` and `bcc` must name a recipient. */
export interface MailMessage {
  /** One or more recipients. */
  to: MailAddress | MailAddress[]
  /** Subject line. */
  subject: string
  /** Plain-text body (always sent, so every client can read the message). */
  text: string
  /** Optional HTML alternative. */
  html?: string | undefined
  /** Defaults to the configured `defaultFrom`. */
  from?: MailAddress
  /** Carbon-copy recipients. */
  cc?: MailAddress | MailAddress[]
  /** Blind carbon-copy recipients. */
  bcc?: MailAddress | MailAddress[]
  /** The `Reply-To` address. */
  replyTo?: MailAddress
  /** Extra headers, e.g. `{ 'List-Unsubscribe': '<https://example.com/unsubscribe>' }`. */
  headers?: Record<string, string>
}

/** A message after defaults are applied, as handed to a backend and stored in the outbox. */
export interface SentMail {
  /** The `Message-ID` header; the SMTP server's id when it returns one. */
  messageId: string
  /** Name of the mailer that sent it. */
  mailer: string
  /** Sender (the message's `from`, or the configured `defaultFrom`). */
  from: MailAddress
  /** Recipients, trimmed, empty entries removed. */
  to: MailAddress[]
  /** Carbon-copy recipients. */
  cc: MailAddress[]
  /** Blind carbon-copy recipients. */
  bcc: MailAddress[]
  /** The `Reply-To` address. */
  replyTo?: MailAddress | undefined
  /** Subject line. */
  subject: string
  /** Plain-text body. */
  text: string
  /** HTML alternative, if any. */
  html?: string | undefined
  /** Extra headers. */
  headers: Record<string, string>
  /** When it was sent. */
  date: Date
}

/**
 * One named mailer: `console` prints, `memory` appends to the outbox, `smtp` sends through a
 * connection URL, and `custom` hands each message to your `send` function (an HTTP email API, say).
 */
export type MailerConfig
  = | { backend: 'console' }
    | { backend: 'memory' }
    | { backend: 'smtp', url: string }
    | { backend: 'custom', send: (message: SentMail) => Promise<void> }

/** The mailer backends: `console`, `memory`, `smtp` or `custom`. */
export type MailBackend = MailerConfig['backend']

/** What `configureMail()` takes and `getMailSettings()` returns. */
export interface MailSettings {
  /** Sender used when a message has no `from`. */
  defaultFrom: MailAddress
  /** Named mailers. `default` is used unless `sendMail(…, { using })` says otherwise. */
  mailers: Record<string, MailerConfig> & { default: MailerConfig }
  /**
   * Encrypts messages queued with `queueMail()` while they wait in `knit_task`, so a reset link
   * can't be read from the task table. Knit sets it from the auth secret.
   */
  queueSecret?: string | undefined
}

/** The second argument of `sendMail()`. */
export interface SendMailOptions {
  /**
   * Name of the mailer to use.
   * @default 'default'
   */
  using?: string | undefined
}

interface MailState {
  settings: MailSettings
  outbox: SentMail[]
  transports: Map<string, Promise<Transporter>>
}

/** The sender used when neither the message nor the settings name one. */
export const DEFAULT_FROM = 'Knit <webmaster@localhost>'

const STATE_KEY = Symbol.for('knit.mail.state')

/** Stored on globalThis so duplicated module instances (HMR, multiple bundles) share one outbox. */
function state(): MailState {
  const g = globalThis as typeof globalThis & { [STATE_KEY]?: MailState }
  return (g[STATE_KEY] ??= {
    settings: { defaultFrom: DEFAULT_FROM, mailers: { default: { backend: 'console' } } },
    outbox: [],
    transports: new Map(),
  })
}

/** Replaces the mail settings (Nitro does this at startup from `runtimeConfig.mail`). */
export function configureMail(settings: MailSettings): void {
  const s = state()
  s.settings = settings
  for (const transport of s.transports.values()) {
    void transport.then(t => t.close()).catch(() => undefined)
  }
  s.transports.clear()
}

/** @internal The mail settings in effect in this process. */
export function getMailSettings(): MailSettings {
  return state().settings
}

/** Messages sent through `memory` mailers, oldest first. */
export function getOutbox(): readonly SentMail[] {
  return state().outbox
}

/** Empties the outbox of `memory` mailers (between tests, say). */
export function clearOutbox(): void {
  state().outbox.length = 0
}

/** @internal Flat mail config, as in `runtimeConfig.mail` or the `NUXT_MAIL_*` variables; see `mailSettingsFrom()`. */
export interface MailEnvConfig {
  /** `console` | `smtp` | `memory`. Empty: `smtp` when `url` is set, otherwise `console`. */
  mailer?: string
  /** SMTP connection URL, e.g. `smtp://user:pass@smtp.example.com:587` or `smtps://…:465`. */
  url?: string
  /** Default sender. Empty: `DEFAULT_FROM`. */
  from?: string
}

/** @internal Builds settings from flat config (`runtimeConfig.mail` or `NUXT_MAIL_*` env vars). */
export function mailSettingsFrom(config: MailEnvConfig): MailSettings {
  const url = config.url?.trim() ?? ''
  const requested = (config.mailer?.trim() || (url ? 'smtp' : 'console')) as MailBackend
  let mailer: MailerConfig
  switch (requested) {
    case 'smtp':
      if (!url) throw knitError('KNIT_E1002', '[knit:mail] The smtp mailer needs NUXT_MAIL_URL (e.g. smtp://user:pass@host:587).')
      mailer = { backend: 'smtp', url }
      break
    case 'memory':
      mailer = { backend: 'memory' }
      break
    case 'console':
      mailer = { backend: 'console' }
      break
    default:
      throw knitError('KNIT_E1001', `[knit:mail] Unknown mailer "${String(requested)}". Use console, smtp or memory.`)
  }
  return { defaultFrom: config.from?.trim() || DEFAULT_FROM, mailers: { default: mailer } }
}

function list(value: MailAddress | MailAddress[] | undefined): MailAddress[] {
  if (!value) return []
  return (Array.isArray(value) ? value : [value]).map(v => v.trim()).filter(Boolean)
}

function messageId(): string {
  return `<${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 10)}@knit>`
}

const useColor = typeof process !== 'undefined' && Boolean(process.stdout?.isTTY) && !process.env['NO_COLOR']
const paint = (code: number, value: string): string => (useColor ? `\u001B[${code}m${value}\u001B[0m` : value)

function printToConsole(mail: SentMail): void {
  const rule = paint(2, '─'.repeat(72))
  const header = (name: string, value: string): string => `${paint(2, name.padEnd(9))}${value}`
  const lines = [
    '',
    rule,
    `${paint(36, '✉')}  ${paint(1, mail.subject)}  ${paint(2, `(mailer: ${mail.mailer}, console)`)}`,
    rule,
    header('From', mail.from),
    header('To', mail.to.join(', ')),
    ...(mail.cc.length ? [header('Cc', mail.cc.join(', '))] : []),
    ...(mail.bcc.length ? [header('Bcc', mail.bcc.join(', '))] : []),
    ...(mail.replyTo ? [header('Reply-To', mail.replyTo)] : []),
    header('Date', mail.date.toISOString()),
    rule,
    // Links on their own line stay clickable in terminals.
    mail.text.replace(/(https?:\/\/\S+)/g, url => paint(4, url)),
    ...(mail.html ? [rule, paint(2, `(HTML alternative: ${mail.html.length} characters)`)] : []),
    rule,
    '',
  ]
  console.info(lines.join('\n'))
}

async function smtpTransport(name: string, url: string): Promise<Transporter> {
  const s = state()
  let transport = s.transports.get(name)
  if (!transport) {
    transport = import('nodemailer').then(mod => mod.default.createTransport(url))
    s.transports.set(name, transport)
  }
  return transport
}

/**
 * Sends one email through a configured mailer and resolves with the message as sent.
 * Throws `KNIT_E1801` for an unknown mailer and `KNIT_E1802` when there is no recipient.
 * @example
 * await sendMail({
 *   to: user.email,
 *   subject: 'Your export is ready',
 *   text: `Download it here: ${url}`,
 *   html: `<p><a href="${escapeMailHtml(url)}">Download your export</a></p>`,
 * })
 * await sendMail({ to: 'ops@example.com', subject: 'Nightly report', text: report }, { using: 'bulk' })
 */
export async function sendMail(message: MailMessage, options: SendMailOptions = {}): Promise<SentMail> {
  return withSpan('mail.send', { 'knit.mail.mailer': options.using ?? 'default' }, () => send(message, options), { kind: 'client' })
}

async function send(message: MailMessage, options: SendMailOptions): Promise<SentMail> {
  const { settings, outbox } = state()
  const name = options.using ?? 'default'
  const config = settings.mailers[name]
  if (!config) throw knitError('KNIT_E1801', `[knit:mail] No mailer named "${name}" is configured.`)

  const mail: SentMail = {
    messageId: messageId(),
    mailer: name,
    from: message.from?.trim() || settings.defaultFrom,
    to: list(message.to),
    cc: list(message.cc),
    bcc: list(message.bcc),
    replyTo: message.replyTo,
    subject: message.subject,
    text: message.text,
    html: message.html,
    headers: message.headers ?? {},
    date: new Date(),
  }
  if (!mail.to.length && !mail.cc.length && !mail.bcc.length) {
    throw knitError('KNIT_E1802', '[knit:mail] A message needs at least one recipient.')
  }

  switch (config.backend) {
    case 'console':
      printToConsole(mail)
      break
    case 'memory':
      outbox.push(mail)
      break
    case 'custom':
      await config.send(mail)
      break
    case 'smtp': {
      const transport = await smtpTransport(name, config.url)
      const info = await transport.sendMail({
        messageId: mail.messageId,
        from: mail.from,
        to: mail.to,
        cc: mail.cc,
        bcc: mail.bcc,
        replyTo: mail.replyTo,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        headers: mail.headers,
        date: mail.date,
      })
      if (typeof info.messageId === 'string') mail.messageId = info.messageId
      break
    }
  }
  // Under `nuxt dev`, every mailer's messages are visible to agents (MCP `knit_outbox`).
  recordRecent('mail', {
    time: mail.date.toISOString(),
    mailer: name,
    from: mail.from,
    to: mail.to,
    cc: mail.cc,
    bcc: mail.bcc,
    subject: mail.subject,
    ...(mail.text !== undefined ? { text: mail.text } : {}),
    ...(mail.html !== undefined ? { html: mail.html } : {}),
  })
  return mail
}

/** What the `knit.send-mail` task carries: the message and the mailer to send it with. */
interface QueuedMail {
  message?: MailMessage
  /** The message, encrypted with `queueSecret` (used instead of `message` when a secret is set). */
  sealed?: string
  using?: string | undefined
}

const sealKey = (secret: string): Buffer => createHash('sha256').update(`knit.mail.queue:${secret}`).digest()

function sealMessage(message: MailMessage, secret: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', sealKey(secret), iv)
  const body = Buffer.concat([cipher.update(JSON.stringify(message), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}

function openMessage(sealed: string, secret: string): MailMessage {
  const raw = Buffer.from(sealed, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', sealKey(secret), raw.subarray(0, 12))
  decipher.setAuthTag(raw.subarray(12, 28))
  return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')) as MailMessage
}

/** Attempts for a queued email. With the default 30 s base delay the last retry is about 7 minutes in. */
const QUEUED_MAIL_ATTEMPTS = 5

/**
 * @internal
 * Core task behind `queueMail()`: sends one message, and retries with a growing delay when the
 * mailer fails. Once the message is sent, or has failed for the last time, the task empties its
 * own payload, so a reset link doesn't stay in `knit_task`.
 */
export const sendMailTask = defineTask({
  name: 'knit.send-mail',
  description: 'Send one email queued with queueMail(), retrying when the mailer fails.',
  maxAttempts: QUEUED_MAIL_ATTEMPTS,
  retryDelay: 30,
  async run(payload: QueuedMail, ctx) {
    const secret = state().settings.queueSecret
    const message = payload.sealed
      ? (secret ? openMessage(payload.sealed, secret) : undefined)
      : payload.message
    if (payload.sealed && !message) throw knitError('KNIT_E1803', '[knit:mail] This email was queued encrypted, and this process cannot read it: NUXT_BETTER_AUTH_SECRET is missing or differs from the one it was queued with.')
    if (!message) return { sent: false }
    const forget = async (): Promise<void> => {
      if (ctx.id === null) return
      await ctx.db.update(knitTask).set({ payload: {} }).where(eq(knitTask.id, ctx.id)).catch(() => undefined)
    }
    try {
      const mail = await sendMail(message, { using: payload.using })
      await forget()
      return { sent: true, messageId: mail.messageId }
    }
    catch (error) {
      if (ctx.attempt >= QUEUED_MAIL_ATTEMPTS) await forget()
      throw error
    }
  },
})

/**
 * Sends one email without letting the mailer fail the caller. Use it for mail a request triggers;
 * `sendMail()` when you need to know the message went out.
 *
 * - `database` task backend: the message becomes a `knit.send-mail` task and this returns at once.
 *   A worker sends it, trying up to five times with a growing delay.
 * - `immediate` backend (the default): it is sent now, in this process. A failure is logged and
 *   not retried.
 *
 * Throws `KNIT_E1802` at once when there is no recipient.
 * @experimental
 * @example
 * await queueMail({ to: user.email, subject: 'Your export is ready', text: `Download it here: ${url}` })
 */
export async function queueMail(message: MailMessage, options: SendMailOptions = {}): Promise<void> {
  if (!list(message.to).length && !list(message.cc).length && !list(message.bcc).length) {
    throw knitError('KNIT_E1802', '[knit:mail] A message needs at least one recipient.')
  }
  const secret = state().settings.queueSecret
  const payload: QueuedMail = { ...(secret ? { sealed: sealMessage(message, secret) } : { message }), using: options.using }
  let backend: string
  try {
    backend = getTaskRuntime().backend
  }
  catch {
    // No task runtime (a standalone script): send in the background all the same.
    backend = 'none'
  }
  if (backend === 'database') {
    await enqueue(sendMailTask, payload)
    return
  }
  // Awaited, so a serverless host can't freeze the process before the message leaves; a failure
  // is logged (by the task runner on the immediate backend) and never reaches the caller.
  if (backend === 'immediate') {
    await enqueue(sendMailTask, payload).catch(() => undefined)
    return
  }
  await sendMail(message, options).catch((error: unknown) => {
    getLogger('mail').error(`Queued email "${message.subject}" was not sent: ${error instanceof Error ? error.message : String(error)}`)
  })
}

/** A template's output for one set of props. */
export interface RenderedMail {
  /** Subject line. */
  subject: string
  /** Plain-text body. */
  text: string
  /** HTML alternative, when the template has one. */
  html?: string | undefined
}

/** What `defineMailTemplate()` takes: render functions of the props `P`. */
export interface MailTemplateDefinition<P> {
  /** Subject line, fixed or built from the props. */
  subject: string | ((props: P) => string)
  /** Builds the plain-text body. */
  text: (props: P) => string
  /** Builds the HTML alternative. Escape interpolated values with `escapeMailHtml()`. */
  html?: (props: P) => string
}

/** A template made by `defineMailTemplate()`. */
export interface MailTemplate<P> {
  /** Renders the subject and bodies without sending (previews, tests). */
  render: (props: P) => RenderedMail
  /** Renders and sends to `to`; `overrides` sets other message fields and the mailer (`using`). */
  send: (
    to: MailAddress | MailAddress[],
    props: P,
    overrides?: Omit<MailMessage, 'to' | 'subject' | 'text' | 'html'> & SendMailOptions,
  ) => Promise<SentMail>
  /**
   * Renders and sends with `queueMail()`: a failing mailer doesn't fail the caller.
   * @experimental
   */
  queue: (
    to: MailAddress | MailAddress[],
    props: P,
    overrides?: Omit<MailMessage, 'to' | 'subject' | 'text' | 'html'> & SendMailOptions,
  ) => Promise<void>
}

/**
 * A small typed template: render functions of the props.
 * @example
 * const welcome = defineMailTemplate<{ name: string }>({
 *   subject: p => `Welcome, ${p.name}`,
 *   text: p => `Hi ${p.name}, thanks for signing up.`,
 * })
 * await welcome.send('ada@example.com', { name: 'Ada' })
 */
export function defineMailTemplate<P>(definition: MailTemplateDefinition<P>): MailTemplate<P> {
  const render = (props: P): RenderedMail => ({
    subject: typeof definition.subject === 'function' ? definition.subject(props) : definition.subject,
    text: definition.text(props),
    html: definition.html?.(props),
  })
  return {
    render,
    send(to, props, overrides = {}) {
      const { using, ...rest } = overrides
      return sendMail({ ...rest, ...render(props), to }, { using })
    },
    queue(to, props, overrides = {}) {
      const { using, ...rest } = overrides
      return queueMail({ ...rest, ...render(props), to }, { using })
    },
  }
}

/** Escapes text for interpolation into HTML email bodies. */
export function escapeMailHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
