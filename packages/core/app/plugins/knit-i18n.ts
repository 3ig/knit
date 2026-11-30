/**
 * Keeps `<html lang dir>` in step with the active language.
 *
 * Nuxt UI's own strings (pagination, command palette, calendar…) need no wiring here: Nuxt UI
 * detects `@nuxtjs/i18n` and lazy-loads its matching locale itself (its `ui-i18n` plugin).
 */
export default defineNuxtPlugin({
  name: 'knit:i18n',
  dependsOn: ['i18n:plugin:route-locale-detect'],
  setup(nuxtApp) {
    const i18n = nuxtApp.$i18n
    useHead({
      htmlAttrs: {
        lang: () => i18n.localeProperties.value.language ?? i18n.locale.value,
        dir: () => {
          const dir = i18n.localeProperties.value.dir
          return dir && dir !== 'auto' ? dir : 'ltr'
        },
      },
    })
  },
})
