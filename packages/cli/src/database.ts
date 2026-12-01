/** Opens the project's database for CLI commands (PGlite with the dev-server lock, or Postgres). */
import { pathToFileURL } from 'node:url'
import { closeDatabase, createDatabase, describeDatabaseUrl, type FrameworkDatabase } from '@knit-framework/core/db'
import { setModelDatabase } from '@knit-framework/core/models'
import { checkLayerSchemas, layerSchemaProblems } from '@knit-framework/core/kernel/schema-check'
import { relative } from 'pathe'
import type { LoadedProject, Project } from './project'

export type ProjectDatabase = FrameworkDatabase<Record<string, unknown>>

/**
 * Imports every layer's schema module (tsx handles the TypeScript) and merges them, with the same
 * checks as the server (no clashing names or tables, app prefixes on every table).
 */
function importSchemas(project: LoadedProject): Promise<Record<string, unknown>[]> {
  return Promise.all(project.schemas.map(s => import(pathToFileURL(s.schemaPath).href) as Promise<Record<string, unknown>>))
}

/** The schema problems `checkLayerSchemas` would throw for, one line each (for `check`). */
export async function schemaProblems(project: LoadedProject): Promise<string[]> {
  const modules = await importSchemas(project)
  return layerSchemaProblems(project.schemas.map((s, i) => ({ layer: s.layer, apps: s.apps, module: modules[i]! })))
}

export async function loadMergedSchema(project: LoadedProject): Promise<Record<string, unknown>> {
  const modules = await importSchemas(project)
  return checkLayerSchemas(
    project.schemas.map((s, i) => ({ layer: s.layer, apps: s.apps, module: modules[i]! })),
    Object.assign({}, ...modules) as Record<string, unknown>,
  )
}

/**
 * Opens the database with the merged schema and binds it as the default for `useModel(table)`.
 * Close it with `closeProjectDatabase`.
 */
export async function openProjectDatabase(
  project: LoadedProject,
): Promise<{ db: ProjectDatabase, schema: Record<string, unknown> }> {
  const schema = await loadMergedSchema(project)
  const db = createDatabase({ dataDir: project.dataDir, url: project.databaseUrl, schema })
  setModelDatabase(db)
  return { db, schema }
}

export async function closeProjectDatabase(db: ProjectDatabase): Promise<void> {
  setModelDatabase(undefined)
  await closeDatabase(db)
}

/** `PGlite apps/web/.data/pglite` or `postgres localhost:5432/app`, for log lines. */
export function describeProjectDatabase(project: Project): string {
  return project.databaseUrl
    ? describeDatabaseUrl(project.databaseUrl)
    : `PGlite ${relative(project.root, project.dataDir)}`
}
