/**
 * Framework-agnostic email, shared by Nitro and the `manage` CLI.
 *
 * Named mailers map to a backend:
 * - `console`: pretty-prints every message to the terminal (the development default)
 * - `smtp`: sends through nodemailer, configured with a connection URL (`smtp://user:pass@host:587`)
 * - `memory`: appends to an in-process `outbox` array, for tests and scripts
 */
import type { Transporter } from 'nodemailer'
import { knitError } from '../../../shared/errors'
import { recordRecent } from '../dev/recent'
import { withSpan } from '../telemetry'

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
