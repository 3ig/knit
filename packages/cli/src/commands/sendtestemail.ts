import { configureMail, mailSettingsFrom } from '@knit-framework/core/mail'
import { testEmail } from '@knit-framework/core/mail/templates'
import { defineCommand } from 'citty'
import { consola } from 'consola'
import { resolveProject } from '../project'
import { knitError } from '@knit-framework/core/errors'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default defineCommand({
  meta: {
    name: 'sendtestemail',
    description: 'Send a test email to check the mail configuration (NUXT_MAIL_*).',
  },
  args: {
    to: { type: 'positional', description: 'Recipient address(es), comma-separated', required: true },
    mailer: { type: 'string', description: 'Override NUXT_MAIL_MAILER: console | smtp | memory' },
  },
  async run({ args }) {
    resolveProject() // loads <app>/.env
    const to = String(args.to).split(',').map(a => a.trim()).filter(Boolean)
    const invalid = to.filter(a => !EMAIL_RE.test(a))
    if (!to.length || invalid.length) throw knitError('KNIT_E2001', `Invalid recipient: ${invalid.join(', ') || '(none)'}`)

    const settings = mailSettingsFrom({
      mailer: args.mailer ?? process.env.NUXT_MAIL_MAILER,
      url: process.env.NUXT_MAIL_URL,
      from: process.env.NUXT_MAIL_FROM,
    })
    configureMail(settings)
    const backend = settings.mailers.default.backend
    const mail = await testEmail.send(to, { siteName: process.env.NUXT_BETTER_AUTH_APP_NAME || 'Knit', mailer: backend })
    consola.success(`Test email sent to ${mail.to.join(', ')} via the ${backend} mailer (${mail.messageId}).`)
  },
})
