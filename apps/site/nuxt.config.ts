import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { guideSlug, rewriteForSite } from '../../scripts/doc-links.mjs'

// The Knit documentation and landing site: a static Nuxt site (`nuxt generate`), not a Knit app.
// It renders the repository's own files: docs/*.md, CHANGELOG.md and llms.txt.

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

/** GitHub Pages serves the site under /knit/: `NUXT_APP_BASE_URL=/knit/ nuxt generate`. */
const baseURL = (process.env['NUXT_APP_BASE_URL'] ?? '/').replace(/\/?$/, '/')
/** The public address, used for absolute URLs (llms.txt, sitemap, Open Graph). No trailing slash. */
const siteUrl = (process.env['NUXT_PUBLIC_SITE_URL'] ?? 'https://3ig.github.io/knit').replace(/\/$/, '')

const guideSlugs = readdirSync(`${repoRoot}docs`).flatMap((file) => {
  const slug = guideSlug(`docs/${file}`)
  return slug ? [slug] : []
})

/** The released version, shown on the landing page. */
const version = /"version":\s*"([^"]+)"/.exec(readFileSync(`${repoRoot}packages/core/package.json`, 'utf8'))?.[1] ?? ''

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export default defineNuxtConfig({
  modules: ['@nuxt/ui', '@nuxt/content', './modules/repo-assets'],

  devtools: { enabled: false },

  app: {
    baseURL,
    head: {
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', type: 'image/svg+xml', href: `${baseURL}favicon.svg` }],
    },
  },

  css: ['~/assets/css/main.css'],

  content: {
    build: {
      markdown: {
        toc: { depth: 3, searchDepth: 2 },
        highlight: {
          theme: { light: 'github-light', default: 'github-light', dark: 'vitesse-dark' },
          langs: ['ts', 'vue', 'bash', 'json', 'jsonc', 'nginx', 'html', 'css', 'sql', 'yaml', 'diff'],
        },
      },
    },
    // Node's built-in SQLite: nothing to compile.
    experimental: { sqliteConnector: 'native' },
  },

  runtimeConfig: {
    /** The repository checkout, read by the prerendered text routes (llms.txt, /docs/<slug>.md). Build time only. */
    repoRoot,
    public: { siteUrl, version },
  },

  compatibilityDate: '2026-11-01',

  nitro: {
    // scripts/doc-links.mjs lives outside the app: bundle it into the server instead of importing it by path.
    externals: { inline: [`${repoRoot}scripts`] },
    prerender: {
      crawlLinks: true,
      failOnError: true,
      routes: [
        '/',
        '/docs',
        '/changelog',
        '/llms.txt',
        '/llms-full.txt',
        '/sitemap.xml',
        '/robots.txt',
        ...guideSlugs.flatMap(slug => [`/docs/${slug}`, `/docs/${slug}.md`]),
      ],
    },
  },

  typescript: {
    tsConfig: {
      compilerOptions: {
        noUncheckedIndexedAccess: true,
        noPropertyAccessFromIndexSignature: true,
        noImplicitOverride: true,
      },
    },
  },

  hooks: {
    // The repository's Markdown links to files (`models.md`, `../AGENTS.md`); the site needs routes
    // and GitHub URLs. The rules are shared with the npm package's copy: scripts/doc-links.mjs.
    'content:file:beforeParse'({ file, collection }) {
      if (collection.name !== 'docs' && collection.name !== 'changelog') return
      const from = collection.name === 'changelog'
        ? 'CHANGELOG.md'
        : `docs/${file.path.split('/').pop() ?? ''}`
      file.body = rewriteForSite(file.body, { from })
    },
    // The page header shows the title, so the body's own H1 goes.
    'content:file:afterParse'({ content, collection }) {
      if (collection.name !== 'docs' && collection.name !== 'changelog') return
      const body = content['body']
      if (!isRecord(body) || !Array.isArray(body['value'])) return
      const nodes: unknown[] = body['value']
      const first = nodes[0]
      if (Array.isArray(first) && first[0] === 'h1') nodes.shift()
    },
  },

  fonts: {
    families: [
      { name: 'Fraunces', provider: 'google', weights: [500, 600, 700] },
      { name: 'Instrument Sans', provider: 'google', weights: [400, 500, 600, 700] },
      { name: 'JetBrains Mono', provider: 'google', weights: [400, 500, 600] },
    ],
  },

  icon: {
    // Icons are inlined at build time; the static site has no server to fetch them from.
    clientBundle: { scan: true, sizeLimitKb: 512 },
    serverBundle: { collections: ['lucide', 'simple-icons'] },
  },
})
