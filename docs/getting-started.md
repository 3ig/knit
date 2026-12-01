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

`create-knit` asks whether to include the example apps (a blog with comments and a SPA dashboard: good for learning, easy to remove later). Skip the question with `--examples` or `--no-examples`. It then runs `pnpm install`, writes the initial migration and makes the first git commit (`--no-install` skips the first two, `--no-git` the last).

The project comes ready to work in: a CI workflow (typecheck, checks, tests, build), ESLint (`pnpm lint`), editor settings, Renovate config, an end-to-end smoke test, and `AGENTS.md` plus MCP configuration for coding agents.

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
│   ├── nuxt.config.ts         # extends: ['@knit-framework/core', '../../layers/…'] (the list of apps)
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
├── .github/workflows/ci.yml   # Typecheck, checks, tests and build on every push
├── eslint.config.mjs, vitest.config.ts
└── package.json               # @knit-framework/cli: `pnpm manage …` runs the `knit` command
```

Knit itself lives in `node_modules`: `@knit-framework/core` (a Nuxt layer: kernel, auth, admin, guides in `docs/`) and `@knit-framework/cli` (the `knit` command). Override any of its pages, components or translations by defining one with the same name in your project.

## Your first app

```bash
pnpm manage startapp shop
pnpm manage makemigrations --name shop_initial
pnpm manage migrate
```

`startapp` creates `layers/shop/`, adds it to `extends` in `apps/web/nuxt.config.ts` and runs `pnpm install`. A running `pnpm dev` restarts itself when `extends` changes and picks the app up. You get a small working app around a starter model, `shopItem`:

| File | What you get |
| --- | --- |
| `server/database/schema.ts` | The model (table `shop_item`) |
| `admin.ts` | **Shop → Items** in the admin |
| `server/resources/shop-items.ts` | A REST API at `/api/r/shop-items` |
| `app/pages/shop/index.vue` | A page at `/shop` that lists items |
| `server/database/seed.ts` | Demo rows: `pnpm manage seed` |
| `commands/shop-stats.ts` | A command: `pnpm manage shop-stats` |
| `test/shop.test.ts` | A test: `pnpm manage test --unit` |

(`--minimal` writes only the schema, admin and command. `--no-install` skips `extends` and `pnpm install`.)

Now make it yours. The steps below add a second model next to the starter, so the project keeps working at every step.

## 1. Define a model: `layers/shop/server/database/schema.ts`

Add this below the starter model (merge the imports with the ones already there):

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

**Conventions:**
- Prefix table names with the app label: `<app>_<model>`, e.g. `shop_product`. The label is the layer name in snake_case (`shop`), or `knit: { app: 'shop' }` in the layer's `nuxt.config.ts`. It names the model's permissions (`shop.change_product`) and its admin group, so Knit stops with a clear error if a table lacks it.
- Use explicit `snake_case` column names.
- To reference another app's table, import it, e.g. `user` from `@knit-framework/core/schema`.

## 2. Migrate

```bash
pnpm manage makemigrations --name add_products   # --dry-run shows the SQL first
pnpm manage migrate                              # works while `pnpm dev` runs
```

## 3. Register it in the admin: `layers/shop/admin.ts`

Add a second registration to the file `startapp` wrote:

```ts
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

`pnpm manage check` verifies the field names (and suggests the right one for a typo).

## 4. Give it an API and a page

```bash
pnpm manage generate resource shop products --table product   # → /api/r/products
pnpm manage generate page shop products --table product       # → /shop/products
pnpm manage generate test shop products --table product       # → layers/shop/test/products.test.ts
```

Each command writes one file you can edit. The resource is readable by everyone and writable by users who hold the model's permissions (`shop.add_product`, …); see [Resources & forms](resources.md).

## 5. Query it yourself: `layers/shop/server/api/products.get.ts`

For anything the generated API doesn't cover, write a normal Nuxt server route:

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

## Removing the starter model

Once you have your own models, delete `shopItem` from `schema.ts` together with the files that use it: its registration in `admin.ts`, `server/resources/shop-items.ts`, `app/pages/shop/index.vue`, `server/database/seed.ts`, `commands/shop-stats.ts` and `test/shop.test.ts`. Then run `pnpm manage makemigrations --name remove_starter` and `pnpm manage migrate`. `pnpm typecheck` lists anything you missed.

## Next steps

Writes should go through the model service so validators, `clean()` and signals run: see [Models & data](models.md#model-service). Before you push, run what CI runs: `pnpm typecheck`, `pnpm lint`, `pnpm check` and `pnpm test`.

## See also

- [Models & data](models.md)
- [Admin](admin.md)
- [`manage` CLI](cli.md)
