// The one place that knows how links in the repo's Markdown (docs/*.md, CHANGELOG.md, llms.txt)
// are rewritten when that Markdown is shown somewhere else. Guides may be nested one or more folders
// deep (`docs/reference/models.md`); `docs/<section>/index.md` is that section's overview.
//   - scripts/copy-docs.mjs: the guides copied into the @knit-framework/core npm package (`packageLink`);
//   - apps/site: the documentation site, its llms.txt and the raw `.md` it serves (`siteLink`).
// Plain Node, no dependencies: it is imported by build scripts, nuxt.config.ts and Nitro routes.

export const REPO_URL = 'https://github.com/3ig/knit'
export const REPO_BLOB_URL = `${REPO_URL}/blob/main/`
export const REPO_RAW_URL = `${REPO_URL}/raw/main/`
export const REPO_EDIT_URL = `${REPO_URL}/edit/main/`

/**
 * Where a link target was found: a Markdown link or image (`](target)`), or an HTML attribute.
 * @typedef {'markdown' | 'src' | 'href'} LinkKind
 */

/** @type {Record<string, LinkKind>} */
const KINDS = { '](': 'markdown', 'src="': 'src', 'href="': 'href' }
const TARGET = /(\]\(|src="|href=")([^)"\s]+)/g
const FENCE = /^(\s*)(`{3,}|~{3,})/

/**
 * Replaces every link target in `markdown` with `resolve(target, kind)`.
 * @param {string} markdown
 * @param {(target: string, kind: LinkKind) => string} resolve
 * @param {{ skipCode?: boolean }} [options] `skipCode` leaves fenced code blocks untouched.
 * @returns {string}
 */
export function rewriteLinks(markdown, resolve, options = {}) {
  /** @param {string} text */
  const rewrite = text => text.replace(TARGET, (_match, /** @type {string} */ prefix, /** @type {string} */ target) =>
    `${prefix}${resolve(target, KINDS[prefix] ?? 'markdown')}`)
  if (!options.skipCode) return rewrite(markdown)

  /** @type {string | null} */
  let fence = null
  return markdown.split('\n').map((line) => {
    const marker = FENCE.exec(line)?.[2]
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null
      return line
    }
    if (marker) {
      fence = marker
      return line
    }
    return rewrite(line)
  }).join('\n')
}

/**
 * Links for the guides bundled in the npm package: files outside `docs/` and the screenshots don't
 * exist there, so they point at GitHub. Links between guides stay relative.
 * @param {string} target
 * @param {LinkKind} kind
 * @param {string} [from] repo-relative path of the file containing the link (default: a top-level guide)
 * @returns {string}
 */
export function packageLink(target, kind, from = 'docs/index.md') {
  if (/^([a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(target)) return target
  const cut = target.search(/[?#]/)
  const path = cut === -1 ? target : target.slice(0, cut)
  const suffix = cut === -1 ? '' : target.slice(cut)
  const repoPath = resolveRepoPath(from, path)
  if (repoPath === null) return target
  if (kind !== 'href' && repoPath.startsWith('docs/screenshots/')) return `${REPO_RAW_URL}${repoPath}${suffix}`
  if (kind === 'markdown' && repoPath !== 'docs' && !repoPath.startsWith('docs/')) return `${REPO_BLOB_URL}${repoPath}${suffix}`
  return target
}

/**
 * Resolves `target` (relative to the repo file `from`) to a repo-relative path.
 * Returns null when it leaves the repository.
 * @param {string} from e.g. `docs/models.md`
 * @param {string} target e.g. `../CHANGELOG.md`
 * @returns {string | null}
 */
export function resolveRepoPath(from, target) {
  const parts = from.split('/').slice(0, -1)
  for (const part of target.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (!parts.length) return null
      parts.pop()
    }
    else parts.push(part)
  }
  return parts.join('/')
}

/** Folders under `docs/` that hold files, not guides. */
const NOT_GUIDES = new Set(['screenshots', 'assets', 'files'])

/**
 * The guide a repository file is, as a slug; anything that isn't a guide → null.
 *
 * - `docs/models.md` → `models`
 * - `docs/reference/models.md` → `reference/models` (a page in a section)
 * - `docs/reference/index.md` → `reference` (the section's overview)
 *
 * `README.md` files are indexes for GitHub, not guides; `screenshots/`, `assets/` and `files/` hold
 * no guides.
 * @param {string} repoPath
 * @returns {string | null}
 */
export function guideSlug(repoPath) {
  const match = /^docs\/((?:[\w-]+\/)*[\w.-]+)\.md$/.exec(repoPath)
  if (!match?.[1]) return null
  const parts = match[1].split('/')
  if (parts.at(-1) === 'README' || parts.slice(0, -1).some(part => NOT_GUIDES.has(part))) return null
  if (parts.length > 1 && parts.at(-1) === 'index') parts.pop()
  return parts.join('/')
}

/**
 * The repository files a guide slug can live in, most likely first: `docs/<slug>.md`, then
 * `docs/<slug>/index.md` (a section's overview).
 * @param {string} slug
 * @returns {string[]}
 */
export function guideFiles(slug) {
  return [`docs/${slug}.md`, `docs/${slug}/index.md`]
}

/**
 * Links for the documentation site.
 *
 * | In the repo                         | On the site                               |
 * | ----------------------------------- | ----------------------------------------- |
 * | `other.md#anchor` (a guide)         | `/docs/other#anchor`                      |
 * | `reference/index.md` (a section)    | `/docs/reference`                         |
 * | `docs/README.md`                    | `/docs`                                   |
 * | `CHANGELOG.md`                      | `/changelog`                              |
 * | `docs/screenshots/x.png`            | `/screenshots/x.png` (copied at build)    |
 * | any other repo file (`../AGENTS.md`) | `https://github.com/3ig/knit/blob/main/…` |
 *
 * Site paths are root-relative (the renderer adds the app's base path) unless `origin` is given.
 *
 * @param {string} target the link as written in the file
 * @param {object} options
 * @param {string} options.from repo-relative path of the file containing the link, e.g. `docs/models.md`
 * @param {string} [options.origin] prefix for site paths, e.g. `https://3ig.github.io/knit` (no trailing slash)
 * @param {boolean} [options.markdown] link guides as `/docs/<slug>.md` (the raw Markdown), for llms.txt
 * @returns {string}
 */
export function siteLink(target, { from, origin = '', markdown = false }) {
  if (/^([a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(target)) return target
  const cut = target.search(/[?#]/)
  const path = cut === -1 ? target : target.slice(0, cut)
  const suffix = cut === -1 ? '' : target.slice(cut)
  const repoPath = resolveRepoPath(from, path)
  if (repoPath === null) return target

  const slug = guideSlug(repoPath)
  if (slug) return `${origin}/docs/${slug}${markdown ? '.md' : ''}${suffix}`
  if (repoPath === 'docs/README.md' || repoPath === 'docs') return `${origin}/docs${suffix}`
  if (repoPath === 'CHANGELOG.md') return `${origin}/changelog${suffix}`
  if (repoPath.startsWith('docs/screenshots/')) return `${origin}/${repoPath.slice('docs/'.length)}${suffix}`
  return `${REPO_BLOB_URL}${repoPath}${suffix}`
}

/**
 * `rewriteLinks` with `siteLink`, skipping code blocks.
 * @param {string} markdown
 * @param {{ from: string, origin?: string, markdown?: boolean }} options
 * @returns {string}
 */
export function rewriteForSite(markdown, options) {
  return rewriteLinks(markdown, target => siteLink(target, options), { skipCode: true })
}
