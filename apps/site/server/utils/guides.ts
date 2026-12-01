import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { guideFiles, guideSlug, rewriteForSite } from '../../../../scripts/doc-links.mjs'

/**
 * The repository's Markdown, for the prerendered text routes (llms.txt, llms-full.txt, /docs/<slug>.md,
 * sitemap.xml). These run at build time (`nuxt generate`) and in `nuxt dev`, where the checkout exists.
 */
export interface Guide {
  /** `models`, or `reference/models` for a page in a section. */
  slug: string
  /** Repo-relative path, e.g. `docs/models.md` or `docs/reference/index.md`. */
  file: string
  title: string
  /** The Markdown with links rewritten to absolute site and GitHub URLs. */
  markdown: string
}

export function siteUrl(): string {
  return useRuntimeConfig().public.siteUrl
}

export async function readRepoFile(path: string): Promise<string> {
  return readFile(join(useRuntimeConfig().repoRoot, path), 'utf8')
}

/** A repository Markdown file with links pointing at the site (guides as raw `.md`) and GitHub. */
export async function readRepoMarkdown(path: string): Promise<string> {
  return rewriteForSite(await readRepoFile(path), { from: path, origin: siteUrl(), markdown: true, ref: useRuntimeConfig().public.docs.ref })
}

export async function readGuide(slug: string): Promise<Guide | null> {
  if (!/^[\w-]+(?:\/[\w.-]+)*$/.test(slug)) return null
  for (const file of guideFiles(slug)) {
    if (guideSlug(file) !== slug) continue
    try {
      const markdown = await readRepoMarkdown(file)
      return { slug, file, title: /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() ?? slug, markdown }
    }
    catch { /* try the next place */ }
  }
  return null
}

/** Every guide, sections included, in reading order. */
export async function listGuides(): Promise<Guide[]> {
  const files = await readdir(join(useRuntimeConfig().repoRoot, 'docs'), { recursive: true, encoding: 'utf8' })
  const slugs = files.flatMap((file) => {
    const slug = guideSlug(`docs/${file.split('\\').join('/')}`)
    return slug ? [slug] : []
  })
  const guides = await Promise.all(slugs.map(readGuide))
  return orderAllGuides(guides.filter(guide => guide !== null))
}
