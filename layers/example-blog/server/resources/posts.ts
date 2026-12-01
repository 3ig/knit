/**
 * Public, read-only posts API (DRF: a `ReadOnlyModelViewSet` with a queryset filter).
 * Visitors see published posts; editors with `blog.change_post` see drafts too and may write.
 * It also makes `postId` options (`/api/r/comments/_choices/postId`) available to forms.
 */
import { defineResource } from '@knit-framework/core/resources'
import { post } from '../database/schema'

export default defineResource(post, {
  slug: 'posts',
  fields: ['id', 'title', 'slug', 'body', 'cover', 'published', 'publishedAt', 'categoryId'],
  readonlyFields: ['publishedAt'],
  searchFields: ['title', 'body'],
  filterFields: ['categoryId', 'publishedAt'],
  ordering: ['-publishedAt'],
  perPage: 10,
  permissions: {
    list: 'public',
    retrieve: 'public',
    create: 'blog.add_post',
    update: 'blog.change_post',
    delete: 'blog.delete_post',
  },
  scope: ctx => (ctx.can('blog.change_post') ? undefined : { published: true }),
})
