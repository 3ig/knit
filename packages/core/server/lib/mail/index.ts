/**
 * Framework-agnostic email, shared by Nitro and the `manage` CLI (Django: `django.core.mail`
 * with the 6.1 `MAILERS` setting).
 *
 * Named mailers map to a backend:
 * - `console`: pretty-prints every message to the terminal (the development default)
 * - `smtp`: sends through nodemailer, configured with a connection URL (`smtp://user:pass@host:587`)
 * - `memory`: appends to an in-process `outbox` array, for tests and scripts
 */
import type { Transporter } from 'nodemailer'

export type MailAddress = string

export interface MailMessage {
  to: MailAddress | MailAddress[]
  subject: string
  /** Plain-text body (always sent, so every client can read the message). */
  text: string
  /** Optional HTML alternative. */
  html?: string | undefined
  /** Defaults to the configured `defaultFrom`. */
  from?: MailAddress
  cc?: MailAddress | MailAddress[]
  bcc?: MailAddress | MailAddress[]
  replyTo?: MailAddress
  headers?: Record<string, string>
}

/** A message after defaults are applied, as handed to a backend and stored in the outbox. */
export interface SentMail {
  messageId: string
  mailer: string
  from: MailAddress
  to: MailAddress[]
  cc: MailAddress[]
  bcc: MailAddress[]
  replyTo?: MailAddress | undefined
  subject: string
  text: string
  html?: string | undefined
  headers: Record<string, string>
  date: Date
}

export type MailerConfig =
  | { backend: 'console' }
  | { backend: 'memory' }
  | { backend: 'smtp', url: string }
  | { backend: 'custom', send: (message: SentMail) => Promise<void> }

export type MailBackend = MailerConfig['backend']

export interface MailSettings {
  /** Sender used when a message has no `from` (Django: `DEFAULT_FROM_EMAIL`). */
  defaultFrom: MailAddress
  /** Named mailers (Django 6.1: `MAILERS`). `default` is used unless `sendMail(…, { using })` says otherwise. */
  mailers: Record<string, MailerConfig> & { default: MailerConfig }
}

export interface SendMailOptions {
  /** Name of the mailer to use. Default: `default`. */
  using?: string | undefined
}

interface MailState {
  settings: MailSettings
  outbox: SentMail[]
  transports: Map<string, Promise<Transporter>>
}

export const DEFAULT_FROM = 'Knit <webmaster@localhost>'

const STATE_KEY = Symbol.for('framework.mail.state')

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

export function getMailSettings(): MailSettings {
  return state().settings
}

/** Messages sent through `memory` mailers, oldest first (Django: `mail.outbox`). */
export function getOutbox(): readonly SentMail[] {
  return state().outbox
}

export function clearOutbox(): void {
  state().outbox.length = 0
}

export interface MailEnvConfig {
  /** `console` | `smtp` | `memory`. Empty: `smtp` when `url` is set, otherwise `console`. */
  mailer?: string
  /** SMTP connection URL, e.g. `smtp://user:pass@smtp.example.com:587` or `smtps://…:465`. */
  url?: string
  from?: string
}

/** Builds settings from flat config (`runtimeConfig.mail` or `NUXT_MAIL_*` env vars). */
export function mailSettingsFrom(config: MailEnvConfig): MailSettings {
  const url = config.url?.trim() ?? ''
  const requested = (config.mailer?.trim() || (url ? 'smtp' : 'console')) as MailBackend
  let mailer: MailerConfig
  switch (requested) {
    case 'smtp':
      if (!url) throw new Error('[knit:mail] The smtp mailer needs NUXT_MAIL_URL (e.g. smtp://user:pass@host:587).')
      mailer = { backend: 'smtp', url }
      break
    case 'memory':
      mailer = { backend: 'memory' }
      break
    case 'console':
      mailer = { backend: 'console' }
      break
    default:
      throw new Error(`[knit:mail] Unknown mailer "${String(requested)}". Use console, smtp or memory.`)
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
 * Sends one email through a configured mailer (Django: `send_mail`).
 * @example await sendMail({ to: 'ada@example.com', subject: 'Hi', text: 'Hello!' })
 */
export async function sendMail(message: MailMessage, options: SendMailOptions = {}): Promise<SentMail> {
  const { settings, outbox } = state()
  const name = options.using ?? 'default'
  const config = settings.mailers[name]
  if (!config) throw new Error(`[knit:mail] No mailer named "${name}" is configured.`)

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
    throw new Error('[knit:mail] A message needs at least one recipient.')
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
  return mail
}

export interface RenderedMail {
  subject: string
  text: string
  html?: string | undefined
}

export interface MailTemplateDefinition<P> {
  subject: string | ((props: P) => string)
  text: (props: P) => string
  html?: (props: P) => string
}

export interface MailTemplate<P> {
  render: (props: P) => RenderedMail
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
