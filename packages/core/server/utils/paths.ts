import { existsSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve } from 'pathe'

let _appRoot: string | undefined

/**
 * The app folder (Django: `BASE_DIR`), which relative paths in `runtimeConfig` resolve against.
 * - `nuxt dev`: the app's rootDir.
 * - A built server started as `node <app>/.output/server/index.mjs`: `<app>`, wherever the build
 *   was copied to. Otherwise (a process manager, a custom entry): the working directory.
 * The `manage` CLI resolves the same relative paths against the app folder, so both agree.
 */
export function useAppRoot(): string {
  if (_appRoot) return _appRoot
  const { framework } = useRuntimeConfig()
  if (import.meta.dev && framework.rootDir) return (_appRoot = framework.rootDir)
  const entry = process.argv[1]
  if (entry) {
    const serverDir = dirname(resolve(entry))
    // Nitro writes `nitro.json` next to the `server/` folder of every build output.
    if (basename(serverDir) === 'server' && existsSync(join(serverDir, '..', 'nitro.json'))) {
      return (_appRoot = resolve(serverDir, '../..'))
    }
  }
  return (_appRoot = process.cwd())
}

/** Resolves a configured path: absolute paths and URLs (`memory://`) as-is, the rest against `useAppRoot()`. */
export function resolveAppPath(path: string): string {
  if (!path || isAbsolute(path) || path.includes('://')) return path
  return resolve(useAppRoot(), path)
}
