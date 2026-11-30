/** Opens the project's database for CLI commands (PGlite with the dev-server lock, or Postgres). */
import { pathToFileURL } from 'node:url'
import { closeDatabase, createDatabase, describeDatabaseUrl, type FrameworkDatabase } from '@framework/core/db'
import { setModelDatabase } from '@framework/core/models'
import { relative } from 'pathe'
import type { LoadedProject, Project } from './project'

export type ProjectDatabase = FrameworkDatabase<Record<string, unknown>>

/** Imports every layer's schema module (tsx handles the TypeScript) and merges them. */
export async function loadMergedSchema(project: LoadedProject): Promise<Record<string, unknown>> {
  const modules = await Promise.all(
    project.schemas.map(s => import(pathToFileURL(s.schemaPath).href) as Promise<Record<string, unknown>>),
  )
  return Object.assign({}, ...modules) as Record<string, unknown>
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
