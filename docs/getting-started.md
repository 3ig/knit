# Getting started

Install Knit, create your first app, and see it in the admin in a few minutes.

## Requirements

- Node.js 22+ (developed on Node 26)
- pnpm 10+ (developed on pnpm 12)

## Quick start

```bash
pnpm create knit my-app    # or: npm create knit@latest my-app
cd my-app
pnpm dev
```

`create-knit` asks whether to include the example apps (a blog with comments and a SPA dashboard: good for learning, easy to remove later). Skip the question with `--examples` or `--no-examples`. It then runs `pnpm install` and writes the initial migration (`--no-install` skips both).

1. The terminal prints `Knit admin → http://localhost:3000/admin`.
2. Open it. Knit has already applied pending migrations (in development, `pnpm dev` does this automatically).
3. Create your admin account in the **first-run wizard**. You're signed in straight away. The wizard turns itself off for good once an admin exists, and it is disabled in production by default.

Prefer the terminal? `pnpm manage createsuperuser` does the same thing. To check that everything is wired up, run `pnpm check`.

> **One process at a time.** PGlite is an embedded, single-process database, and `pnpm dev` holds it. Migration commands (`migrate`, `showmigrations`, `removemigration`, `check`) work anyway: they ask the running dev server. Other commands that touch the database (`shell`, `createsuperuser`, `loaddata`…) need `pnpm dev` stopped; Knit tells you if you forget.

## Project layout

```
my-app/
├── apps/web/                  # Your project (the "site"); extends @knit-framework/core + your layers
│   ├── app/                   # Nuxt 4 app directory (pages, components, app.vue)
│   ├── nuxt.config.ts         # extends: ['@knit-framework/core', '../../layers/…'] (INSTALLED_APPS)
│   ├── server/database/migrations/   # Generated SQL migrations (commit these)
│   └── .data/pglite/          # Local database (gitignored)
├── layers/                    # Your apps; one Nuxt layer each
│   └── example-blog/          # (with --examples)
│       ├── nuxt.config.ts
│       ├── admin.ts           # Admin registrations
│       └── server/
│           ├── database/schema.ts   # Models
│           └── api/blog/posts.get.ts
├── AGENTS.md, .mcp.json       # For coding agents (see Working with AI agents)
└── package.json               # @knit-framework/cli: `pnpm manage …` runs the `knit` command
```

Knit itself lives in `node_modules`: `@knit-framework/core` (a Nuxt layer: kernel, auth, admin, guides in `docs/`) and `@knit-framework/cli` (the `knit` command). Override any of its pages, components or translations by defining one with the same name in your project.

## Your first app

```bash
pnpm manage startapp shop
```

This creates `layers/shop/` with a starter model and admin registration. It also adds the layer to `extends` in `apps/web/nuxt.config.ts` and runs `pnpm install`. Pass `--no-install` to skip both steps.

## 1. Define models: `layers/shop/server/database/schema.ts`

`startapp` gave you a starter model, `shopItem`. Replace the file with your own models:

```ts
import { relations } from 'drizzle-orm'
import { boolean, numeric, pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'
import { user } from '@knit-framework/core/schema'

export const product = pgTable('shop_product', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  slug: varchar('slug', { length: 220 }).notNull().unique(),
  description: text('description'),
  price: numeric('price', { precision: 10, scale: 2 }).notNull(),
  inStock: boolean('in_stock').notNull().default(true),
  createdById: text('created_by_id').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

// Relations power relational queries: `query.product.findMany({ with: { createdBy: true } })`.
export const productRelations = relations(product, ({ one }) => ({
  createdBy: one(user, { fields: [product.createdById], references: [user.id] }),
}))
```

The starter command `layers/shop/commands/shop-stats.ts` imports `shopItem`: point it at `product` or delete it. (If you forget, `pnpm manage` lists it as "failed to load" and keeps working.)

**Conventions:**
- Prefix table names with the app label (`shop_product`), like Django's `<app>_<model>`. The label is the layer name in snake_case (`shop`), or `knit: { app: 'shop' }` in the layer's `nuxt.config.ts`. It names the model's permissions (`shop.change_product`) and its admin group, so Knit stops with a clear error if a table lacks it.
- Use explicit `snake_case` column names.
- To reference another app's table, import it, e.g. `user` from `@knit-framework/core/schema`.

## 2. Migrate

```bash
pnpm manage makemigrations --name add_products
pnpm manage migrate          # optional in development: `pnpm dev` applies pending migrations at startup
```

## 3. Register it in the admin: `layers/shop/admin.ts`

```ts
import { registerAdminModel } from '@knit-framework/core/admin'
import { product } from './server/database/schema'

registerAdminModel(product, {
  group: 'Shop',
  label: 'Product',
  icon: 'i-lucide-package',
  listDisplay: ['name', 'price', 'inStock', 'createdAt'],
  searchFields: ['name', 'slug', 'description'],
  ordering: ['-createdAt'],
  prepopulatedFields: { slug: 'name' },
  readonlyFields: ['createdAt'],
  help: { price: 'Gross price in EUR.' },
})
```

Restart `pnpm dev` after adding a **new** `admin.ts` file. Admin files are found when the server starts.

## 4. Query it: `layers/shop/server/api/products.get.ts`

```ts
import { eq } from 'drizzle-orm'

export default defineEventHandler(async () => {
  return useDB().query.product.findMany({
    where: eq(tables.product.inStock, true),
    with: { createdBy: true },     // the `productRelations` from step 1
  })
})
```

`useDB()` and `tables` are auto-imported, and both are typed with every layer's schema.

## Next steps

Writes should go through the model service so validators, `clean()` and signals run: see [Models & data](models.md#model-service).

## See also

- [Models & data](models.md)
- [Admin](admin.md)
- [`manage` CLI](cli.md)
