/** Joins URL parts with single slashes. */
function joinURL(base: string, path: string): string {
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

export const GITHUB_URL = 'https://github.com/3ig/knit'
export const NPM_URL = 'https://www.npmjs.com/package/@knit-framework/core'
export const TAGLINE = 'The batteries-included full-stack framework for TypeScript.'
export const SUBLINE = 'Models, an admin, auth and permissions, REST APIs, background tasks and realtime, in one typed project. Built on Nuxt, for people and coding agents.'

/** URL of a file in `public/`, under the app's base path (`/knit/` on GitHub Pages). */
export function useAsset() {
  const base = useRuntimeConfig().app.baseURL
  return (path: string): string => joinURL(base, path)
}

/** Title, description and Open Graph tags for a page. */
export function usePageSeo(options: { title?: string, description: string, path: string }) {
  const { siteUrl, docs } = useRuntimeConfig().public
  const title = options.title ? `${options.title} · Knit` : `Knit: ${TAGLINE}`
  const url = joinURL(siteUrl, options.path)
  useSeoMeta({
    title,
    description: options.description,
    ogTitle: title,
    ogDescription: options.description,
    ogUrl: url,
    ogType: 'website',
    ogSiteName: 'Knit',
    ogImage: joinURL(siteUrl, 'screenshots/dashboard-light.png'),
    twitterCard: 'summary_large_image',
  })
  // Every version's page points search engines at the latest release's copy of it.
  useHead({ link: [{ rel: 'canonical', href: joinURL(docs.latestUrl, options.path) }] })
}

/** Copies text; `copied` is true for two seconds afterwards. */
export function useCopy() {
  const copied = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  async function copy(text: string): Promise<void> {
    await navigator.clipboard.writeText(text)
    copied.value = true
    clearTimeout(timer)
    timer = setTimeout(() => (copied.value = false), 2000)
  }
  return { copied, copy }
}
