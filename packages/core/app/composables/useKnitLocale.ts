import type { Locale } from '@nuxt/ui'

/** One entry per available language, shaped for Nuxt UI's `ULocaleSelect`. */
export type KnitLocaleItem = Locale<Record<string, never>>

/**
 * The available languages and a switcher shared by `KnitLocaleSelect` and the admin user menu.
 * Locales a layer adds without a `name` are labelled with their own name for the language
 * (`fr` → "français"), via `Intl.DisplayNames`.
 */
export function useKnitLocale() {
  const i18n = useNuxtApp().$i18n

  function displayName(code: string): string {
    try {
      return new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code
    }
    catch {
      return code
    }
  }

  const localeItems = computed<KnitLocaleItem[]>(() =>
    i18n.locales.value.map(l => ({
      code: l.code,
      name: l.name ?? displayName(l.code),
      dir: l.dir === 'rtl' ? 'rtl' : 'ltr',
      messages: {},
    })),
  )

  const currentLocale = computed<string>(() => i18n.locale.value)

  /** Loads the language's messages, switches the UI and stores the choice in the cookie. */
  async function switchLocale(code: string): Promise<void> {
    const target = i18n.locales.value.find(l => l.code === code)
    if (target) await i18n.setLocale(target.code)
  }

  return { localeItems, currentLocale, switchLocale }
}
