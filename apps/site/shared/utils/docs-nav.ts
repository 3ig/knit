/**
 * The guides' sidebar: groups and order, by slug (`docs/<slug>.md` in the repository).
 * A guide that isn't listed here still gets a page: it lands at the end of the last group,
 * so adding a file to `docs/` never breaks the site.
 *
 * Sections are folders (`docs/reference/`): the section's `index.md` is listed in a group like any
 * guide, and its pages (`reference/models`) appear under it, in `DOCS_SECTIONS` order and then by
 * slug.
 */
export interface DocsGroupConfig {
  title: string
  icon: string
  slugs: readonly string[]
}

export const DOCS_GROUPS: readonly DocsGroupConfig[] = [
  { title: 'Start', icon: 'i-lucide-rocket', slugs: ['getting-started', 'development', 'architecture'] },
  { title: 'Build', icon: 'i-lucide-hammer', slugs: ['models', 'admin', 'resources', 'endpoints', 'auth', 'permissions', 'organizations', 'email', 'files'] },
  { title: 'Batteries', icon: 'i-lucide-battery-charging', slugs: ['i18n', 'tasks', 'realtime', 'utilities', 'sitemaps-and-feeds', 'security'] },
  { title: 'Operate', icon: 'i-lucide-server', slugs: ['rendering', 'logging', 'observability', 'testing', 'devtools', 'cli', 'configuration', 'deployment', 'postgres', 'upgrading', 'troubleshooting', 'errors'] },
  { title: 'Reference', icon: 'i-lucide-library', slugs: ['reference'] },
  { title: 'Agents', icon: 'i-lucide-bot', slugs: ['ai-agents'] },
  { title: 'More', icon: 'i-lucide-ellipsis', slugs: ['coming-from-django', 'roadmap'] },
]

/** The order of a section's pages, by the part of the slug after the section. Unlisted pages follow, by slug. */
export const DOCS_SECTIONS: Readonly<Record<string, readonly string[]>> = {
  deployment: ['docker', 'vps', 'fly', 'railway', 'render', 'vercel', 'netlify', 'cloudflare'],
}

export interface DocsGroup<T> {
  title: string
  icon: string
  items: T[]
}

/** `reference/models` → `reference`; a top-level guide → null. */
export function sectionOf(slug: string): string | null {
  const cut = slug.lastIndexOf('/')
  return cut === -1 ? null : slug.slice(0, cut)
}

/** Sorts top-level guides and section overviews into the sidebar groups; unknown slugs go to the last group, alphabetically. */
export function groupGuides<T extends { slug: string }>(guides: readonly T[]): DocsGroup<T>[] {
  const top = guides.filter(guide => sectionOf(guide.slug) === null)
  const bySlug = new Map(top.map(guide => [guide.slug, guide]))
  const known = new Set(DOCS_GROUPS.flatMap(group => group.slugs))
  const rest = top.filter(guide => !known.has(guide.slug)).sort((a, b) => a.slug.localeCompare(b.slug))
  return DOCS_GROUPS
    .map((group, index) => ({
      title: group.title,
      icon: group.icon,
      items: [
        ...group.slugs.flatMap((slug) => {
          const guide = bySlug.get(slug)
          return guide ? [guide] : []
        }),
        ...(index === DOCS_GROUPS.length - 1 ? rest : []),
      ],
    }))
    .filter(group => group.items.length > 0)
}

/** The pages directly inside a section, in order (not the section's overview). */
export function sectionPages<T extends { slug: string }>(guides: readonly T[], section: string): T[] {
  const order = DOCS_SECTIONS[section] ?? []
  const rank = (slug: string): number => {
    const index = order.indexOf(slug.slice(section.length + 1))
    return index === -1 ? order.length : index
  }
  return guides
    .filter(guide => sectionOf(guide.slug) === section)
    .sort((a, b) => rank(a.slug) - rank(b.slug) || a.slug.localeCompare(b.slug, 'en', { numeric: true }))
}

/** Top-level guides and section overviews in sidebar order (sections' pages excluded). */
export function orderGuides<T extends { slug: string }>(guides: readonly T[]): T[] {
  return groupGuides(guides).flatMap(group => group.items)
}

/** Every guide in reading order: each section's pages right after its overview. */
export function orderAllGuides<T extends { slug: string }>(guides: readonly T[]): T[] {
  const withPages = (guide: T): T[] => [guide, ...sectionPages(guides, guide.slug).flatMap(withPages)]
  return orderGuides(guides).flatMap(withPages)
}

/**
 * The guides before and after `slug`, for the page footer. Top-level guides step through the
 * sidebar; a section's pages step through the section, starting from its overview.
 */
export function surroundGuides<T extends { slug: string }>(guides: readonly T[], slug: string): [T | undefined, T | undefined] {
  const section = sectionOf(slug)
  const sequence = section === null
    ? orderGuides(guides)
    : [...guides.filter(guide => guide.slug === section), ...sectionPages(guides, section)]
  const index = sequence.findIndex(guide => guide.slug === slug)
  if (index === -1) return [undefined, undefined]
  return [sequence[index - 1], sequence[index + 1]]
}
