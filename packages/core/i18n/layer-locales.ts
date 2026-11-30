import { existsSync, readdirSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { defineNuxtModule } from '@nuxt/kit'

const LOCALE_FILE = /\.(json|json5|ya?ml)$/

/**
 * Zero-config locale files for every layer (Django: each app's `locale/` directory).
 *
 * `@nuxtjs/i18n` only merges a layer's `i18n/locales/*` when that layer declares `i18n.locales`
 * in its own `nuxt.config.ts`. Knit layers usually don't, so before the i18n module reads the
 * layers, this declares one locale per file it finds (`de.json` → code `de`). Layers that set
 * `i18n` themselves are left alone. Layer precedence is unchanged: the app beats its layers,
 * and every layer beats core, so a layer can override any `knit.*` string.
 *
 * Must be listed before `@nuxtjs/i18n` in core's `modules`.
 */
export default defineNuxtModule({
  meta: { name: 'knit:i18n-layer-locales' },
  setup(_options, nuxt) {
    for (const layer of nuxt.options._layers) {
      const config = layer.config as typeof layer.config & { i18n?: unknown }
      if (config.i18n) continue
      const dir = join(config.rootDir, 'i18n', 'locales')
      if (!existsSync(dir)) continue
      const files = readdirSync(dir).filter(file => LOCALE_FILE.test(file)).sort()
      if (!files.length) continue
      config.i18n = {
        locales: files.map((file) => {
          const code = basename(file, extname(file))
          return { code, language: code, file }
        }),
      }
    }
  },
})
