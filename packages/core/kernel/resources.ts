/**
 * Discovery of public resources: every layer's `server/resources/*.ts`. Pure, so it is unit-tested like the other discovery helpers.
 */
import { existsSync, readdirSync } from 'node:fs'
import { basename, join, resolve } from 'pathe'
import type { LayerLike } from './discover'
import { renderModulesBarrel, type DiscoveredModule } from './platform'
import { knitError } from '../shared/errors'

/** Folder scanned in every layer's server directory. */
export const RESOURCES_DIR = 'resources'

/** Finds `<layer>/server/resources/*.ts` (non-recursive, no `.d.ts`), core first, the app last. */
export function discoverLayerResources(layers: readonly LayerLike[]): DiscoveredModule[] {
  const ordered = layers.length > 1 ? [...layers.slice(1), layers[0]!] : [...layers]
  const seen = new Set<string>()
  const found: DiscoveredModule[] = []
  for (const layer of ordered) {
    const rootDir = resolve(layer.config.rootDir ?? layer.cwd)
    const serverDir = layer.config.serverDir ? resolve(rootDir, layer.config.serverDir) : join(rootDir, 'server')
    const folder = join(serverDir, RESOURCES_DIR)
    if (!existsSync(folder)) continue
    const name = layer.config.name ?? basename(rootDir)
    for (const file of readdirSync(folder).sort()) {
      if (!file.endsWith('.ts') || file.endsWith('.d.ts')) continue
      const path = join(folder, file)
      if (seen.has(path)) continue
      seen.add(path)
      found.push({ layer: name, path, id: `${name}/${file.replace(/\.ts$/, '')}` })
    }
  }
  return found
}

/** `export const resourceModules = { "<layer>/<file>": * as module }` (plain JavaScript). */
export function renderResourcesBarrel(modules: readonly DiscoveredModule[]): string {
  return renderModulesBarrel(modules, 'resourceModules')
}

/** Normalises a configured prefix: leading slash, no trailing slash; must stay under `/api/`. */
export function normalizeResourcePrefix(prefix: string): string {
  const cleaned = `/${prefix.trim().replace(/^\/+|\/+$/g, '')}`
  if (!cleaned.startsWith('/api/') || cleaned === '/api/') {
    throw knitError('KNIT_E1501', `[knit:resources] prefix "${prefix}" must be below /api/ (so the CSRF guard and API error handling apply).`)
  }
  if (cleaned.startsWith('/api/_admin') || cleaned.startsWith('/api/_knit') || cleaned.startsWith('/api/auth')) {
    throw knitError('KNIT_E1501', `[knit:resources] prefix "${prefix}" collides with a built-in API.`)
  }
  return cleaned
}
