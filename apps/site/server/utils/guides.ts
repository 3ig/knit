import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { guideSlug, rewriteForSite } from '../../../../scripts/doc-links.mjs'

/**
 * The repository's Markdown, for the prerendered text routes (llms.txt, llms-full.txt, /docs/<slug>.md,
 * sitemap.xml). These run at build time (`nuxt generate`) and in `nuxt dev`, where the checkout exists.
 */
export interface Guide {
  slug: string
  /** Repo-relative path, e.g. `docs/models.md`. */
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
  return rewriteForSite(await readRepoFile(path), { from: path, origin: siteUrl(), markdown: true })
}

export async function readGuide(slug: string): Promise<Guide | null> {
  if (!/^[\w-]+$/.test(slug)) return null
  const file = `docs/${slug}.md`
  if (guideSlug(file) === null) return null
  try {
    const markdown = await readRepoMarkdown(file)
    return { slug, file, title: /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() ?? slug, markdown }
  }
  catch {
    return null
  }
}

/** Every guide, in sidebar order. */
export async function listGuides(): Promise<Guide[]> {
  const files = await readdir(join(useRuntimeConfig().repoRoot, 'docs'))
  const guides = await Promise.all(files.map(file => readGuide(file.replace(/\.md$/, ''))))
  return orderGuides(guides.filter(guide => guide !== null))
}
