export default defineAppConfig({
  knit: {
    admin: {
      /** Shown in the admin sidebar, login page and browser title. */
      title: 'Knit Admin',
      /** Iconify icon used as the admin logo. */
      icon: 'i-lucide-spool',
      /** Where "View site" links to. */
      siteUrl: '/',
      /**
       * Logo image instead of the icon: one URL, or `{ light, dark }` for the two color modes
       * (e.g. files in your app's `public/`). `null` shows the icon.
       */
      logo: null as AdminLogo | null,
      /**
       * Nuxt UI colors used inside the admin only (the site keeps `ui.colors`), e.g.
       * `{ primary: 'emerald', neutral: 'slate' }`. Any Tailwind color, or one defined with `@theme`.
       */
      colors: {} as AdminColors,
      /** `compact` uses smaller controls and tighter table rows; `comfortable` is the default. */
      density: 'comfortable' as AdminDensity,
    },
    accounts: {
      /** Site account pages under /accounts. */
      enabled: true,
      /** Where sign-in and sign-up land. */
      loginRedirect: '/accounts/profile',
      /** Where sign-out lands. */
      logoutRedirect: '/',
      /**
       * Let visitors create their own account (/accounts/signup, BetterAuth's sign-up endpoint,
       * social and OpenID Connect sign-up). Off by default: turn it on in your app's app.config.ts
       * when the site has something for signed-in users. Ignored while `enabled` is false.
       */
      allowSignup: false,
    },
  },
  ui: {
    colors: {
      // Knit's terracotta (defined in app/assets/css/main.css) on warm grays.
      primary: 'yarn',
      neutral: 'stone',
    },
  },
})

/** The admin logo: one image URL, or one per color mode. */
type AdminLogo = string | { light: string, dark: string }
/** Nuxt UI colors for the admin: a Tailwind color name or one defined with `@theme`. */
interface AdminColors { primary?: string, neutral?: string }
/** How dense the admin's controls and tables are. */
type AdminDensity = 'comfortable' | 'compact'

declare module '@nuxt/schema' {
  interface AppConfigInput {
    knit?: {
      admin?: {
        /** Shown in the admin sidebar, login page and browser title. */
        title?: string
        /** Iconify icon used as the admin logo. */
        icon?: string
        /** Where "View site" links to. */
        siteUrl?: string
        /** Logo image instead of the icon: one URL, or `{ light, dark }`. */
        logo?: AdminLogo | null
        /** Nuxt UI colors used inside the admin only, e.g. `{ primary: 'emerald' }`. */
        colors?: AdminColors
        /** `compact`: smaller controls and tighter table rows. */
        density?: AdminDensity
      }
      accounts?: {
        /** The account pages under /accounts (sign-in, profile, security, …). Off also closes sign-up. */
        enabled?: boolean
        /** Where sign-in and sign-up land. */
        loginRedirect?: string
        /** Where sign-out lands. */
        logoutRedirect?: string
        /**
         * Let visitors create their own account: /accounts/signup, BetterAuth's
         * `POST /api/auth/sign-up/email`, and sign-up through social and OpenID Connect providers.
         * Default `false`. The admin's Add user, the setup wizard and `pnpm manage createsuperuser` are not affected.
         */
        allowSignup?: boolean
      }
    }
  }
}
