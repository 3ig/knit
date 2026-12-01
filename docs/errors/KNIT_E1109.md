# KNIT_E1109: A layer folder is not in the app's extends

A folder in `layers/` looks like a layer, but the app doesn't extend it, so Nuxt and Knit ignore it.

## What you see

A warning from `pnpm manage check`:

```text
layers/shop is not in the app's extends
  → Add '../../layers/shop' to extends in apps/web/nuxt.config.ts, or delete the folder.
```

## Why

`check` lists every folder in the layers folder (`"knit".layersDir`, default `layers`) that has a `nuxt.config.ts`, and compares them with the layers the app actually extends. A layer that isn't in `extends` is never loaded: its pages, API routes, models, admin registrations and migrations don't exist as far as the app is concerned.

This usually happens after `pnpm manage startapp shop --no-install`, after copying a layer from another project, or after removing a layer from `extends` but not from disk.

## How to fix it

Add the layer to `extends` in the app's `nuxt.config.ts`, using the path from the hint:

```ts [apps/web/nuxt.config.ts]
export default defineNuxtConfig({
  extends: ['@knit-framework/core', '../../layers/shop'],
})
```

Then install (each layer runs `nuxt prepare` on install), create a migration for its tables and check again:

```bash
pnpm install
pnpm manage makemigrations
pnpm manage check
```

If you don't need the layer, delete its folder instead.

## See also

- [`manage` CLI: what startapp writes](../cli.md#what-startapp-writes)
- [All error codes](index.md)
