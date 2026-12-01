export interface GuideLink {
  /** `models`, or `reference/models` for a page in a section (`reference` is the section's overview). */
  slug: string
  path: string
  title: string
  description: string
}

/** Every guide (every Markdown file under docs/), unordered. Group or order them with `groupGuides` / `orderGuides`. */
export function useGuides() {
  return useAsyncData('guides', async (): Promise<GuideLink[]> => {
    const pages = await queryCollection('docs').select('path', 'stem', 'title', 'description').all()
    return pages.map((page) => {
      // From the stem (the file path, case kept), not `path`: Content lowercases paths, and
      // error pages are named by their code (`errors/KNIT_E1203`).
      const slug = guideSlugFromStem(page.stem)
      return { slug, path: `/docs/${slug}`, title: page.title, description: page.description }
    })
  }, { default: (): GuideLink[] => [] })
}

/** `docs/errors/KNIT_E1203` → `errors/KNIT_E1203`; `docs/reference/index` → `reference`. */
export function guideSlugFromStem(stem: string): string {
  return stem.replace(/^docs\//, '').replace(/\/index$/, '')
}
