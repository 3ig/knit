---
name: knit-add-api
description: Expose a Knit model as a public REST API with permissions (defineResource) and build forms or pages on it (useResource, KnitModelForm). Use when asked for an API endpoint, a public form, a CRUD page, or "let users create/edit X" in a Knit project.
---

# Add a public API (resource) and forms

1. **Look first.**
   - `knit_describe` with `section: "resources"` lists the existing APIs and their permission rules.
   - `knit_model` with the table describes its fields.
2. **Create `layers/<app>/server/resources/<name>.ts`** and *export* the resource:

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
3. **Restart `pnpm dev`** (new resource files are discovered at start).
4. **Try it.**
   - `GET /api/r/products` returns `{ items, total, page, perPage, pages }`.
   - `/api/r/docs` and `/api/r/openapi.json` document it.
   - With curl, cookie-carrying writes need no `Origin` header, or the server's own (CSRF guard).
5. **UI:** `useResource<typeof product>('products').list({ … })` gives typed lists. `<KnitModelForm resource="products" :fields="['name', 'price']" @saved="refresh" />` gives a form with validation errors per field.
6. **Verify.**
   - `knit_check` / `pnpm -s manage check --json` and `pnpm typecheck`.
   - An e2e test with `createTestClient` from `@knit-framework/core/testing` covering one allowed and one denied write.

Guide: `knit_docs` topic `resources` (or `docs/resources.md`).
