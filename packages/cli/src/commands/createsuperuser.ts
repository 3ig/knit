import * as p from '@clack/prompts'
import { closeDatabase, createDatabase } from '@knit-framework/core/db'
import * as coreSchema from '@knit-framework/core/schema'
import { defineCommand } from 'citty'
import { eq } from 'drizzle-orm'
import { assertAuthTables, createCliAuth, EMAIL_RE, MIN_PASSWORD, NO_INPUT_ARGS, promptNewPassword, requireTerminal, unwrapPrompt, wantsInput } from '../auth'
import { loadProject } from '../project'
import { knitError } from '@knit-framework/core/errors'

const CANCELLED = 'Superuser creation cancelled.'

function unwrap(value: string | symbol): string {
  return unwrapPrompt(value, CANCELLED)
}

interface SuperuserInput {
  email: string
  name: string
  password: string
}

async function collectInput(
  args: { email?: string, name?: string },
  interactive: boolean,
): Promise<SuperuserInput> {
  const envPassword = process.env.KNIT_SUPERUSER_PASSWORD
  let email = args.email?.trim()
  let name = args.name?.trim()
  let password = envPassword

  if (!interactive) {
    if (!email || !EMAIL_RE.test(email)) throw knitError('KNIT_E2001', '--email is required and must be valid with --no-input.')
    if (!password) throw knitError('KNIT_E2003', 'KNIT_SUPERUSER_PASSWORD must be set with --no-input.')
  }
  else {
    if (!email) {
      email = unwrap(
        await p.text({
          message: 'Email address',
          validate: v => (v && EMAIL_RE.test(v.trim()) ? undefined : 'Enter a valid email address.'),
        }),
      ).trim()
    }
    if (!name) {
      name = unwrap(await p.text({ message: 'Name', placeholder: email.split('@')[0], defaultValue: '' })).trim()
    }
    if (!password) {
      password = await promptNewPassword(CANCELLED)
    }
  }

  if (password.length < MIN_PASSWORD) throw knitError('KNIT_E1906', `Password must be at least ${MIN_PASSWORD} characters.`)
  return { email, name: name || email.split('@')[0]!, password }
}

export default defineCommand({
  meta: {
    name: 'createsuperuser',
    description: 'Create a user with the `admin` role (via BetterAuth\'s admin API).',
  },
  args: {
    email: { type: 'string', description: 'Email address' },
    name: { type: 'string', description: 'Display name' },
    ...NO_INPUT_ARGS,
    input: { ...NO_INPUT_ARGS.input, negativeDescription: 'Do not prompt: needs --email, and the password in KNIT_SUPERUSER_PASSWORD' },
    json: { type: 'boolean', description: 'Print the created user as JSON (needs --no-input)', default: false },
  },
  async run({ args }) {
    const interactive = wantsInput(args)
    if (interactive) {
      if (args.json) throw knitError('KNIT_E2002', '--json prints only JSON, so it cannot prompt. Add --no-input, --email and KNIT_SUPERUSER_PASSWORD.')
      requireTerminal('createsuperuser', 'Pass --no-input with --email <address>, and set KNIT_SUPERUSER_PASSWORD.')
    }
    const project = await loadProject()

    if (interactive) p.intro('Create superuser')

    const { email, name, password } = await collectInput(args, interactive)

    const db = createDatabase({ dataDir: project.dataDir, url: project.databaseUrl, schema: coreSchema })
    try {
      await assertAuthTables(db)

      const existing = await db.query.user.findFirst({ where: eq(coreSchema.user.email, email) })
      if (existing) throw knitError('KNIT_E1904', `A user with email "${email}" already exists.`)

      const auth = createCliAuth(db)
      const { user } = await auth.api.createUser({ body: { email, password, name, role: 'admin', data: { emailVerified: true } } })

      if (args.json) console.log(JSON.stringify({ created: true, user: { id: user.id, email: user.email, name: user.name, role: 'admin' } }, null, 2))
      else if (interactive) p.outro(`Superuser created: ${user.email} (${user.id})`)
      else console.log(`Superuser created: ${user.email} (${user.id})`)
    }
    finally {
      await closeDatabase(db)
    }
  },
})
