import * as p from '@clack/prompts'
import { createAuth } from '@framework/core/auth'
import { createDatabase } from '@framework/core/db'
import * as coreSchema from '@framework/core/schema'
import { defineCommand } from 'citty'
import { eq, sql } from 'drizzle-orm'
import { loadProject } from '../project'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MIN_PASSWORD = 8

function unwrap(value: string | symbol): string {
  if (p.isCancel(value) || typeof value === 'symbol') {
    p.cancel('Superuser creation cancelled.')
    process.exit(1)
  }
  return value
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
  const envPassword = process.env.FRAMEWORK_SUPERUSER_PASSWORD
  let email = args.email?.trim()
  let name = args.name?.trim()
  let password = envPassword

  if (!interactive) {
    if (!email || !EMAIL_RE.test(email)) throw new Error('--email is required and must be valid with --noinput.')
    if (!password) throw new Error('FRAMEWORK_SUPERUSER_PASSWORD must be set with --noinput.')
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
      password = unwrap(
        await p.password({
          message: 'Password',
          validate: v => ((v ?? '').length >= MIN_PASSWORD ? undefined : `At least ${MIN_PASSWORD} characters.`),
        }),
      )
      const again = unwrap(await p.password({ message: 'Password (again)' }))
      if (again !== password) throw new Error('Passwords didn\'t match.')
    }
  }

  if (password.length < MIN_PASSWORD) throw new Error(`Password must be at least ${MIN_PASSWORD} characters.`)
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
    noinput: {
      type: 'boolean',
      description: 'Do not prompt; password is read from FRAMEWORK_SUPERUSER_PASSWORD',
      default: false,
    },
  },
  async run({ args }) {
    const project = await loadProject()
    const interactive = !args.noinput

    if (interactive) p.intro('Create superuser')

    const { email, name, password } = await collectInput(args, interactive)

    const db = createDatabase({ dataDir: project.dataDir, schema: coreSchema })
    try {
      const { rows } = await db.execute<{ exists: string | null }>(sql`select to_regclass('public.auth_user') as exists`)
      if (!rows[0]?.exists) {
        throw new Error('The auth tables do not exist yet. Run `pnpm manage makemigrations && pnpm manage migrate`.')
      }

      const existing = await db.query.user.findFirst({ where: eq(coreSchema.user.email, email) })
      if (existing) throw new Error(`A user with email "${email}" already exists.`)

      const auth = createAuth({
        db,
        // Only used for signing tokens; this process issues none.
        secret: process.env.NUXT_BETTER_AUTH_SECRET || 'manage-cli-ephemeral-secret-not-used-for-sessions',
      })
      const { user } = await auth.api.createUser({ body: { email, password, name, role: 'admin', data: { emailVerified: true } } })

      if (interactive) p.outro(`Superuser created: ${user.email} (${user.id})`)
      else console.log(`Superuser created: ${user.email} (${user.id})`)
    }
    finally {
      await db.$client.close()
    }
  },
})
