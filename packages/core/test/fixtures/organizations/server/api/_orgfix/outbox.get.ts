import { defineEndpoint } from '../../../../../../server/lib/endpoints'
import { getOutbox } from '../../../../../../server/lib/mail'

/** The memory mailer's outbox (test-only layer). */
export default defineEndpoint({
  permission: 'public',
  handler: () => getOutbox().map(mail => ({ to: mail.to.map(String), subject: mail.subject, text: mail.text, html: mail.html ?? '' })),
})
