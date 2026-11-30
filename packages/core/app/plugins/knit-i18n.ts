import type { Locale, Messages } from '@nuxt/ui'
import en from '#knit/ui-locales/en.js'

type UiLocale = Locale<Messages>

// One lazy chunk per Nuxt UI language (`de.js`, `en_gb.js`, …); only the active one is loaded.
const uiLocales = import.meta.glob<{ default: UiLocale }>(['#knit/ui-locales/*.js', '!**/index.js'])
const uiLocaleFiles = new Map(Object.keys(uiLocales).map(path => [path.slice(path.lastIndexOf('/') + 1, -3), path]))

/** `de-AT` → `de_at`, then `de`; `undefined` when Nuxt UI doesn't ship that language. */
function uiLocalePath(code: string): string | undefined {
  const normalized = code.toLowerCase().replace(/-/g, '_')
  return uiLocaleFiles.get(normalized) ?? uiLocaleFiles.get(normalized.split('_')[0]!)
}

/**
 * Keeps everything outside our own messages in step with the active language:
 * - Nuxt UI's built-in strings (pagination, command palette, calendar…). `UApp` reads its
 *   locale from this app-level provide when no `:locale` prop is passed, so apps need no setup.
 * - `<html lang dir>`.
 */
export default defineNuxtPlugin({
  name: 'knit:i18n',
  dependsOn: ['i18n:plugin:route-locale-detect'],
  async setup(nuxtApp) {
    const i18n = nuxtApp.$i18n
    const uiLocale = shallowRef<UiLocale>(en)

    async function load(code: string): Promise<void> {
      const path = uiLocalePath(code)
      const loaded = path ? (await uiLocales[path]!()).default : en
      // A locale the app added may lack a Nuxt UI translation: keep English strings, but its direction.
      const dir = i18n.localeProperties.value.dir
      uiLocale.value = dir && dir !== 'auto' && dir !== loaded.dir ? { ...loaded, dir } : loaded
    }

    await load(i18n.locale.value)
    watch(i18n.locale, code => load(code))

    // Symbol.for key: the same one Nuxt UI's `UApp` injects (`localeContextInjectionKey`).
    nuxtApp.vueApp.provide(Symbol.for('nuxt-ui.locale-context'), uiLocale)

    useHead({
      htmlAttrs: {
        lang: () => i18n.localeProperties.value.language ?? i18n.locale.value,
        dir: () => uiLocale.value.dir,
      },
    })
  },
})
