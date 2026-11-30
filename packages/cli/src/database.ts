/** Opens the project's PGlite database for CLI commands (respecting the dev-server lock). */
import { pathToFileURL } from 'node:url'
import { createDatabase, type FrameworkDatabase } from '@framework/core/db'
import type { LoadedProject } from './project'

/** Imports every layer's schema module (tsx handles the TypeScript) and merges them. */
export async function loadMergedSchema(project: LoadedProject): Promise<Record<string, unknown>> {
  const modules = await Promise.all(
    project.schemas.map(s => import(pathToFileURL(s.schemaPath).href) as Promise<Record<string, unknown>>),
  )
  return Object.assign({}, ...modules) as Record<string, unknown>
}

export async function openProjectDatabase(
  project: LoadedProject,
): Promise<{ db: FrameworkDatabase<Record<string, unknown>>, schema: Record<string, unknown> }> {
  const schema = await loadMergedSchema(project)
  return { db: createDatabase({ dataDir: project.dataDir, schema }), schema }
}
