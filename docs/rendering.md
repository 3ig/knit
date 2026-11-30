# Rendering modes: SSR, SPA and hybrid

Knit renders pages on the server by default (SSR): fast first paint, working links without JavaScript, and good SEO. Some pages are better as a client-side SPA, for example dashboards that rely on browser APIs, heavy interactive editors, or pages behind a login that search engines never see. Knit lets you opt out at three levels and mix them freely.

| Scope | How | Example |
| --- | --- | --- |
| **One route** | `defineRouteRules({ ssr: false })` in the page | [`layers/example-blog/app/pages/blog/stats.vue`](../layers/example-blog/app/pages/blog/stats.vue) |
| **Paths** | `routeRules: { '/app/**': { ssr: false } }` in any `nuxt.config.ts` (app or layer) | Make the admin a SPA (below) |
| **A whole layer** ("app") | `knit: { spa: true }` in the layer's `nuxt.config.ts` | [`layers/example-dashboard`](../layers/example-dashboard) |
| **Everything** | `ssr: false` in `apps/web/nuxt.config.ts` | A pure SPA backed by Knit's APIs |

## Route level

```vue
<!-- layers/example-blog/app/pages/blog/stats.vue -->
<script setup lang="ts">
defineRouteRules({ ssr: false })   // only this page renders in the browser

const speed = ref(Number(localStorage.getItem('wpm')) || 230)   // browser APIs are safe here
</script>
```

`defineRouteRules` is Nuxt's inline route rules (Knit enables `experimental.inlineRouteRules`). For several paths at once, use `routeRules` in config:

```ts
// apps/web/nuxt.config.ts (or a layer's nuxt.config.ts)
export default defineNuxtConfig({
  routeRules: {
    '/account/**': { ssr: false },
  },
})
```

## Layer level

A layer is a Knit "app" (see [How Knit works](architecture.md)). Set `knit.spa` and every page in that layer renders client-side, while the rest of the project keeps SSR:

```ts
// layers/dashboard/nuxt.config.ts
export default defineNuxtConfig({
  $meta: { name: 'dashboard' },
  knit: { spa: true },
})
```

At build time Knit reads the layer's `pages/` folder and adds `ssr: false` route rules for its routes (`dashboard.vue` → `/dashboard` and `/dashboard/**`, `reports/[id].vue` → `/reports/*`). `pnpm dev` prints them:

```text
[knit:rendering] Layer "example-dashboard" renders as a SPA: /dashboard, /dashboard/**
```

An app-level `routeRules` entry for the same path wins, so you can turn SSR back on for one page of a SPA layer with `{ ssr: true }`.

## Recipe: the admin as a SPA

The admin works in both modes. To skip server rendering for it:

```ts
// apps/web/nuxt.config.ts
export default defineNuxtConfig({
  routeRules: { '/admin/**': { ssr: false } },
})
```

## Hybrid rendering

The same `routeRules` also give you Nuxt's other modes per path: `prerender: true` (static HTML at build time), `swr: 60` / `isr: true` (cached and revalidated), and `headers` / `redirect`. Use them for public, mostly static pages:

```ts
routeRules: {
  '/': { prerender: true },
  '/blog/**': { swr: 300 },        // re-render at most every 5 minutes
}
```

Don't cache pages that depend on the signed-in user.

## What changes in SPA mode

- **The server sends an empty shell** (`<div id="__nuxt"></div>`) plus scripts. Content appears after JavaScript loads, so search engines and link previews see less. Keep public, indexable pages on SSR.
- **Data loads in the browser.** `useFetch`, `useResource` and `useAuth` work the same; they simply run client-side.
- **Route middleware runs in the browser.** The admin and `auth` middleware still protect pages, and the server still enforces permissions on every API call, so security doesn't depend on rendering mode.
- **Security headers, CSP nonces and CSRF protection** apply to SPA shells and API calls as usual.
- **New pages in a SPA layer** get their route rules on the next `pnpm dev` start (the rules are computed when Nuxt boots).

## Django → Knit

Django renders templates on the server, which is Knit's default. A Django project that bolts a JavaScript SPA onto one URL is Knit's `knit: { spa: true }` layer, but with shared components, auth and types.

## See also

- [How Knit works](architecture.md)
- [Resources & forms](resources.md)
- [Security](security.md)
