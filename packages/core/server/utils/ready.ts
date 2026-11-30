import { applyMigrations } from '../lib/migrations'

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
    const applied = await applyMigrations(useDB(), framework.migrationsDir)
    if (applied.length) {
      useLogger('db').info(`Applied ${applied.length} migration(s): ${applied.join(', ')}`)
    }
  })().catch((error: unknown) => {
    _ready = undefined // retry on the next request
    throw error
  })
  return _ready
}
