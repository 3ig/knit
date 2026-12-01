import { readdirSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { guideSlug, rewriteForSite } from '../../scripts/doc-links.mjs'
import type { DocsVersion, DocsVersionInfo } from './shared/utils/versions'

// The Knit documentation and landing site: a static Nuxt site (`nuxt generate`), not a Knit app.
// It renders the repository's own files: docs/*.md, CHANGELOG.md and llms.txt.
//
// The site is published once per docs version (scripts/build-versions.mjs): today's site code built
// against each version's files. These variables describe the version being built; without them the
// build renders this checkout as a single, unversioned site.
//   KNIT_DOCS_ROOT      a checkout (or export) of the repository whose docs/, CHANGELOG.md, llms.txt
//                       and packages/core/package.json are rendered. Default: this checkout.
//   KNIT_DOCS_REF       the git ref GitHub links point at: the release tag (`v0.5.0`) or `main`. Default: main.
//   KNIT_DOCS_CHANNEL   `latest`, `next` (unreleased main: banner) or `old` (an older release: banner). Default: latest.
//   KNIT_DOCS_LABEL     the version's name in the switcher, e.g. `0.4.1`. Default: the package version.
//   KNIT_DOCS_LATEST_URL the latest release's site, for canonical links and the banners. Default: NUXT_PUBLIC_SITE_URL.
//   KNIT_DOCS_ROOT_BASE base path of the deployment's root, where versions.json lives. Default: NUXT_APP_BASE_URL.
//   KNIT_DOCS_VERSIONS  JSON array of every published version (DocsVersion[]), for the switcher. Default: none.

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
/** The repository files being rendered: this checkout, or another version's (with a trailing slash). */
const docsRoot = resolve(process.env['KNIT_DOCS_ROOT'] ?? repoRoot).replace(/\/?$/, '/')

/** GitHub Pages serves the site under /knit/: `NUXT_APP_BASE_URL=/knit/ nuxt generate`. */
const baseURL = (process.env['NUXT_APP_BASE_URL'] ?? '/').replace(/\/?$/, '/')
/** The public address, used for absolute URLs (llms.txt, sitemap, Open Graph). No trailing slash. */
const siteUrl = (process.env['NUXT_PUBLIC_SITE_URL'] ?? 'https://3ig.github.io/knit').replace(/\/$/, '')

/** Every guide, sections included: `models`, `reference`, `reference/models`. */
const guideSlugs = readdirSync(`${docsRoot}docs`, { recursive: true, encoding: 'utf8' }).flatMap((file) => {
  const slug = guideSlug(`docs/${file.split('\\').join('/')}`)
  return slug ? [slug] : []
})

/** The released version, shown on the landing page. */
const version = /"version":\s*"([^"]+)"/.exec(readFileSync(`${docsRoot}packages/core/package.json`, 'utf8'))?.[1] ?? ''

const channel = process.env['KNIT_DOCS_CHANNEL'] ?? 'latest'
if (channel !== 'latest' && channel !== 'next' && channel !== 'old') throw new Error(`KNIT_DOCS_CHANNEL must be latest, next or old, not "${channel}"`)
const docsRef = process.env['KNIT_DOCS_REF'] ?? 'main'
/** Which docs version this build is, for the switcher, the banners and canonical links. */
const docs: DocsVersionInfo = {
  channel,
  label: process.env['KNIT_DOCS_LABEL'] ?? (channel === 'next' ? 'next' : version),
  ref: docsRef,
  latestUrl: (process.env['KNIT_DOCS_LATEST_URL'] ?? siteUrl).replace(/\/$/, ''),
  rootBase: (process.env['KNIT_DOCS_ROOT_BASE'] ?? baseURL).replace(/\/?$/, '/'),
  versions: JSON.parse(process.env['KNIT_DOCS_VERSIONS'] ?? '[]') as DocsVersion[],
}

/** A docs collection file's repo-relative path (`docs/reference/models.md`), however Content reports it. */
function repoDocPath(path: string): string {
  const normalized = path.split('\\').join('/')
  if (normalized.startsWith('/')) return relative(docsRoot, normalized).split('\\').join('/')
  return normalized.startsWith('docs/') ? normalized : `docs/${normalized}`
}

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
    /** The repository files being rendered, read by the prerendered text routes (llms.txt, /docs/<slug>.md). Build time only. */
    repoRoot: docsRoot,
    public: { siteUrl, version, docs },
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
    // A dependency's `/* @__NO_SIDE_EFFECTS__ */` annotation sits where Rollup can't use it; Rollup
    // drops it and warns. Harmless; same filter as Knit's own builds (packages/core/kernel/platform-module.ts).
    'nitro:init'(nitro) {
      nitro.hooks.hook('rollup:before', (_nitro, rollupConfig) => {
        const previous = rollupConfig.onwarn
        rollupConfig.onwarn = (warning, warn) => {
          if (warning.code === 'INVALID_ANNOTATION') return
          if (previous) previous(warning, warn)
          else warn(warning)
        }
      })
    },
    // The repository's Markdown links to files (`models.md`, `../AGENTS.md`); the site needs routes
    // and GitHub URLs. The rules are shared with the npm package's copy: scripts/doc-links.mjs.
    'content:file:beforeParse'({ file, collection }) {
      if (collection.name !== 'docs' && collection.name !== 'changelog') return
      const from = collection.name === 'changelog'
        ? 'CHANGELOG.md'
        : repoDocPath(file.path)
      file.body = rewriteForSite(file.body, { from, ref: docsRef })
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
