/**
 * Built-in emails for the account flows (password reset, email verification, organization invitations).
 */
import { defineMailTemplate, escapeMailHtml } from './index'

interface ActionEmailProps {
  name: string
  url: string
  siteName: string
}

function actionHtml(intro: string, button: string, props: ActionEmailProps, outro: string, words: { greeting: string, pasteLink: string } = { greeting: `Hi ${escapeMailHtml(props.name)},`, pasteLink: 'Or paste this link into your browser:' }): string {
  const url = escapeMailHtml(props.url)
  return `<!doctype html>
<html><body style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.5;color:#18181b;max-width:560px;margin:0 auto;padding:24px">
<p>${words.greeting}</p>
<p>${intro}</p>
<p style="margin:28px 0"><a href="${url}" style="background:#4f46e5;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">${button}</a></p>
<p style="font-size:13px;color:#52525b">${words.pasteLink}<br><a href="${url}">${url}</a></p>
<p style="font-size:13px;color:#52525b">${outro}</p>
<p style="font-size:13px;color:#71717a">— ${escapeMailHtml(props.siteName)}</p>
</body></html>`
}

/**
 * The password-reset email Knit's auth sends: a link to `url` that expires in one hour.
 * @example
 * await passwordResetEmail.send(user.email, { name: user.name, url: resetUrl, siteName: 'Acme' })
 */
export const passwordResetEmail = defineMailTemplate<ActionEmailProps>({
  subject: p => `Reset your ${p.siteName} password`,
  text: p => [
    `Hi ${p.name},`,
    '',
    'Someone asked to reset the password for your account. Open this link to choose a new one:',
    '',
    p.url,
    '',
    'The link expires in one hour. If you did not ask for this, you can ignore this email.',
    '',
    `— ${p.siteName}`,
  ].join('\n'),
  html: p => actionHtml(
    'Someone asked to reset the password for your account. Click below to choose a new one.',
    'Reset password',
    p,
    'The link expires in one hour. If you did not ask for this, you can ignore this email.',
  ),
})

/**
 * The email a user added in the admin without a password gets: a link to `url` where they choose
 * one. The link works for 7 days; after that, "Forgot password" sends a new one.
 * @example
 * await welcomeEmail.send(user.email, { name: user.name, url: setPasswordUrl, siteName: 'Acme' })
 * @experimental
 */
export const welcomeEmail = defineMailTemplate<ActionEmailProps>({
  subject: p => `Your ${p.siteName} account`,
  text: p => [
    `Hi ${p.name},`,
    '',
    `An account on ${p.siteName} was created for you. Open this link to choose your password:`,
    '',
    p.url,
    '',
    'The link works for 7 days. After that, use "Forgot password" on the sign-in page with this address.',
    '',
    `— ${p.siteName}`,
  ].join('\n'),
  html: p => actionHtml(
    `An account on ${escapeMailHtml(p.siteName)} was created for you. Click below to choose your password.`,
    'Choose password',
    p,
    'The link works for 7 days. After that, use “Forgot password” on the sign-in page with this address.',
  ),
})

/** The email-verification email Knit's auth sends: a link to `url` that confirms the address. */
export const verifyEmailEmail = defineMailTemplate<ActionEmailProps>({
  subject: p => `Confirm your email for ${p.siteName}`,
  text: p => [
    `Hi ${p.name},`,
    '',
    'Please confirm your email address by opening this link:',
    '',
    p.url,
    '',
    'If you did not create an account, you can ignore this email.',
    '',
    `— ${p.siteName}`,
  ].join('\n'),
  html: p => actionHtml(
    'Please confirm your email address.',
    'Confirm email',
    p,
    'If you did not create an account, you can ignore this email.',
  ),
})

/** The languages the invitation email is written in. */
export type InvitationEmailLocale = 'en' | 'de' | 'es'

/** What the invitation email shows. */
export interface InvitationEmailProps extends ActionEmailProps {
  /** Who invited them (name, or email). */
  inviter: string
  /** The organization's name. */
  organization: string
  /** The role they will have (`member`, `admin`, `owner`). */
  role: string
  /** The language: the inviter's (`knit_locale` cookie, then `Accept-Language`). Default: `en`. */
  locale?: InvitationEmailLocale
}

type InvitationWords = Record<'subject' | 'greeting' | 'intro' | 'button' | 'pasteLink' | 'outro', (p: InvitationEmailProps) => string>

