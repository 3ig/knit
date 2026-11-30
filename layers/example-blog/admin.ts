import { registerAdminModel } from '@framework/core/admin'
import { category, post } from './server/database/schema'

registerAdminModel(category, {
  icon: 'i-lucide-folder',
  label: 'Category',
  labelPlural: 'Categories',
  listDisplay: ['name', 'slug', 'createdAt'],
  searchFields: ['name', 'slug'],
  ordering: ['name'],
  displayField: 'name',
  readonlyFields: ['createdAt'],
  prepopulatedFields: { slug: 'name' },
  help: {
    slug: 'URL-friendly identifier. Filled in from the name while creating.',
    description: 'Optional. Shown on the category page.',
  },
})

registerAdminModel(post, {
  icon: 'i-lucide-file-text',
  listDisplay: ['title', 'published', 'categoryId', 'publishedAt', 'updatedAt'],
  searchFields: ['title', 'slug', 'body'],
  ordering: ['-createdAt'],
  displayField: 'title',
  readonlyFields: ['createdAt', 'updatedAt'],
  prepopulatedFields: { slug: 'title' },
  help: {
    slug: 'Used in the post URL. Filled in from the title while creating.',
    published: 'Only published posts appear on the site.',
    publishedAt: 'Shown as the post date. Leave empty to hide it.',
  },
})
