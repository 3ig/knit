import { MIGRATIONS_ASSETS } from '../../kernel/constants'
import { applyMigrations, directoryMigrations, type MigrationJournal, type MigrationSource } from '../lib/migrations'

type Toggle = 'dev' | 'always' | 'never'

/** `'dev'` (default) enables a feature only under `nuxt dev`. */
export function frameworkToggle(value: string | undefined): boolean {
  const mode = (value || 'dev') as Toggle
  return mode === 'always' || (mode === 'dev' && import.meta.dev)
}

let _ready: Promise<void> | undefined

/**
 * Resolves once the database is usable. In dev, applies pending migrations first, so a fresh
 * clone works with just `pnpm dev` (configure with NUXT_FRAMEWORK_AUTO_MIGRATE=dev|always|never).
 */
export function useFrameworkReady(): Promise<void> {
  _ready ??= (async () => {
    const { framework } = useRuntimeConfig()
    if (!frameworkToggle(framework.autoMigrate)) return
    const applied = await applyMigrations(useDB(), useMigrationSource())
    if (applied.length) {
      useLogger('db').info(`Applied ${applied.length} migration(s): ${applied.join(', ')}`)
    }
  })().catch((error: unknown) => {
    _ready = undefined // retry on the next request
    throw error
  })
  return _ready
}

/**
 * Where the server reads migrations: the copy bundled into the build (Nitro server assets; read
 * live from the folder under `nuxt dev`), or `NUXT_FRAMEWORK_MIGRATIONS_DIR` when set.
 */
export function useMigrationSource(): MigrationSource {
  const dir = useRuntimeConfig().framework.migrationsDir
  if (dir) return directoryMigrations(resolveAppPath(dir))
  const assets = useStorage(`assets:${MIGRATIONS_ASSETS}`)
  return {
    label: 'the migrations bundled into this build',
    async journal() {
      const raw = await assets.getItemRaw('meta:_journal.json')
      if (raw === null || raw === undefined) return undefined
      const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw as Uint8Array)
      return JSON.parse(text) as MigrationJournal
    },
    async read(tag) {
      const raw = await assets.getItemRaw(`${tag}.sql`)
      if (raw === null || raw === undefined) throw new Error(`${tag}.sql not found`)
      return typeof raw === 'string' ? raw : new TextDecoder().decode(raw as Uint8Array)
    },
  }
}
