/**
 * Demo content for `pnpm manage seed`. Idempotent: existing slugs are left alone.
 */
import { defineSeed } from '@knit-framework/core/commands'
import { useModel } from '@knit-framework/core/models'
import { category, post } from './schema'

export default defineSeed(async ({ db }) => {
  const categories = useModel(category, { db })
  const posts = useModel(post, { db })

  const news = await categories.first({ where: { slug: 'news' } })
    ?? await categories.create({ name: 'News', slug: 'news', description: 'Announcements and updates.' })

  const drafts = [
    { title: 'Hello, Knit', slug: 'hello-knit', body: 'Our first post, created by the seed.', published: true },
    { title: 'Working with models', slug: 'working-with-models', body: 'useModel() validates every write.', published: false },
  ]
  for (const draft of drafts) {
    if (await posts.exists({ slug: draft.slug })) continue
    await posts.create({ ...draft, categoryId: news.id })
  }
  console.log(`  ${await categories.count()} categories, ${await posts.count()} posts`)
})
