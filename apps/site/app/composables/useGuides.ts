export interface GuideLink {
  slug: string
  path: string
  title: string
  description: string
}

/** Every guide (docs/*.md), unordered. Group or order them with `groupGuides` / `orderGuides`. */
export function useGuides() {
  return useAsyncData('guides', async (): Promise<GuideLink[]> => {
    const pages = await queryCollection('docs').select('path', 'title', 'description').all()
    return pages.map(page => ({
      slug: page.path.split('/').pop() ?? '',
      path: page.path,
      title: page.title,
      description: page.description,
    }))
  }, { default: (): GuideLink[] => [] })
}
