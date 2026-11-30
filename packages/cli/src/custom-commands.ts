/**
 * Discovers per-layer management commands (Django: `<app>/management/commands/*.py`):
 * every `<layer>/commands/<name>.ts` that default-exports `defineManageCommand(…)`.
 */
import { existsSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { isManageCommand } from '@framework/core/commands'
import { defineCommand, type ArgsDef, type CommandDef } from 'citty'
import { consola } from 'consola'
import { basename, join, relative } from 'pathe'
import { closeProjectDatabase, openProjectDatabase } from './database'
import type { LoadedProject } from './project'

export const COMMANDS_DIR = 'commands'

export interface DiscoveredCommand {
  name: string
  layer: string
  path: string
}

const COMMAND_NAME_RE = /^[a-z][\w-]*$/i

/** Lists command files in INSTALLED_APPS order; the first layer to define a name wins. */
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

/** Loads a command file and adapts it to citty, opening the database around `run`. */
export async function loadCustomCommand(project: LoadedProject, command: DiscoveredCommand): Promise<CommandDef<ArgsDef>> {
  const module = await import(pathToFileURL(command.path).href) as { default?: unknown }
  const definition = module.default
  if (!isManageCommand(definition)) {
    throw new Error(`${relative(project.root, command.path)} must default-export defineManageCommand({ … }) from @framework/core/commands.`)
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
