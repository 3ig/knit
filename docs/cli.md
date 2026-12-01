# `manage` CLI

Every `pnpm manage` command (Django's `manage.py`), seeds and custom per-app commands.

## Scripts

```bash
pnpm dev          # dev server for apps/web (applies migrations, prints the admin URL)
pnpm build        # production build
pnpm typecheck    # typecheck every package (and the tests)
pnpm test         # unit + e2e tests
pnpm check        # project health check
pnpm manage …     # management commands
```

| Command | Description |
| --- | --- |
| `pnpm manage startapp <name> [--no-install]` | Scaffold a new layer and add it to `extends` |
| `pnpm manage makemigrations [--name <n>] [--empty]` | Compare all layer schemas with existing migrations and write new SQL (drizzle-kit generate). Refuses schemas the server would reject |
| `pnpm manage makemigrations --check` | Write nothing; exit 1 if the schema has changes without a migration. Put it in CI |
| `pnpm manage makemigrations --dry-run` | Write nothing; print the SQL that would be generated |
| `pnpm manage migrate` | Apply pending migrations in one transaction (locked on Postgres, so it can't race a starting server). With PGlite and `pnpm dev` running, the dev server applies them |
| `pnpm manage migrate --plan` | List pending migrations and their statements; apply nothing |
| `pnpm manage showmigrations` | List migrations: `[X]` applied, `[ ]` pending (works while `pnpm dev` runs) |
| `pnpm manage removemigration [name] [--force]` | Delete the newest migration (SQL, snapshot, journal entry) if it isn't applied: the undo for `makemigrations`. Migrations only go forward once applied |
| `pnpm manage createsuperuser [--email] [--name] [--noinput]` | Create an admin user. With `--noinput`, the password comes from `FRAMEWORK_SUPERUSER_PASSWORD` |
| `pnpm manage changepassword <email> [--noinput]` | Set a user's password and sign them out everywhere. With `--noinput`, the password comes from `FRAMEWORK_NEW_PASSWORD` |
| `pnpm manage sendtestemail <to>[,<to>…] [--mailer]` | Send a test email through the configured mailer |
| `pnpm manage shell` | A REPL with `db`, every table and the Drizzle operators preloaded. Top-level `await` works |
| `pnpm manage test [--unit\|--e2e\|--watch] [vitest args]` (or `pnpm test`) | Run the test suite with Vitest |
| `pnpm manage sqlmigrate <name>` | Print a migration's SQL (`0000_initial` or just `0000`) |
| `pnpm manage shell` | A REPL with `db`, every table, the Drizzle operators and `useModel` / `signals` / `ValidationError` preloaded. Top-level `await` works |
| `pnpm manage dbshell [-c <sql>]` | SQL shell for the project database (PGlite or Postgres): `\dt`, `\d <table>`, `\q` |
| `pnpm manage dumpdata [table…] [-o file] [--indent n]` | Dump rows as a Django-style fixture `[{ model, pk, fields }]`. Select by layer (`example-blog`), SQL name (`blog_post`) or export name (`post`); default: everything |
| `pnpm manage loaddata <file…>` | Load fixtures: upsert by primary key, tables in foreign-key order, one transaction, sequences reset. Signals and validation are skipped (like Django's raw save) |
| `pnpm manage flush [--noinput]` | Delete all rows from every table (`TRUNCATE … RESTART IDENTITY CASCADE`). Keeps the schema and migration history |
| `pnpm manage seed [layer…]` | Run each layer's `server/database/seed.ts`, in layer order |
| `pnpm manage inspectdb <layer> [--out dir]` | Introspect the database into Drizzle code (drizzle-kit pull), written to `<layer>/.inspectdb/` for you to review and move into `schema.ts` |
| `pnpm manage <custom>` | Commands from every layer's `commands/*.ts` (see below). They show up in `pnpm manage --help` |
| `pnpm manage describe [--json]` | The whole project: apps and labels, models (columns, foreign keys, relations), admin, resources and permissions, tasks, channels, pages, API routes, commands, migrations. `--json` for tools and agents (use `pnpm -s` to keep pnpm's banner out) |
| `pnpm -s manage mcp` | MCP server (stdio) for coding agents: `knit_describe`, `knit_model`, `knit_check`, `knit_migrations`, `knit_pending_migration_sql`, `knit_sqlmigrate`, `knit_docs`. See [Working with AI agents](ai-agents.md) |
| `pnpm manage check` (or `pnpm check`) | Health check (`--json` for tools): Node version, layers (and folders in `layers/` missing from `extends`), schema clashes and app prefixes, admin field names (with "did you mean"), `app.vue`, secret, pending migrations, admin user |
| `pnpm manage check --deploy` | Adds production checks: secret, HTTPS URL, CSP/CSRF/HSTS, setup wizard, auto-migrate, mail, tasks, storage |
| `pnpm manage worker [--concurrency n] [--burst] [--no-schedule]` | Process the database task queue and run scheduled tasks |
| `pnpm manage runtask [name] [--payload json] [--enqueue]` | Run a task now (or queue it). Without a name, it lists the tasks |
| `pnpm manage clearcache` | Empty the fs or redis cache |

Errors print as one readable line. Set `DEBUG=1` to see the stack trace. The CLI loads `apps/web/.env` just like `pnpm dev` does.

```text
$ pnpm manage shell
knit> await db.query.post.findMany({ with: { category: true }, limit: 3 })
knit> await db.select().from(user).where(eq(user.role, 'admin'))
```

When piping output (e.g. `dumpdata`), use `pnpm -s manage …` or `--output`, so pnpm's own banner stays out of the file.

## Seeds

A layer can ship demo or reference data in `server/database/seed.ts`. Make it idempotent:

```ts
import { defineSeed } from '@knit-framework/core/commands'
import { useModel } from '@knit-framework/core/models'
import { category } from './schema'

export default defineSeed(async ({ db, project, layer }) => {
  const categories = useModel(category, { db })
  if (!(await categories.exists({ slug: 'news' }))) await categories.create({ name: 'News', slug: 'news' })
})
```

## Custom management commands

Every `<layer>/commands/<name>.ts` becomes `pnpm manage <name>` (Django: `management/commands`). `startapp`
scaffolds one, and `layers/example-blog/commands/publishpost.ts` is a working example.

```ts
// layers/shop/commands/restock.ts → pnpm manage restock mug
import { defineManageCommand } from '@knit-framework/core/commands'
import { useModel } from '@knit-framework/core/models'
import { product } from '../server/database/schema'

export default defineManageCommand({
  meta: { description: 'Put a product back in stock' },
  args: {                                         // citty argument definitions
    slug: { type: 'positional', required: true },
  },
  async run({ args, db, schema, project }) {      // the database is opened and closed for you
    const products = useModel(product, { db })
    const item = await products.get({ slug: args.slug })
    await products.update(item.id, { inStock: true })
  },
})
```

The command name is the file name. Built-in names can't be overridden. When two layers define the same name, the first
layer in INSTALLED_APPS order (core, feature layers, the app) wins. Files starting with `_` are ignored.

Migrations for the whole project live in one folder, `apps/web/server/database/migrations`, because tables in one layer reference tables in another. Commit them.

## See also

- [Models & data](models.md)
- [Testing](testing.md)
- [Deployment](deployment.md)
