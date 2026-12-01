/**
 * `pnpm manage publishpost <slug> [--unpublish]`: an example per-app management command.
 * Goes through the model service, so validation, `clean()` and signals all apply.
 */
import { defineManageCommand } from '@knit-framework/core/commands'
import { useModel } from '@knit-framework/core/models'
import { post } from '../server/database/schema'

export default defineManageCommand({
  meta: { description: 'Publish (or unpublish) a blog post by slug' },
  args: {
    slug: { type: 'positional', description: 'Slug of the post', required: true },
    unpublish: { type: 'boolean', description: 'Unpublish instead', default: false },
  },
  async run({ args, db }) {
    const posts = useModel(post, { db })
    const target = await posts.get({ slug: args.slug })
    const updated = await posts.update(target.id, args.unpublish
      ? { published: false, publishedAt: null }
      : { published: true })
    console.log(`${updated.title}: ${updated.published ? `published (${updated.publishedAt?.toISOString()})` : 'unpublished'}`)
  },
})
