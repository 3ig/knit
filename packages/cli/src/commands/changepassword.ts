import * as p from '@clack/prompts'
import { createAuth } from '@framework/core/auth'
import { createDatabase } from '@framework/core/db'
import * as coreSchema from '@framework/core/schema'
import { defineCommand } from 'citty'
import { eq } from 'drizzle-orm'
import { loadProject } from '../project'

const MIN_PASSWORD = 8

function unwrap(value: string | symbol): string {
  if (p.isCancel(value) || typeof value === 'symbol') {
    p.cancel('Password change cancelled.')
    process.exit(1)
  }
  return value
}

export default defineCommand({
  meta: {
    name: 'changepassword',
    description: 'Set a user\'s password (Django: changepassword). Signs the user out everywhere.',
  },
  args: {
    email: { type: 'positional', description: 'Email address of the user', required: true },
    noinput: {
      type: 'boolean',
      description: 'Do not prompt; the password is read from FRAMEWORK_PASSWORD',
      default: false,
    },
  },
  async run({ args }) {
    const project = await loadProject()
    const email = String(args.email).trim().toLowerCase()

    let password = process.env.FRAMEWORK_PASSWORD ?? ''
    if (args.noinput) {
      if (!password) throw new Error('FRAMEWORK_PASSWORD must be set with --noinput.')
    }
    else {
      p.intro(`Change password for ${email}`)
      password = unwrap(await p.password({
        message: 'New password',
        validate: v => ((v ?? '').length >= MIN_PASSWORD ? undefined : `At least ${MIN_PASSWORD} characters.`),
      }))
      const again = unwrap(await p.password({ message: 'New password (again)' }))
      if (again !== password) throw new Error('Passwords didn\'t match.')
    }
    if (password.length < MIN_PASSWORD) throw new Error(`Password must be at least ${MIN_PASSWORD} characters.`)

    const db = createDatabase({ dataDir: project.dataDir, schema: coreSchema })
    try {
      const found = await db.query.user.findFirst({ where: eq(coreSchema.user.email, email) })
      if (!found) throw new Error(`No user with email "${email}".`)
      const auth = createAuth({
        db,
        secret: process.env.NUXT_BETTER_AUTH_SECRET || 'manage-cli-ephemeral-secret-not-used-for-sessions',
      })
      const ctx = await auth.$context
      const credential = await db.query.account.findFirst({
        where: (a, { and }) => and(eq(a.userId, found.id), eq(a.providerId, 'credential')),
      })
      const hash = await ctx.password.hash(password)
      if (credential) await ctx.internalAdapter.updatePassword(found.id, hash)
      else await ctx.internalAdapter.linkAccount({ userId: found.id, providerId: 'credential', accountId: found.id, password: hash })
      await ctx.internalAdapter.deleteUserSessions(found.id)
      const message = `Password changed for ${found.email}.`
      if (args.noinput) console.log(message)
      else p.outro(message)
    }
    finally {
      await db.$client.close()
    }
  },
})
