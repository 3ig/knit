export default defineAppConfig({
  knit: {
    admin: {
      /** Shown in the admin sidebar, login page and browser title. */
      title: 'Knit Admin',
      /** Iconify icon used as the admin logo. */
      icon: 'i-lucide-spool',
      /** Where "View site" links to. */
      siteUrl: '/',
    },
    accounts: {
      /** Site account pages under /accounts (Django auth views). */
      enabled: true,
      /** Where sign-in and sign-up land (Django: LOGIN_REDIRECT_URL). */
      loginRedirect: '/accounts/profile',
      /** Where sign-out lands (Django: LOGOUT_REDIRECT_URL). */
      logoutRedirect: '/',
      /** Allow self-service sign-up at /accounts/signup. */
      allowSignup: true,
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

declare module '@nuxt/schema' {
  interface AppConfigInput {
    knit?: {
      admin?: {
        title?: string
        icon?: string
        siteUrl?: string
      }
      accounts?: {
        enabled?: boolean
        loginRedirect?: string
        logoutRedirect?: string
        allowSignup?: boolean
      }
    }
  }
}
