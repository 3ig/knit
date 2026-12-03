/** The endpoints found in the layers' route files (filled from the `#knit/endpoints` barrel, or by `manage`). */
import { endpointOf } from './define'
import type { EndpointRoute } from './types'

/** @internal A route file as the barrel lists it: its route and the imported module. */
export interface EndpointModule {
  /** HTTP method from the file name, or `ANY`. */
  method: string
  /** Route path with `:param` placeholders. */
  path: string
  /** The file, relative to the project (for messages). */
  file?: string
  /** The imported module; its default export is checked for `defineEndpoint()`. */
  module: Record<string, unknown>
}

const endpoints = new Map<string, EndpointRoute>()

/** @internal Registers every module whose default export is a `defineEndpoint()`; others are skipped. A later file for the same route wins. */
export function registerEndpointModules(modules: readonly EndpointModule[]): void {
  for (const entry of modules) {
    const definition = endpointOf(entry.module['default'])
    if (!definition) continue
    endpoints.set(`${entry.method} ${entry.path}`, {
      method: entry.method,
      path: entry.path,
      ...(entry.file === undefined ? {} : { file: entry.file }),
      definition,
    })
  }
}

/** Every registered endpoint, sorted by path then method. */
export function getEndpoints(): EndpointRoute[] {
  return [...endpoints.values()].sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method))
}

/** @internal Forgets every endpoint (tests). */
export function clearEndpoints(): void {
  endpoints.clear()
}
