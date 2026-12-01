# KNIT_E1501: The resource URL prefix is not allowed

`knitResources.prefix` in `nuxt.config.ts` is outside `/api/`, or overlaps one of Knit's built-in APIs.

## What you see

When `pnpm dev` or `pnpm build` starts:

```text
[knit:resources] prefix "/v1" must be below /api/ (so the CSRF guard and API error handling apply).
[knit:resources] prefix "/api/auth/v1" collides with a built-in API.
```

## Why

Resources are mounted under one prefix, `/api/r` by default. Knit's CSRF guard and its JSON error handling apply to `/api/**`, so a prefix outside `/api/` (or `/api/` itself) would serve a public API without that protection. Knit also owns `/api/_admin`, `/api/_knit` and `/api/auth` (the admin API, health check and uploads, and BetterAuth), and resources mounted inside them would shadow those routes or be shadowed by them.

The prefix is fixed when the app is built, so Knit checks it then.

## How to fix it

Pick a prefix below `/api/` that doesn't start with `/api/_admin`, `/api/_knit` or `/api/auth`:

```ts [apps/web/nuxt.config.ts]
export default defineNuxtConfig({
  knitResources: { prefix: '/api/v1' },
})
```

Leading and trailing slashes don't matter: `api/v1/` becomes `/api/v1`. Or remove `prefix` to use `/api/r`.

If you need the API at a URL outside `/api/` (for example `/v1` on a public host), keep the prefix under `/api/` and rewrite the URL in your proxy.

After changing the prefix, update the clients that call the old URLs. `useResource()` and `<KnitModelForm>` pick up the new prefix by themselves.

## See also

- [Resources: Endpoints](../resources.md#endpoints)
- [All error codes](index.md)
