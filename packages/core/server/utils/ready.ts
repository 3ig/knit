import { MIGRATIONS_ASSETS } from '../../kernel/constants'
import { applyMigrations, directoryMigrations, type MigrationJournal, type MigrationSource } from '../lib/migrations'
import { knitError } from '../../shared/errors'

/** @internal A `dev | always | never` setting (validated by shared/config-schema.ts): `dev` means only under `nuxt dev`. */
export function knitToggle(mode: 'dev' | 'always' | 'never'): boolean {
  return mode === 'always' || (mode === 'dev' && import.meta.dev)
}

let _ready: Promise<void> | undefined

/**
 * @internal
 * Resolves once the database is usable. In dev, applies pending migrations first, so a fresh
 * clone works with just `pnpm dev` (configure with NUXT_KNIT_AUTO_MIGRATE=dev|always|never).
 */
export function useKnitReady(): Promise<void> {
  _ready ??= (async () => {
    if (!knitToggle(useKnitConfig().knit.autoMigrate)) return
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
 * @internal
 * Where the server reads migrations: the copy bundled into the build (Nitro server assets; read
 * live from the folder under `nuxt dev`), or `NUXT_KNIT_MIGRATIONS_DIR` when set.
 */
export function useMigrationSource(): MigrationSource {
  const dir = useKnitConfig().knit.migrationsDir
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
      if (raw === null || raw === undefined) throw knitError('KNIT_E1202', `[knit:db] Migration ${tag}.sql is listed in the journal but missing from the build. Rebuild the app (pnpm build) so its migrations are bundled again.`)
      return typeof raw === 'string' ? raw : new TextDecoder().decode(raw as Uint8Array)
    },
  }
}
