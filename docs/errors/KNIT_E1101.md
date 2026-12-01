# KNIT_E1101: An app label is not valid

A layer's app label has characters Knit can't use in table names and permission names.

## What you see

```text
[knit] Layer "shop-v2" has an invalid app label "shop-v2": use lowercase letters, digits and _ (e.g. `knit: { app: 'shop' }` in the layer's nuxt.config.ts).
```

## Why

Every layer with a `server/database/schema.ts` is an app, and its app label names its tables (`shop_product`), its permissions (`shop.change_product`) and its admin group. A label must be lowercase letters, digits and `_`, start with a letter and not end with `_`.

The label comes from `knit: { app: '…' }` in the layer's `nuxt.config.ts`. Without it, Knit derives one from the layer name in snake_case (`example-blog` becomes `example_blog`), which is always valid. So this error almost always means a hand-written `knit.app` value, such as `'Shop'`, `'shop-v2'` or `'2shop'`.

## How to fix it

Set a valid label in the layer's `nuxt.config.ts`:

```ts [layers/shop/nuxt.config.ts]
export default defineNuxtConfig({
  knit: {
    app: 'shop', // lowercase letters, digits and _
  },
})
```

Or remove the `knit.app` line to use the layer name.

Changing a label changes the expected table prefix too: the layer's tables must be named `<label>_<model>` (see [KNIT_E1105](KNIT_E1105.md)). Then check the project:

```bash
pnpm manage check
```

## See also

- [Layers are apps](../architecture.md#layers-are-apps)
- [Getting started: your first app](../getting-started.md#your-first-app)
- [All error codes](index.md)
