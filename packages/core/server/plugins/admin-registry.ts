import { adminLayers } from '#framework/admin'
import { getAdminModels } from '../lib/admin'

/**
 * Loads every layer's admin.ts at startup (Django: admin.autodiscover()).
 * `adminLayers` must be used at runtime (not only in dev) so production bundling keeps the
 * generated barrel — and with it, the side-effect imports of each admin.ts.
 */
export default defineNitroPlugin(() => {
  const count = getAdminModels().length
  if (import.meta.dev || (count === 0 && adminLayers.length > 0)) {
    console.info(`[knit:admin] ${count} model(s) registered from: ${adminLayers.join(', ') || '(none)'}`)
  }
})
