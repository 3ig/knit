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
    '#framework/auth-types': resolveLocal('./shared/auth.ts'),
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
      /** Site name used in auth emails. NUXT_BETTER_AUTH_APP_NAME. */
      appName: 'Knit',
      /** Block sign-in until the email is verified. NUXT_BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION. */
      requireEmailVerification: false,
      /** BetterAuth rate limiting. NUXT_BETTER_AUTH_RATE_LIMIT. */
      rateLimit: true,
      /** Read the client IP for rate limiting from X-Forwarded-For (behind a proxy). NUXT_BETTER_AUTH_TRUST_PROXY. */
      trustProxy: false,
    },
    mail: {
      /** `console` | `smtp` | `memory`. Empty: smtp when `url` is set, else console. NUXT_MAIL_MAILER. */
      mailer: '',
      /** SMTP connection URL, e.g. smtp://user:pass@smtp.example.com:587. NUXT_MAIL_URL. */
      url: '',
      /** Default sender (Django: DEFAULT_FROM_EMAIL). NUXT_MAIL_FROM. */
      from: 'Knit <webmaster@localhost>',
    },
  },

  nitro: {
    // `useEvent()` anywhere in a request (used by `assertAdminPermission`).
    experimental: { asyncContext: true },
    // PGlite ships WASM + data bundles that must be loaded from node_modules, not inlined.
    externals: {
      external: ['@electric-sql/pglite'],
    },
  },

  typescript: {
    strict: true,
  },
})
