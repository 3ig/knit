import { inArray, sql } from 'drizzle-orm'
import { manyToMany, registerAdminModel, registerAdminPage, registerDashboardCard, tabularInline } from '@knit-framework/core/admin'
import { useModel, type ModelDatabase } from '@knit-framework/core/models'
import { category, comment, post, postTag, tag } from './server/database/schema'

registerAdminModel(category, {
  icon: 'i-lucide-folder',
  label: 'Category',
  labelPlural: 'Categories',
  listDisplay: ['name', 'slug', 'createdAt'],
  listEditable: ['slug'],
  searchFields: ['name', 'slug'],
  ordering: ['name'],
  displayField: 'name',
  readonlyFields: ['createdAt'],
  prepopulatedFields: { slug: 'name' },
  help: {
    slug: 'URL-friendly identifier. Filled in from the name while creating.',
    description: 'Optional. Shown on the category page.',
  },
  // Inline: edit the category's posts on its change form.
  inlines: [
    tabularInline(post, { fkField: 'categoryId', fields: ['title', 'slug', 'published', 'publishedAt'], extra: 1 }),
  ],
})

registerAdminModel(post, {
  icon: 'i-lucide-file-text',
  // Editors change their own posts (the policy in schema.ts); this lets an editor-in-chief change any.
  customPermissions: ['change_any_post'],
  listDisplay: [
    'title',
    'published',
    'categoryId',
    // A computed column: counted on the server for each row, rendered by app/admin/CommentsCell.vue.
    {
      name: 'comments',
      label: 'Comments',
      component: 'CommentsCell',
      async value(row, { objects }) {
        // `objects` acts as the signed-in admin, so the comments' row-level scope applies.
        const comments = objects(comment)
        return { approved: await comments.count({ postId: row.id, approved: true }), pending: await comments.count({ postId: row.id, approved: false }) }
      },
    },
    'publishedAt',
    'updatedAt',
  ],
  // A custom widget: app/admin/BodyInput.vue (a textarea with a word count); list cells keep the default text.
  widgets: { body: { component: 'BodyInput', cell: false } },
  // An edit-page panel: the post's latest comments (app/admin/PostComments.vue).
  panels: [{ component: 'PostComments', position: 'sidebar', title: 'Recent comments' }],
  listEditable: ['published'],
  listFilter: ['published', 'categoryId', 'authorId', 'publishedAt'],
  dateHierarchy: 'publishedAt',
  searchFields: ['title', 'slug', 'body'],
  ordering: ['-createdAt'],
  displayField: 'title',
  readonlyFields: ['createdAt', 'updatedAt'],
  prepopulatedFields: { slug: 'title' },
  rawIdFields: ['authorId'],
  fieldsets: [
    { title: 'Content', fields: ['title', 'slug', 'body', 'cover'] },
    { title: 'Publishing', description: 'Controls when and where the post appears.', fields: ['published', 'publishedAt', 'categoryId'] },
    { title: 'Advanced', fields: ['authorId'], collapsible: true, collapsed: true },
  ],
  help: {
    slug: 'Used in the post URL. Filled in from the title while creating.',
    cover: 'PNG, JPEG, WebP or AVIF; shown at the top of the post.',
    published: 'Only published posts appear on the site.',
    publishedAt: 'Shown as the post date. Leave empty to hide it.',
    authorId: 'User id of the author. Use the search button to look one up.',
  },
  manyToMany: [
    manyToMany(postTag, { sourceField: 'postId', targetField: 'tagId', target: tag, label: 'Tags', help: 'Pick any number of tags.' }),
  ],
  viewOnSite: row => (row.published ? `/blog/${row.slug}` : null),
  actions: [
    {
      name: 'publish',
      label: 'Publish selected',
      icon: 'i-lucide-send',
      color: 'success',
      async handler({ ids, db }) {
        const rows = await db
          .update(post)
          .set({ published: true, publishedAt: sql`coalesce(${post.publishedAt}, now())` })
          .where(inArray(post.id, ids.map(Number)))
          .returning({ id: post.id })
        return { message: `Published ${rows.length} post${rows.length === 1 ? '' : 's'}`, params: { count: rows.length } }
      },
    },
    {
      name: 'unpublish',
      label: 'Unpublish selected',
      icon: 'i-lucide-eye-off',
      color: 'warning',
      confirm: 'Hide the selected posts from the site?',
      async handler({ ids, db }) {
        const rows = await db.update(post).set({ published: false }).where(inArray(post.id, ids.map(Number))).returning({ id: post.id })
        return { message: `Unpublished ${rows.length} post${rows.length === 1 ? '' : 's'}`, params: { count: rows.length } }
      },
    },
  ],
})

registerAdminModel(tag, {
  icon: 'i-lucide-tag',
  listDisplay: ['name'],
  searchFields: ['name'],
  ordering: ['name'],
  displayField: 'name',
})

registerAdminModel(comment, {
  icon: 'i-lucide-message-square',
  listDisplay: ['body', 'postId', 'authorId', 'approved', 'createdAt'],
  listFilter: ['approved', 'postId', 'createdAt'],
  listEditable: ['approved'],
  searchFields: ['body'],
  ordering: ['-createdAt'],
  displayField: 'body',
  readonlyFields: ['createdAt', 'updatedAt'],
  rawIdFields: ['authorId'],
  help: {
    approved: 'Only approved comments are shown to visitors.',
    authorId: 'Set automatically for comments posted on the site.',
  },
  actions: [
    {
      name: 'approve',
      label: 'Approve selected',
      icon: 'i-lucide-check',
      color: 'success',
      // Through useModel, so comment validators and signals run as for any other write.
      async handler({ ids, db }) {
        const comments = useModel(comment, { db: db as unknown as ModelDatabase })
        let approved = 0
        for (const id of ids.map(Number)) {
          const row = await comments.get(id)
          if (row.approved) continue
          await comments.update(id, { approved: true })
          approved++
        }
        return { message: `Approved ${approved} comment${approved === 1 ? '' : 's'}`, params: { count: approved } }
      },
    },
  ],
})

// A dashboard card (app/admin/BlogStatsCard.vue), shown to users who may view posts.
registerDashboardCard({
  name: 'blog-stats',
  component: 'BlogStatsCard',
  title: 'Blog',
  size: 'md',
  permission: 'blog.view_post',
  async data({ objects }) {
    const posts = objects(post)
    const comments = objects(comment)
    return {
      posts: await posts.count(),
      published: await posts.count({ published: true }),
      comments: await comments.count(),
      pending: await comments.count({ approved: false }),
    }
  },
})

// A custom admin page: app/pages/admin/blog-insights.vue, linked in the Blog group.
registerAdminPage({ path: 'blog-insights', label: 'Insights', icon: 'i-lucide-chart-line', group: 'Blog', permission: 'blog.view_post' })
