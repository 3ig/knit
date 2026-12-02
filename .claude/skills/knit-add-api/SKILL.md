---
name: knit-add-api
description: Expose a Knit model as a public REST API with permissions (defineResource), add custom JSON endpoints with validated input (defineEndpoint), and build forms or pages on them (useResource, KnitModelForm). Use when asked for an API endpoint, a public form, a CRUD page, an action route ("publish", "import", "checkout"), or "let users create/edit X" in a Knit project.
---

# Add a public API (resource) and forms

1. **Look first.**
   - `knit_describe` with `section: "resources"` lists the existing APIs and their permission rules.
   - `knit_model` with the table describes its fields.
2. **Generate the file, then edit it.** `pnpm manage generate resource <app> <name> --table <export>` writes `layers/<app>/server/resources/<name>.ts` with explicit fields and safe permissions (public reads, model permissions for writes). Adjust it to what the task needs, for example:

   ```ts
   import { defineResource, isOwner } from '@knit-framework/core/resources'
   import { product } from '../database/schema'

   export default defineResource(product, {
     slug: 'products',
     fields: ['id', 'name', 'price', 'createdById', 'createdAt'],   // always list fields for public APIs
     readonlyFields: ['createdById', 'createdAt'],
     searchFields: ['name'],
     filterFields: ['price'],
     permissions: { list: 'public', retrieve: 'public', create: 'authenticated', update: [isOwner('createdById'), 'shop.change_product'], delete: 'shop.delete_product' },
     beforeCreate: (data, ctx) => ({ ...data, createdById: ctx.user!.id }),   // server-set values go here
   })
   ```

   - Writes are denied unless a rule allows them.
   - `scope(ctx)` limits which rows each user can see.
   - Foreign-key choices need a resource for the *target* table.
3. **No restart needed:** a running `pnpm dev` picks up new resource files by itself.
4. **Try it.**
   - `GET /api/r/products` returns `{ items, total, page, perPage, pages }`.
   - `/api/r/docs` and `/api/r/openapi.json` document it.
   - With curl, cookie-carrying writes need no `Origin` header, or the server's own (CSRF guard).
5. **UI:** `pnpm manage generate page <app> <name> --table <export>` writes a page that lists the rows through the resource. `useResource('products').list({ … })` is typed from the slug (rows, inputs and filter keys). `<KnitModelForm resource="products" :fields="['name', 'price']" @saved="refresh" />` gives a form with validation errors per field.
6. **Verify.**
   - `knit_resource` (or `pnpm -s manage routes --json --kind resources`) shows the endpoints and the permission each one needs.
   - `knit_check` / `pnpm -s manage check --json`, `pnpm typecheck` and `pnpm lint`.
   - An e2e test with `createTestClient` from `@knit-framework/core/testing` covering one allowed and one denied write.

## Not CRUD? A custom endpoint

For an action on one or more tables ("publish this post", "count the words", "import a CSV"), write a route file with `defineEndpoint` instead of a bare `defineEventHandler`:

```ts
// layers/shop/server/api/shop/products/[id]/restock.post.ts
import { defineEndpoint, z } from '@knit-framework/core/endpoints'

export default defineEndpoint({
  summary: 'Restock a product',
  permission: 'shop.change_product',                                   // required
  params: z.object({ id: z.coerce.number().int().positive() }),         // path and query values are strings: z.coerce
  body: z.object({ quantity: z.number().int().positive() }),            // invalid → 422 with data.issues
  response: z.object({ id: z.number(), stock: z.number() }),            // keys it doesn't list are dropped
  handler: async ({ params, body, actor }) => {
    const products = useModel(tables.product).as(actor)                 // applies row-level policies
    const product = await products.get(params.id)
    const saved = await products.update(params.id, { stock: product.stock + body.quantity })
    return { id: saved.id, stock: saved.stock }
  },
})
```

It shows up in `/api/r/openapi.json` and in `pnpm -s manage routes --json --kind api` with its permission. Test one allowed and one denied call with `createTestClient`, or call `runEndpoint()` without a server.

Guides: `knit_docs` topics `resources` and `endpoints` (or `docs/resources.md`, `docs/endpoints.md`).
