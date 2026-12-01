/**
 * The guides' sidebar: groups and order, by slug (`docs/<slug>.md` in the repository).
 * A guide that isn't listed here still gets a page: it lands at the end of the last group,
 * so adding a file to `docs/` never breaks the site.
 */
export interface DocsGroupConfig {
  title: string
  icon: string
  slugs: readonly string[]
}

export const DOCS_GROUPS: readonly DocsGroupConfig[] = [
  { title: 'Start', icon: 'i-lucide-rocket', slugs: ['getting-started', 'development', 'architecture'] },
  { title: 'Build', icon: 'i-lucide-hammer', slugs: ['models', 'admin', 'resources', 'auth', 'email', 'files'] },
  { title: 'Batteries', icon: 'i-lucide-battery-charging', slugs: ['i18n', 'tasks', 'realtime', 'utilities', 'sitemaps-and-feeds', 'security'] },
  { title: 'Operate', icon: 'i-lucide-server', slugs: ['rendering', 'logging', 'testing', 'cli', 'configuration', 'deployment', 'upgrading', 'troubleshooting'] },
  { title: 'Agents', icon: 'i-lucide-bot', slugs: ['ai-agents'] },
  { title: 'More', icon: 'i-lucide-ellipsis', slugs: ['coming-from-django', 'roadmap'] },
]

export interface DocsGroup<T> {
  title: string
  icon: string
  items: T[]
}

/** Sorts guides into the sidebar groups; unknown slugs go to the last group, alphabetically. */
export function groupGuides<T extends { slug: string }>(guides: readonly T[]): DocsGroup<T>[] {
  const bySlug = new Map(guides.map(guide => [guide.slug, guide]))
  const known = new Set(DOCS_GROUPS.flatMap(group => group.slugs))
  const rest = guides.filter(guide => !known.has(guide.slug)).sort((a, b) => a.slug.localeCompare(b.slug))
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

/** Every guide in sidebar order. */
export function orderGuides<T extends { slug: string }>(guides: readonly T[]): T[] {
  return groupGuides(guides).flatMap(group => group.items)
}
