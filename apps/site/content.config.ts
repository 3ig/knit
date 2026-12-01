import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { defineCollection, defineCollectionSource, defineContentConfig, z } from '@nuxt/content'

const repo = fileURLToPath(new URL('../..', import.meta.url))

export default defineContentConfig({
  collections: {
    // The guides, read straight from the repository's docs/ folder (no copies), sections included
    // (docs/reference/models.md is /docs/reference/models; docs/reference/index.md is /docs/reference).
    // They have no frontmatter: the title is the H1, the description the first paragraph.
    docs: defineCollection({
      type: 'page',
      source: {
        cwd: `${repo}docs`,
        include: '**/*.md',
        exclude: ['**/README.md', 'screenshots/**', 'assets/**', '**/files/**'],
        prefix: '/docs',
      },
    }),
    // The repository's CHANGELOG.md. A custom source, not `cwd: repo`: that would make the dev
    // server watch the whole repository. Restart `nuxt dev` to see a changelog edit.
    changelog: defineCollection({
      type: 'page',
      source: defineCollectionSource({
        getKeys: () => Promise.resolve(['changelog.md']),
        getItem: () => readFile(`${repo}CHANGELOG.md`, 'utf8'),
      }),
    }),
    // The code samples on the landing page (content/landing/*.md), highlighted at build time.
    landing: defineCollection({
      type: 'page',
      source: 'landing/*.md',
      schema: z.object({
        label: z.string(),
        icon: z.string(),
        order: z.number(),
        caption: z.string(),
      }),
    }),
  },
})
