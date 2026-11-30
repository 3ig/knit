import { fileURLToPath } from 'node:url'

const resolveLocal = (path: string): string => fileURLToPath(new URL(path, import.meta.url))

export default defineNuxtConfig({
  $meta: {
    name: 'core',
  },

  compatibilityDate: '2026-11-01',

  modules: ['@nuxt/ui', resolveLocal('./kernel/schema-module.ts')],

  css: [resolveLocal('./app/assets/css/main.css')],

  alias: {
    '#framework/admin-types': resolveLocal('./shared/admin.ts'),
    '#framework/setup-types': resolveLocal('./shared/setup.ts'),
  },

  icon: {
    serverBundle: { collections: ['lucide'] },
  },

  runtimeConfig: {
    framework: {
      /** PGlite data directory. Override with NUXT_FRAMEWORK_DATA_DIR. */
      dataDir: '',
      /** Absolute migrations folder; set by the kernel module from project settings. */
      migrationsDir: '',
      /** Apply pending migrations at startup: 'dev' | 'always' | 'never'. NUXT_FRAMEWORK_AUTO_MIGRATE. */
      autoMigrate: 'dev',
      /** Allow the first-admin setup wizard at /admin/setup: 'dev' | 'always' | 'never'. NUXT_FRAMEWORK_ALLOW_SETUP. */
      allowSetup: 'dev',
    },
    betterAuth: {
      /** Override with NUXT_BETTER_AUTH_SECRET (required in production). */
      secret: '',
      /** Public base URL of the app, e.g. https://example.com. NUXT_BETTER_AUTH_URL. */
      url: '',
    },
  },

  nitro: {
    // PGlite ships WASM + data bundles that must be loaded from node_modules, not inlined.
    externals: {
      external: ['@electric-sql/pglite'],
    },
  },

  typescript: {
    strict: true,
  },
})
