import * as p from '@clack/prompts'
import { closeDatabase, createDatabase } from '@knit-framework/core/db'
import * as coreSchema from '@knit-framework/core/schema'
import { defineCommand } from 'citty'
import { eq } from 'drizzle-orm'
import { assertAuthTables, createCliAuth, MIN_PASSWORD, NO_INPUT_ARGS, promptNewPassword, requireTerminal, wantsInput } from '../auth'
import { loadProject } from '../project'
import { knitError } from '@knit-framework/core/errors'

const CANCELLED = 'Password change cancelled.'

export default defineCommand({
  meta: {
    name: 'changepassword',
    description: 'Change a user\'s password and sign them out everywhere.',
  },
  args: {
    email: { type: 'positional', description: 'Email address of the user', required: true },
    ...NO_INPUT_ARGS,
    input: { ...NO_INPUT_ARGS.input, negativeDescription: 'Do not prompt: the new password is read from KNIT_NEW_PASSWORD' },
  },
  async run({ args }) {
    const interactive = wantsInput(args)
    if (interactive) requireTerminal('changepassword', 'Pass --no-input and set KNIT_NEW_PASSWORD.')
    const project = await loadProject()
    const email = args.email.trim()

    const db = createDatabase({ dataDir: project.dataDir, url: project.databaseUrl, schema: coreSchema })
    try {
      await assertAuthTables(db)
      const user = await db.query.user.findFirst({ where: eq(coreSchema.user.email, email) })
      if (!user) throw knitError('KNIT_E1905', `No user with email "${email}".`)

      let password: string
      if (interactive) {
        p.intro(`Change password for ${user.email}`)
        password = await promptNewPassword(CANCELLED)
      }
      else {
        password = process.env.KNIT_NEW_PASSWORD ?? ''
        if (!password) throw knitError('KNIT_E2003', 'KNIT_NEW_PASSWORD must be set with --no-input.')
      }
      if (password.length < MIN_PASSWORD) throw knitError('KNIT_E1906', `Password must be at least ${MIN_PASSWORD} characters.`)

      // BetterAuth's own hasher and adapter, so the result is exactly what sign-in expects.
      const ctx = await createCliAuth(db).$context
      const hash = await ctx.password.hash(password)
      const accounts = await ctx.internalAdapter.findAccounts(user.id)
      if (accounts.some(a => a.providerId === 'credential')) {
        await ctx.internalAdapter.updatePassword(user.id, hash)
      }
      else {
        // The user signed up another way (e.g. OAuth): add an email/password login.
        await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: 'credential', accountId: user.id, password: hash })
      }

      // A new password ends every existing session.
      const sessions = await ctx.internalAdapter.listSessions(user.id)
      if (sessions.length) await ctx.internalAdapter.deleteSessions(sessions.map(s => s.token))

      const message = `Password changed for ${user.email}; all of their sessions were signed out.`
      if (interactive) p.outro(message)
      else console.log(message)
    }
    finally {
      await closeDatabase(db)
    }
  },
})
