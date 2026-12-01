import { fileURLToPath } from 'node:url'

const resolveLocal = (path: string): string => fileURLToPath(new URL(path, import.meta.url))

export default defineNuxtConfig({
  $meta: {
    name: 'core',
  },

  // Core's app labels (Django: contrib.auth, contrib.admin, plus Knit's own tables).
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
  ],

  /**
   * UI translations (Django: `LANGUAGES` + `LocaleMiddleware`). No URL prefixes: the language comes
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
    '#framework/admin-types': resolveLocal('./shared/admin.ts'),
    '#framework/setup-types': resolveLocal('./shared/setup.ts'),
    '#framework/auth-types': resolveLocal('./shared/auth.ts'),
    '#framework/files-types': resolveLocal('./shared/files.ts'),
    '#framework/flash-types': resolveLocal('./shared/flash.ts'),
    // Nuxt UI's per-language messages, globbed lazily by `app/plugins/knit-i18n.ts`.
  },

  icon: {
    serverBundle: { collections: ['lucide'] },
  },

  runtimeConfig: {
    framework: {
      /** PGlite data directory; relative paths resolve against the app folder. NUXT_FRAMEWORK_DATA_DIR. */
      dataDir: '',
      /** The app folder at build time; used for relative paths under `nuxt dev` only. Set by the kernel module. */
      rootDir: '',
      /** Token for the dev bridge (`manage` → running dev server); set by the kernel module under `nuxt dev` only. */
      devToken: '',
      /**
       * Read migrations from this folder instead of the copy bundled into the build.
       * Relative paths resolve against the app folder. NUXT_FRAMEWORK_MIGRATIONS_DIR.
       */
      migrationsDir: '',
      /** Apply pending migrations at startup: 'dev' | 'always' | 'never'. NUXT_FRAMEWORK_AUTO_MIGRATE. */
      autoMigrate: 'dev',
      /** Allow the first-admin setup wizard at /admin/setup: 'dev' | 'always' | 'never'. NUXT_FRAMEWORK_ALLOW_SETUP. */
      allowSetup: 'dev',
    },
    /** Platform services (security, tasks, cache, storage, sitemaps). Every key maps to NUXT_KNIT_<PATH>. */
    knit: {
      /**
       * Logging (LogLayer). NUXT_KNIT_LOG_LEVEL: trace | debug | info | warn | error | fatal
       * (default debug in dev, info in production). NUXT_KNIT_LOG_FORMAT: pretty | json (default
       * pretty in dev, json in production). NUXT_KNIT_LOG_REQUESTS: one line per request (default
       * true). NUXT_KNIT_LOG_REDACT: extra comma-separated paths to redact.
       */
      log: {
        level: '',
        format: '',
        requests: true,
        redact: '',
      },
      /** Public base URL for sitemaps and feeds. Falls back to NUXT_BETTER_AUTH_URL, then the request. NUXT_KNIT_SITE_URL. */
      siteUrl: '',
      security: {
        /** Reject cross-site, cookie-authenticated POST/PUT/PATCH/DELETE to /api/**. NUXT_KNIT_SECURITY_CSRF. */
        csrf: true,
        /** Extra trusted origins for CSRF, comma-separated (e.g. `https://app.example.com`). NUXT_KNIT_SECURITY_TRUSTED_ORIGINS. */
        trustedOrigins: '',
        /** Path prefixes exempt from the CSRF guard, comma-separated (e.g. `/api/webhooks/`). NUXT_KNIT_SECURITY_CSRF_EXEMPT. */
        csrfExempt: '',
        /** Content-Security-Policy with per-request nonces. NUXT_KNIT_SECURITY_CSP. */
        csp: true,
        /** Send `Content-Security-Policy-Report-Only` instead of enforcing. NUXT_KNIT_SECURITY_CSP_REPORT_ONLY. */
        cspReportOnly: false,
        /** Extra CSP sources merged into the defaults, e.g. `img-src https://cdn.example.com; connect-src https://api.example.com`. NUXT_KNIT_SECURITY_CSP_EXTRA. */
        cspExtra: '',
        /** `DENY` | `SAMEORIGIN` | `''` (off). Dev uses SAMEORIGIN so Nuxt DevTools can frame the app. NUXT_KNIT_SECURITY_FRAME_OPTIONS. */
        frameOptions: 'DENY',
        /** NUXT_KNIT_SECURITY_REFERRER_POLICY. */
        referrerPolicy: 'same-origin',
        /** NUXT_KNIT_SECURITY_CROSS_ORIGIN_OPENER_POLICY. */
        crossOriginOpenerPolicy: 'same-origin',
        /** HSTS max-age for HTTPS requests in production; 0 disables. NUXT_KNIT_SECURITY_HSTS_SECONDS. */
        hstsSeconds: 31536000,
        /** NUXT_KNIT_SECURITY_HSTS_INCLUDE_SUBDOMAINS. */
        hstsIncludeSubdomains: true,
        /** NUXT_KNIT_SECURITY_HSTS_PRELOAD. */
        hstsPreload: false,
        /** Trust X-Forwarded-Proto/Host from a reverse proxy. NUXT_KNIT_SECURITY_TRUST_PROXY. */
        trustProxy: false,
      },
      tasks: {
        /** `immediate` (run in-process on enqueue) or `database` (knit_task queue). NUXT_KNIT_TASKS_BACKEND. */
        backend: 'immediate',
        /** Let the Nitro server process the database queue itself: dev | always | never. NUXT_KNIT_TASKS_SERVER_WORKER. */
        serverWorker: 'always',
        /** Queue poll interval in ms. NUXT_KNIT_TASKS_POLL_INTERVAL. */
        pollInterval: 1000,
        /** Default attempts per task (1 = no retries). NUXT_KNIT_TASKS_MAX_ATTEMPTS. */
        maxAttempts: 3,
        /** Base retry delay in seconds (doubles per attempt). NUXT_KNIT_TASKS_RETRY_DELAY. */
        retryDelay: 10,
      },
      cache: {
        /** `memory` | `fs` | `redis`. NUXT_KNIT_CACHE_DRIVER. */
        driver: 'memory',
        /** fs driver directory (default `<app>/.data/cache`). NUXT_KNIT_CACHE_BASE. */
        base: '',
        /** redis driver URL, e.g. `redis://localhost:6379/0`. NUXT_KNIT_CACHE_URL. */
        url: '',
        /** Default TTL in seconds for `cached()` / `useCache().set()`. NUXT_KNIT_CACHE_TTL. */
        ttl: 300,
      },
      /** Realtime (SSE + WebSocket channels, docs/realtime.md). Every key maps to NUXT_KNIT_REALTIME_<KEY>. */
      realtime: {
        /** `memory` (one process) | `postgres` (LISTEN/NOTIFY on DATABASE_URL). NUXT_KNIT_REALTIME_BACKEND. */
        backend: 'memory',
        /** Seconds between heartbeats on open SSE/WebSocket connections. NUXT_KNIT_REALTIME_HEARTBEAT. */
        heartbeat: 25,
        /** Recent messages kept per process for SSE `Last-Event-ID` replay. NUXT_KNIT_REALTIME_HISTORY. */
        history: 200,
        /** Largest serialized message in bytes. NUXT_KNIT_REALTIME_MAX_PAYLOAD. */
        maxPayload: 65536,
        /** Channels one connection may subscribe to. NUXT_KNIT_REALTIME_MAX_CHANNELS. */
        maxChannels: 20,
      },
      storage: {
        /** `fs` | `s3`. NUXT_KNIT_STORAGE_DRIVER. */
        driver: 'fs',
        /** fs driver directory (default `<app>/.data/uploads`). NUXT_KNIT_STORAGE_DIR. */
        dir: '',
        /** Upload size limit in bytes. NUXT_KNIT_STORAGE_MAX_SIZE. */
        maxSize: 10 * 1024 * 1024,
        /** Allowed MIME types, comma-separated; `type/*` wildcards work. NUXT_KNIT_STORAGE_ALLOWED_TYPES. */
        allowedTypes: 'image/png,image/jpeg,image/gif,image/webp,image/avif,application/pdf,text/plain,text/csv,application/zip',
        s3: {
          /** NUXT_KNIT_STORAGE_S3_ENDPOINT, e.g. https://s3.eu-central-1.amazonaws.com */
          endpoint: '',
          /** NUXT_KNIT_STORAGE_S3_REGION (`auto` for R2). */
          region: '',
          /** NUXT_KNIT_STORAGE_S3_BUCKET */
          bucket: '',
          /** NUXT_KNIT_STORAGE_S3_ACCESS_KEY_ID */
          accessKeyId: '',
          /** NUXT_KNIT_STORAGE_S3_SECRET_ACCESS_KEY */
          secretAccessKey: '',
        },
      },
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
    // `websocket`: crossws handlers for realtime (`server/api/_realtime/ws.ts`).
    experimental: { asyncContext: true, websocket: true },
    // PGlite ships WASM + data bundles that must be loaded from node_modules, not inlined.
    externals: {
      external: ['@electric-sql/pglite'],
    },
  },

  typescript: {
    strict: true,
  },
})
