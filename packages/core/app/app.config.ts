export default defineAppConfig({
  knit: {
    admin: {
      /** Shown in the admin sidebar, login page and browser title. */
      title: 'Knit Admin',
      /** Iconify icon used as the admin logo. */
      icon: 'i-lucide-layers',
      /** Where "View site" links to. */
      siteUrl: '/',
    },
  },
  ui: {
    colors: {
      primary: 'indigo',
      neutral: 'zinc',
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
    }
  }
}
