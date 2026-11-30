/**
 * vue-i18n options shared by every app (a layer may add its own `i18n/i18n.config.ts`).
 * Missing keys fall back to English, so a partial translation never shows raw keys.
 *
 * A plain function rather than the auto-imported identity helper: this file is type-checked
 * with the Node config, where Nuxt's auto-imports don't exist. (Don't name that helper here
 * either: @nuxtjs/i18n rewrites its calls with a regex that also matches comments.)
 */
export default () => ({
  fallbackLocale: 'en',
  // Model and field translations are optional lookups; don't warn about the gaps.
  fallbackWarn: false,
  missingWarn: false,
})
