/**
 * `@knit-framework/core/commands`: custom management commands and seed scripts for layers
 * (Django: `<app>/management/commands/<name>.py`).
 *
 *   // layers/blog/commands/publishpost.ts  ->  pnpm manage publishpost <slug>
 *   export default defineManageCommand({
 *     meta: { description: 'Publish a post' },
 *     args: { slug: { type: 'positional', required: true } },
 *     async run({ args, db }) { … },
 *   })
 */
import type { ArgsDef, ParsedArgs } from 'citty'
import type { FrameworkDatabase } from './db'

export type { ArgsDef, ParsedArgs }

/** A layer of the project (Django: an installed app). */
export interface ManageLayer {
  name: string
  rootDir: string
}

/** What `manage` knows about the project. */
export interface ManageProject {
  /** Workspace root (the directory holding the `framework` settings). */
  root: string
  appDir: string
  layersDir: string
  migrationsDir: string
  /** PGlite data directory (unused when `databaseUrl` is set). */
  dataDir: string
  /** `DATABASE_URL`, when the project runs on Postgres. */
  databaseUrl?: string
  /** Every layer, in INSTALLED_APPS order (core first, the app last). */
  layers: ManageLayer[]
}

export type ManageDatabase = FrameworkDatabase<Record<string, unknown>>

export interface ManageCommandContext<T extends ArgsDef> {
  args: ParsedArgs<T>
  rawArgs: string[]
  /** The project database, opened with the merged schema. `useModel(table)` is bound to it. */
  db: ManageDatabase
  /** Every layer's tables, relations and enums, merged. */
  schema: Record<string, unknown>
  project: ManageProject
}

export interface ManageCommandDefinition<T extends ArgsDef = ArgsDef> {
  meta: {
    /** Defaults to the file name (`commands/publishpost.ts` -> `publishpost`). */
    name?: string
    description: string
  }
  args?: T
  run: (context: ManageCommandContext<T>) => void | Promise<void>
}

const MANAGE_COMMAND = Symbol.for('knit.manageCommand')

export type DefinedManageCommand<T extends ArgsDef = ArgsDef> = ManageCommandDefinition<T> & {
  readonly [MANAGE_COMMAND]: true
}

/** Declares a custom `pnpm manage <name>` command. Default-export it from `<layer>/commands/<name>.ts`. */
export function defineManageCommand<const T extends ArgsDef = ArgsDef>(
  definition: ManageCommandDefinition<T>,
): DefinedManageCommand<T> {
  return Object.assign(definition, { [MANAGE_COMMAND]: true as const })
}

export function isManageCommand(value: unknown): value is DefinedManageCommand {
  return typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[MANAGE_COMMAND] === true
}

export interface SeedContext {
  db: ManageDatabase
  schema: Record<string, unknown>
  project: ManageProject
  /** The layer whose seed is running. */
  layer: ManageLayer
}

export type SeedFunction = (context: SeedContext) => Promise<void>

/**
 * Types a layer's `server/database/seed.ts` default export (run by `pnpm manage seed`).
 * Seeds should be idempotent: they may run more than once.
 */
export function defineSeed(seed: SeedFunction): SeedFunction {
  return seed
}
