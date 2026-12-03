/**
 * Core task: sends an email queued with `queueMail()`, with retries. The task itself lives in the
 * mail library; this file puts it where task discovery looks (the server, `manage worker`).
 */
export { sendMailTask } from '../lib/mail'
