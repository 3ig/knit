# Getting started

Install Knit, create your first app, and see it in the admin in a few minutes.

## Requirements

- Node.js 22+ (developed on Node 26)
- pnpm 10+ (developed on pnpm 12)

## Quick start

```bash
pnpm dlx giget@latest gh:3ig/knit my-app   # or: git clone https://github.com/3ig/knit.git my-app
cd my-app
pnpm install                               # ~5 s; also generates types for every layer
pnpm dev
```

1. The terminal prints `Knit admin → http://localhost:3000/admin`.
2. Open it. Knit has already applied pending migrations (in development, `pnpm dev` does this automatically).
3. Create your admin account in the **first-run wizard**. You're signed in straight away. The wizard turns itself off for good once an admin exists, and it is disabled in production by default.

Prefer the terminal? `pnpm manage createsuperuser` does the same thing. To check that everything is wired up, run `pnpm check`.

> **One process at a time.** PGlite is an embedded, single-process database. Stop `pnpm dev` before running `pnpm manage …` commands that touch the database. Knit holds a lock file and tells you if you forget.

## Project layout

```
knit/
├── apps/web/                  # Your project (the "site"); extends core + your layers
│   ├── app/                   # Nuxt 4 app directory (pages, components, app.vue)
│   ├── server/database/migrations/   # Generated SQL migrations (commit these)
│   └── .data/pglite/          # Local database (gitignored)
├── layers/                    # Your apps; one Nuxt layer each
│   └── example-blog/
│       ├── nuxt.config.ts
│       ├── admin.ts           # Admin registrations
│       └── server/
│           ├── database/schema.ts   # Models
│           └── api/blog/posts.get.ts
├── packages/core/             # @framework/core: kernel, auth, admin (a Nuxt layer)
└── packages/cli/              # @framework/cli: the `manage` command
```

## Your first app

```bash
pnpm manage startapp shop
```

This creates `layers/shop/` with a starter model and admin registration. It also adds the layer to `extends` in `apps/web/nuxt.config.ts` and runs `pnpm install`. Pass `--no-install` to skip both steps.

## 1. Define models: `layers/shop/server/database/schema.ts`

```ts
import { relations } from 'drizzle-orm'
import { boolean, integer, numeric, pgTable, serial, text, timestamp, varchar } from 'drizzle-orm/pg-core'
import { user } from '@framework/core/schema'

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
```

**Conventions:**
- Prefix table names with the app label (`shop_product`), like Django's `<app>_<model>`. The prefix becomes the model's group in the admin sidebar.
- Use explicit `snake_case` column names.
- To reference another app's table, import it, e.g. `user` from `@framework/core/schema`.

## 2. Migrate

```bash
pnpm manage makemigrations --name add_products
pnpm manage migrate          # optional in development: `pnpm dev` applies pending migrations at startup
```

## 3. Register it in the admin: `layers/shop/admin.ts`

```ts
import { registerAdminModel } from '@framework/core/admin'
import { product } from './server/database/schema'

registerAdminModel(product, {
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
    with: { createdBy: true },     // requires a `relations()` definition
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
