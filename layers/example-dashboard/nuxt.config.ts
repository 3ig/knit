/**
 * Example of a layer rendered as a client-side SPA (no server-side rendering for its pages),
 * e.g. a dashboard that only makes sense with browser APIs. See docs/rendering.md.
 */
export default defineNuxtConfig({
  $meta: {
    name: 'example-dashboard',
  },
  knit: {
    spa: true,
  },
})