/** The invitation email in each language; `name` is the invited address (the account may not exist yet). */
const INVITATION_WORDS: Record<InvitationEmailLocale, InvitationWords> = {
  en: {
    subject: p => `${p.inviter} invited you to ${p.organization} on ${p.siteName}`,
    greeting: () => 'Hi,',
    intro: p => `${p.inviter} invited you to join ${p.organization} on ${p.siteName} as ${p.role}. Open the link to accept or decline; sign in or create an account with this email address first.`,
    button: () => 'View invitation',
    pasteLink: () => 'Or paste this link into your browser:',
    outro: () => 'If you did not expect this invitation, you can ignore this email.',
  },
  de: {
    subject: p => `${p.inviter} hat dich zu ${p.organization} auf ${p.siteName} eingeladen`,
    greeting: () => 'Hallo,',
    intro: p => `${p.inviter} hat dich eingeladen, ${p.organization} auf ${p.siteName} als ${p.role} beizutreten. Öffne den Link, um anzunehmen oder abzulehnen; melde dich vorher mit dieser E-Mail-Adresse an oder erstelle ein Konto.`,
    button: () => 'Einladung ansehen',
    pasteLink: () => 'Oder kopiere diesen Link in deinen Browser:',
    outro: () => 'Wenn du diese Einladung nicht erwartet hast, kannst du diese E-Mail ignorieren.',
  },
  es: {
    subject: p => `${p.inviter} te ha invitado a ${p.organization} en ${p.siteName}`,
    greeting: () => 'Hola:',
    intro: p => `${p.inviter} te ha invitado a unirte a ${p.organization} en ${p.siteName} como ${p.role}. Abre el enlace para aceptar o rechazar; antes, inicia sesión o crea una cuenta con esta dirección de correo.`,
    button: () => 'Ver invitación',
    pasteLink: () => 'O pega este enlace en tu navegador:',
    outro: () => 'Si no esperabas esta invitación, puedes ignorar este correo.',
  },
}

/** The built-in roles in each language; other roles are shown as they are. */
const ROLE_WORDS: Record<InvitationEmailLocale, Record<string, string>> = {
  en: { owner: 'owner', admin: 'admin', member: 'member' },
  de: { owner: 'Inhaber', admin: 'Admin', member: 'Mitglied' },
  es: { owner: 'propietario', admin: 'administrador', member: 'miembro' },
}

function invitationWords(p: InvitationEmailProps): InvitationWords {
  return INVITATION_WORDS[p.locale ?? 'en'] ?? INVITATION_WORDS.en
}

/** `p` with its role in the email's language (`member` → `Mitglied`). */
function withRoleWord(p: InvitationEmailProps): InvitationEmailProps {
  const words = ROLE_WORDS[p.locale ?? 'en'] ?? ROLE_WORDS.en
  return { ...p, role: p.role.split(',').map(r => words[r.trim()] ?? r.trim()).join(', ') }
}

/** A cookie value, percent-decoded; as sent when it is not valid percent-encoding (`%E0`). */
function decodedOrRaw(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  try {
    return decodeURIComponent(value)
  }
  catch {
    return value
  }
}

/**
 * Picks the invitation email's language from a `Cookie` header (`knit_locale`) and an
 * `Accept-Language` header; English when neither names `de` or `es`.
 */
export function invitationEmailLocale(cookie: string | null | undefined, acceptLanguage: string | null | undefined): InvitationEmailLocale {
  const known = (code: string | undefined): InvitationEmailLocale | undefined => {
    const base = code?.trim().toLowerCase().split(/[-_]/)[0]
    return base === 'en' || base === 'de' || base === 'es' ? base : undefined
  }
  const fromCookie = /(?:^|;\s*)knit_locale=([^;]+)/.exec(cookie ?? '')?.[1]
  const chosen = known(decodedOrRaw(fromCookie))
  if (chosen) return chosen
  for (const part of (acceptLanguage ?? '').split(',')) {
    const found = known(part.split(';')[0])
    if (found) return found
  }
  return 'en'
}

/**
 * The organization invitation email Knit's auth sends: a link to `url` (`/accounts/invitations/<id>`),
 * where the invited person accepts or declines. Written in English, German or Spanish (`locale`).
 * @example
 * await invitationEmail.send('grace@example.com', { name: 'grace@example.com', inviter: 'Ada', organization: 'Acme', role: 'member', url, siteName: 'Knit', locale: 'de' })
 */
export const invitationEmail = defineMailTemplate<InvitationEmailProps>({
  subject: p => invitationWords(p).subject(p),
  text: (props) => {
    const p = withRoleWord(props)
    const w = invitationWords(p)
    return [w.greeting(p), '', w.intro(p), '', p.url, '', w.outro(p), '', `— ${p.siteName}`].join('\n')
  },
  html: (props) => {
    const p = withRoleWord(props)
    const w = invitationWords(p)
    const safe: InvitationEmailProps = { ...p, inviter: escapeMailHtml(p.inviter), organization: escapeMailHtml(p.organization), role: escapeMailHtml(p.role), siteName: escapeMailHtml(p.siteName) }
    return actionHtml(w.intro(safe), w.button(safe), p, w.outro(safe), { greeting: w.greeting(safe), pasteLink: w.pasteLink(safe) })
  },
})

/** The message `pnpm manage sendtestemail` sends to check the mail setup. */
export const testEmail = defineMailTemplate<{ siteName: string, mailer: string }>({
  subject: p => `Test email from ${p.siteName}`,
  text: p => [
    'If you are reading this, email works.',
    '',
    `Sent by \`pnpm manage sendtestemail\` through the "${p.mailer}" mailer at ${new Date().toISOString()}.`,
  ].join('\n'),
})
