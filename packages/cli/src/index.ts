#!/usr/bin/env -S npx tsx
/**
 * `manage` — the framework's equivalent of Django's manage.py.
 * Usage: pnpm manage <command> [options]
 */
import { defineCommand, runMain, type ArgsDef, type CommandDef, type Resolvable, type SubCommandsDef } from 'citty'
import { consola } from 'consola'
import { usePrettyTransport } from '@knit-framework/core/logger'
import { prettyTransport } from '@knit-framework/core/logger/pretty'
import { errorHint } from '@knit-framework/core/logger/hints'
import { BUILTIN_COMMANDS } from './builtins'

// Framework code run by commands (tasks, mail…) logs through Knit's logger: pretty in dev.
usePrettyTransport(prettyTransport)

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
          const hint = errorHint(error)
          if (hint) consola.info(hint)
          if (process.env.DEBUG && error instanceof Error) console.error(error.stack)
          process.exit(1)
        }
      },
    }
  }
}

const builtins: SubCommandsDef = Object.fromEntries(
  Object.entries(BUILTIN_COMMANDS).map(([name, load]) => [name, command(load)]),
)

/**
 * Adds each layer's `commands/*.ts`. Loading the project evaluates the Nuxt config, so it is
 * skipped when a built-in command is being run; `--help` and unknown names trigger it.
 */
async function withCustomCommands(): Promise<SubCommandsDef> {
  const first = process.argv.slice(2).find(arg => !arg.startsWith('-'))
  if (first && first in builtins) return builtins
  try {
    const [{ loadProject }, { discoverCommands, loadCustomCommandSafely }] = await Promise.all([
      import('./project'),
      import('./custom-commands'),
    ])
    const project = await loadProject()
    const custom: Record<string, Resolvable<CommandDef<ArgsDef>>> = {}
    for (const found of discoverCommands(project, new Set(Object.keys(builtins)))) {
      // citty resolves subcommands more than once (usage + run): load each file once.
      let loaded: Promise<CommandDef<ArgsDef>> | undefined
      custom[found.name] = command(async () => ({ default: await (loaded ??= loadCustomCommandSafely(project, found)) }))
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
