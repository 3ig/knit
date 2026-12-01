/**
 * Rendering modes: which routes opt out of server-side rendering.
 * Pure helpers, shared by the Nuxt module and the tests.
 */
import { existsSync, readdirSync } from 'node:fs'
import { basename, join, relative, resolve } from 'pathe'
import type { LayerLike } from './discover'

/** `knit` options a layer can set in its own `nuxt.config.ts`. */
export interface KnitLayerOptions {
  /**
   * Render every page of this layer as a client-side SPA (`ssr: false`), e.g. a dashboard
   * that needs browser-only APIs. The rest of the app keeps server-side rendering.
   */
  spa?: boolean
  /**
   * App label(s) (Django: `AppConfig.label`). Tables of this layer are named `<label>_<model>` and
   * permissions `<label>.<action>_<model>`. Default: the layer name in snake_case. Core uses
   * `['auth', 'admin', 'knit']`.
   */
  app?: string | string[]
}

type LayerWithKnit = LayerLike & { config: LayerLike['config'] & { srcDir?: string, dir?: { pages?: string }, knit?: KnitLayerOptions } }

/**
 * Turns a page file (relative to `pages/`) into a route-rules pattern:
 * `blog/[slug].vue` → `/blog/*`, `docs/[...path].vue` → `/docs/**`, `index.vue` → `/`,
 * `(marketing)/about.vue` → `/about` (route groups don't add segments).
 */
export function pageFileToRoutePattern(file: string): string {
  const segments = file.replace(/\.(vue|tsx|jsx|ts|js)$/, '').split('/')
  const out: string[] = []
  for (const segment of segments) {
    if (/^\(.*\)$/.test(segment)) continue // route group
    if (segment === 'index') continue
    if (/^\[\.\.\..+\]$/.test(segment)) {
      out.push('**')
      break
    }
    // `[slug]`, `[[optional]]` and mixed segments like `user-[id]` all match one segment.
    out.push(segment.includes('[') ? '*' : segment)
  }
  return `/${out.join('/')}`
}

function listPageFiles(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return listPageFiles(full, base)
    return /\.(vue|tsx|jsx)$/.test(entry.name) ? [relative(base, full)] : []
  })
}

export interface SpaLayerRoutes {
  layer: string
  patterns: string[]
}

/** Route patterns of every layer that sets `knit: { spa: true }`. */
export function discoverSpaRoutes(layers: readonly LayerLike[]): SpaLayerRoutes[] {
  const found: SpaLayerRoutes[] = []
  for (const layer of layers as readonly LayerWithKnit[]) {
    if (!layer.config.knit?.spa) continue
    const rootDir = resolve(layer.config.rootDir ?? layer.cwd)
    const srcDir = layer.config.srcDir ? resolve(rootDir, layer.config.srcDir) : join(rootDir, 'app')
    const pagesDir = join(srcDir, layer.config.dir?.pages ?? 'pages')
    const patterns = [...new Set(listPageFiles(pagesDir).map(pageFileToRoutePattern))]
    // A page at `foo.vue` with children in `foo/` also owns `/foo/**`.
    const withChildren = patterns.flatMap(p => (p === '/' ? [p] : [p, `${p}/**`]))
    found.push({ layer: layer.config.name ?? basename(rootDir), patterns: [...new Set(withChildren)].sort() })
  }
  return found
}
