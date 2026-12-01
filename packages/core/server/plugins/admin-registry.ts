import { getTableName, sql } from 'drizzle-orm'
import { adminLayers } from '#framework/admin'
import { getAdminModels } from '../lib/admin'

/**
 * Loads every layer's admin.ts at startup (Django: admin.autodiscover()).
 * `adminLayers` must be used at runtime (not only in dev) so production bundling keeps the
 * generated barrel — and with it, the side-effect imports of each admin.ts.
 *
 * In dev, once migrations ran, it also warns about registered models whose table doesn't exist
 * yet (a new model without `makemigrations`), which would otherwise surface as query errors.
 */
export default defineNitroPlugin(() => {
  const count = getAdminModels().length
  if (import.meta.dev || (count === 0 && adminLayers.length > 0)) {
    useLogger('admin').info(`${count} model(s) registered from: ${adminLayers.join(', ') || '(none)'}`)
  }
  if (!import.meta.dev || count === 0) return
  useFrameworkReady()
    .then(async () => {
      const names = getAdminModels().map(m => getTableName(m.table))
      const { rows } = await useDB().execute<{ name: string }>(
        sql`select name from unnest(${`{${names.join(',')}}`}::text[]) as name where to_regclass(quote_ident(name)) is null`,
      )
      if (rows.length) {
        useLogger('admin').warn(
          `No table yet for ${rows.map(r => `"${r.name}"`).join(', ')}. Run \`pnpm manage makemigrations\`, `
          + 'then restart `pnpm dev` (it applies pending migrations).',
        )
      }
    })
    .catch(() => {
      // Startup problems are reported by the database plugin.
    })
})
