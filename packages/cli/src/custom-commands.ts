/**
 * Discovers per-layer management commands:
 * every `<layer>/commands/<name>.ts` that default-exports `defineManageCommand(…)`.
 */
import { existsSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { isManageCommand } from '@knit-framework/core/commands'
import { defineCommand, type ArgsDef, type CommandDef } from 'citty'
import { consola } from 'consola'
import { basename, join, relative } from 'pathe'
import { closeProjectDatabase, openProjectDatabase } from './database'
import type { LoadedProject } from './project'
import { knitError } from '@knit-framework/core/errors'

export const COMMANDS_DIR = 'commands'

export interface DiscoveredCommand {
  name: string
  layer: string
  path: string
}

const COMMAND_NAME_RE = /^[a-z][\w-]*$/i

/** Lists command files in install order; the first layer to define a name wins. */
export function discoverCommands(project: LoadedProject, reserved: ReadonlySet<string>): DiscoveredCommand[] {
  const found = new Map<string, DiscoveredCommand>()
  for (const layer of project.layers) {
    const dir = join(layer.rootDir, COMMANDS_DIR)
    if (!existsSync(dir)) continue
    for (const file of readdirSync(dir).sort()) {
      if (!file.endsWith('.ts') || file.endsWith('.d.ts') || file.startsWith('_')) continue
      const name = basename(file, '.ts')
      const path = join(dir, file)
      if (!COMMAND_NAME_RE.test(name)) continue
      if (reserved.has(name)) {
        consola.warn(`Skipping ${relative(project.root, path)}: "${name}" is a built-in command.`)
        continue
      }
      const existing = found.get(name)
      if (existing) {
        consola.warn(`Skipping ${relative(project.root, path)}: "${name}" is already defined by ${existing.layer}.`)
        continue
      }
      found.set(name, { name, layer: layer.name, path })
    }
  }
  return [...found.values()]
}

/**
 * Like `loadCustomCommand`, but a file that fails to import (a stale import after a schema change,
 * a syntax error) doesn't take `manage --help` down: it is listed with the error, warned about
 * once, and running it prints the error and exits 1.
 */
export async function loadCustomCommandSafely(project: LoadedProject, command: DiscoveredCommand): Promise<CommandDef<ArgsDef>> {
  try {
    return await loadCustomCommand(project, command)
  }
  catch (error) {
    const file = relative(project.root, command.path)
    const reason = (error instanceof Error ? error.message : String(error)).split('\n')[0]!
    consola.warn(`Skipping command "${command.name}" (${file}): ${reason}`)
    return defineCommand({
      meta: { name: command.name, description: `(failed to load: ${reason}) [${command.layer}]` },
      run() {
        throw knitError('KNIT_E2007', `Command "${command.name}" could not be loaded from ${file}: ${reason}`)
      },
    })
  }
}

/** Loads a command file and adapts it to citty, opening the database around `run`. */
export async function loadCustomCommand(project: LoadedProject, command: DiscoveredCommand): Promise<CommandDef<ArgsDef>> {
  const module = await import(pathToFileURL(command.path).href) as { default?: unknown }
  const definition = module.default
  if (!isManageCommand(definition)) {
    throw knitError('KNIT_E2007', `${relative(project.root, command.path)} must default-export defineManageCommand({ … }) from @knit-framework/core/commands.`)
  }
  return defineCommand({
    meta: { name: definition.meta.name ?? command.name, description: `${definition.meta.description} [${command.layer}]` },
    args: definition.args ?? {},
    async run({ args, rawArgs }) {
      const { db, schema } = await openProjectDatabase(project)
      try {
        await definition.run({ args, rawArgs, db, schema, project })
      }
      finally {
        await closeProjectDatabase(db)
      }
    },
  })
}
