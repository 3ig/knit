import { fileURLToPath } from 'node:url'
import { runtimeConfigDefaults } from './shared/config-schema'

const resolveLocal = (path: string): string => fileURLToPath(new URL(path, import.meta.url))

export default defineNuxtConfig({
  $meta: {
    name: 'core',
  },

  // Core's app labels: auth, the admin, and Knit's own tables.
  knit: {
    app: ['auth', 'admin', 'knit'],
  },

  app: {
    head: {
      // Knit's spool mark (packages/core/public/favicon.svg); an app's own public/favicon.svg wins.
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },

  compatibilityDate: '2026-11-01',

  modules: [
    // Must precede @nuxtjs/i18n: declares every layer's `i18n/locales/*.json` (see the file).
    resolveLocal('./i18n/layer-locales.ts'),
    '@nuxtjs/i18n',
    '@nuxt/ui',
    resolveLocal('./kernel/schema-module.ts'),
    resolveLocal('./kernel/platform-module.ts'),
    resolveLocal('./kernel/resources-module.ts'),
    resolveLocal('./kernel/rendering-module.ts'),
    // Dev only: the Knit tab in Nuxt DevTools (page, JSON routes, dock entry).
    resolveLocal('./kernel/devtools-module.ts'),
  ],

  /**
   * UI translations. No URL prefixes: the language comes
   * from the `knit_locale` cookie, then `Accept-Language`, then English. Messages live in each
   * layer's `i18n/locales/<code>.json` and are lazy-loaded per language; see docs/i18n.md.
   */
  i18n: {
    strategy: 'no_prefix',
    defaultLocale: 'en',
    langDir: 'locales',
    locales: [
      { code: 'en', language: 'en', name: 'English', file: 'en.json', dir: 'ltr' },
      { code: 'de', language: 'de', name: 'Deutsch', file: 'de.json', dir: 'ltr' },
      { code: 'es', language: 'es', name: 'Español', file: 'es.json', dir: 'ltr' },
    ],
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'knit_locale',
      redirectOn: 'root',
      alwaysRedirect: false,
      fallbackLocale: 'en',
    },
  },

  css: [resolveLocal('./app/assets/css/main.css')],

  alias: {
    '#knit/admin-types': resolveLocal('./shared/admin.ts'),
    '#knit/setup-types': resolveLocal('./shared/setup.ts'),
    '#knit/auth-types': resolveLocal('./shared/auth.ts'),
    '#knit/files-types': resolveLocal('./shared/files.ts'),
    '#knit/flash-types': resolveLocal('./shared/flash.ts'),
    // Nuxt UI's per-language messages, globbed lazily by `app/plugins/knit-i18n.ts`.
  },

  icon: {
    serverBundle: { collections: ['lucide'] },
  },

  /**
   * Knit's settings, with their defaults. Each key maps to an environment variable
   * (`knit.tasks.backend` → NUXT_KNIT_TASKS_BACKEND). Types, meanings and examples live in
   * shared/config-schema.ts, which also validates them at startup; docs/configuration.md lists them.
   */
  runtimeConfig: runtimeConfigDefaults(),

  nitro: {
    // `useEvent()` anywhere in a request (used by `assertAdminPermission`).
    // `websocket`: crossws handlers for realtime (`server/api/_realtime/ws.ts`).
    experimental: { asyncContext: true, websocket: true },
    // PGlite ships WASM + data bundles that must be loaded from node_modules, not inlined.
    externals: {
      // OpenTelemetry is an optional peer (loaded only when telemetry is on): resolved at runtime,
      // so a build without it installed still works.
      external: ['@electric-sql/pglite', '@opentelemetry/api', '@opentelemetry/sdk-node', '@opentelemetry/exporter-trace-otlp-http'],
    },
  },

  typescript: {
    strict: true,
  },
})
