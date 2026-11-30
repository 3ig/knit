#!/usr/bin/env -S npx tsx
/**
 * `manage` — the framework's equivalent of Django's manage.py.
 * Usage: pnpm manage <command> [options]
 */
import { defineCommand, runMain, type ArgsDef, type CommandDef, type Resolvable, type SubCommandsDef } from 'citty'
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

const builtins: SubCommandsDef = {
  startapp: command(() => import('./commands/startapp')),
  makemigrations: command(() => import('./commands/makemigrations')),
  migrate: command(() => import('./commands/migrate')),
  showmigrations: command(() => import('./commands/showmigrations')),
  sqlmigrate: command(() => import('./commands/sqlmigrate')),
  createsuperuser: command(() => import('./commands/createsuperuser')),
  changepassword: command(() => import('./commands/changepassword')),
  sendtestemail: command(() => import('./commands/sendtestemail')),
  shell: command(() => import('./commands/shell')),
  dbshell: command(() => import('./commands/dbshell')),
  dumpdata: command(() => import('./commands/dumpdata')),
  loaddata: command(() => import('./commands/loaddata')),
  flush: command(() => import('./commands/flush')),
  seed: command(() => import('./commands/seed')),
  inspectdb: command(() => import('./commands/inspectdb')),
  check: command(() => import('./commands/check')),
  test: command(() => import('./commands/test')),
  worker: command(() => import('./commands/worker')),
  runtask: command(() => import('./commands/runtask')),
  clearcache: command(() => import('./commands/clearcache')),
}

/**
 * Adds each layer's `commands/*.ts`. Loading the project evaluates the Nuxt config, so it is
 * skipped when a built-in command is being run; `--help` and unknown names trigger it.
 */
async function withCustomCommands(): Promise<SubCommandsDef> {
  const first = process.argv.slice(2).find(arg => !arg.startsWith('-'))
  if (first && first in builtins) return builtins
  try {
    const [{ loadProject }, { discoverCommands, loadCustomCommand }] = await Promise.all([
      import('./project'),
      import('./custom-commands'),
    ])
    const project = await loadProject()
    const custom: Record<string, Resolvable<CommandDef<ArgsDef>>> = {}
    for (const found of discoverCommands(project, new Set(Object.keys(builtins)))) {
      custom[found.name] = command(async () => ({ default: await loadCustomCommand(project, found) }))
    }
    return { ...builtins, ...custom }
  }
  catch (error) {
    // Outside a project (or with a broken config), the built-ins still work.
    if (process.env.DEBUG) console.error(error)
    return builtins
  }
}

const main = defineCommand({
  meta: {
    name: 'manage',
    description: 'Knit management commands (Django manage.py equivalent).',
  },
  subCommands: await withCustomCommands(),
})

void runMain(main)
