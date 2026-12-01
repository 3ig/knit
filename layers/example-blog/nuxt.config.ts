export default defineNuxtConfig({
  $meta: {
    name: 'example-blog',
  },
  // App label: tables are `blog_*`, permissions `blog.<action>_<model>` (default: `example_blog`).
  knit: {
    app: 'blog',
  },
})
