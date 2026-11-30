#!/usr/bin/env -S npx tsx
/**
 * `manage` — the framework's equivalent of Django's manage.py.
 * Usage: pnpm manage <command> [options]
 */
import { defineCommand, runMain, type ArgsDef, type CommandDef } from 'citty'
import { consola } from 'consola'

/** Lazy-loads a command and turns thrown errors into one readable line (no stack trace). */
function command<T extends ArgsDef>(load: () => Promise<{ default: CommandDef<T> }>): () => Promise<CommandDef<T>> {
  return async () => {
    const cmd = (await load()).default
    const run = cmd.run
    if (!run) return cmd
    return {
      ...cmd,
      async run(context) {
        try {
          await run(context)
        }
        catch (error) {
          consola.error(error instanceof Error ? error.message : String(error))
          if (process.env.DEBUG && error instanceof Error) console.error(error.stack)
          process.exit(1)
        }
      },
    }
  }
}

const main = defineCommand({
  meta: {
    name: 'manage',
    description: 'Knit management commands (Django manage.py equivalent).',
  },
  subCommands: {
    startapp: command(() => import('./commands/startapp')),
    makemigrations: command(() => import('./commands/makemigrations')),
    migrate: command(() => import('./commands/migrate')),
    showmigrations: command(() => import('./commands/showmigrations')),
    createsuperuser: command(() => import('./commands/createsuperuser')),
    shell: command(() => import('./commands/shell')),
    check: command(() => import('./commands/check')),
    worker: command(() => import('./commands/worker')),
    runtask: command(() => import('./commands/runtask')),
    clearcache: command(() => import('./commands/clearcache')),
  },
})

void runMain(main)
