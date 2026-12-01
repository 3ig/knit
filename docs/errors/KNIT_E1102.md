# KNIT_E1102: Two layers use the same app label

Two layers in the app's `extends` have the same app label.

## What you see

```text
[knit] App label "shop" is used by layers "shop" and "shop-orders". Give one of them another label with `knit: { app: '…' }` in its nuxt.config.ts.
```

## Why

An app label names a layer's tables, its permissions (`shop.change_product`) and its admin group. If two layers shared one, their permissions and admin sections would merge, and their tables could clash. So Knit stops when it discovers the layers, at `pnpm dev`, in `pnpm build` and in every `pnpm manage` command.

The label is `knit: { app: '…' }` in the layer's `nuxt.config.ts`, or the layer name in snake_case. Two layers usually end up with the same one when a layer was copied (its `nuxt.config.ts` still has the old `knit.app`), or when two names convert to the same snake_case (`shop-orders` and `shop_orders`).

## How to fix it

Give one of the layers its own label:

```ts [layers/shop-orders/nuxt.config.ts]
export default defineNuxtConfig({
  knit: {
    app: 'orders',
  },
})
```

Then rename that layer's tables to the new prefix (`orders_<model>`), since table names must start with the label ([KNIT_E1105](KNIT_E1105.md)), and create a migration:

```bash
pnpm manage makemigrations
pnpm manage check
```

If one of the layers is a leftover copy, remove it from `extends` in `apps/web/nuxt.config.ts` instead.

## See also

- [Layers are apps](../architecture.md#layers-are-apps)
- [All error codes](index.md)
