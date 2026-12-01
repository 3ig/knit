/**
 * Built-in emails for the account flows (password reset, email verification).
 */
import { defineMailTemplate, escapeMailHtml } from './index'

interface ActionEmailProps {
  name: string
  url: string
  siteName: string
}

function actionHtml(intro: string, button: string, props: ActionEmailProps, outro: string): string {
  const url = escapeMailHtml(props.url)
  return `<!doctype html>
<html><body style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.5;color:#18181b;max-width:560px;margin:0 auto;padding:24px">
<p>Hi ${escapeMailHtml(props.name)},</p>
<p>${intro}</p>
<p style="margin:28px 0"><a href="${url}" style="background:#4f46e5;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">${button}</a></p>
<p style="font-size:13px;color:#52525b">Or paste this link into your browser:<br><a href="${url}">${url}</a></p>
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

/** The message `pnpm manage sendtestemail` sends to check the mail setup. */
export const testEmail = defineMailTemplate<{ siteName: string, mailer: string }>({
  subject: p => `Test email from ${p.siteName}`,
  text: p => [
    'If you are reading this, email works.',
    '',
    `Sent by \`pnpm manage sendtestemail\` through the "${p.mailer}" mailer at ${new Date().toISOString()}.`,
  ].join('\n'),
})
