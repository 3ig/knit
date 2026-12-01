#!/usr/bin/env -S npx tsx
/**
 * `knit` — the project's command line (run in projects as `pnpm manage <command>`).
 * Usage: pnpm manage <command> [options]
 */
import { readFileSync } from 'node:fs'
import { defineCommand, runMain, type ArgsDef, type CommandDef, type Resolvable, type SubCommandsDef } from 'citty'
import { consola } from 'consola'
import { usePrettyTransport } from '@knit-framework/core/logger'
import { prettyTransport } from '@knit-framework/core/logger/pretty'
import { errorHelp } from '@knit-framework/core/logger/hints'
import { errorReference } from '@knit-framework/core/errors'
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
          const { hint, code } = errorHelp(error)
          if (hint) consola.info(hint)
          if (code) consola.info(`See ${errorReference(code)}`)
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

/** The CLI's own version (`knit --version`), read from its package.json. */
function cliVersion(): string {
  const pkg: unknown = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  if (typeof pkg === 'object' && pkg !== null && 'version' in pkg && typeof pkg.version === 'string') return pkg.version
  // internal: the CLI's own package.json always has a version; a broken install, not a user mistake
  throw new Error('Could not read the version from @knit-framework/cli\'s package.json.')
}

const main = defineCommand({
  meta: {
    name: 'knit',
    version: cliVersion(),
    description: 'Knit\'s command line: migrations, apps, checks, data, tasks and tools for coding agents.',
  },
  subCommands: await withCustomCommands(),
})

void runMain(main)
