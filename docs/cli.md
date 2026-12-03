# `manage` CLI

Every `pnpm manage` command, seeds and custom per-app commands.

## Scripts

```bash
pnpm dev          # dev server for apps/web (applies migrations, prints the admin URL)
pnpm build        # production build
pnpm typecheck    # typecheck every package (and the tests)
pnpm lint         # ESLint across the project (set up by `pnpm create knit`)
pnpm test         # unit + e2e tests
pnpm check        # project health check
pnpm manage …     # management commands (the `knit` command; `pnpm manage --version` prints its version)
```

## Apps and files

| Command | Description |
| --- | --- |
| `pnpm manage startapp <name> [--minimal] [--no-install] [--json]` | Scaffold a new app in `layers/<name>/` and add it to `extends`. See [what it writes](#what-startapp-writes) |
| `pnpm manage generate <kind> <app> <name> [--table <export>] [--resource <slug>] [--json]` (alias `g`) | Add one file to an existing app. See [generate](#generate) |

## Migrations

| Command | Description |
| --- | --- |
| `pnpm manage makemigrations [--name <n>] [--empty]` | Compare all layer schemas with existing migrations and write new SQL (drizzle-kit generate). Refuses schemas the server would reject |
| `pnpm manage makemigrations --check` | Write nothing; exit 1 if the schema has changes without a migration. Put it in CI |
| `pnpm manage makemigrations --dry-run` | Write nothing; print the SQL that would be generated |
| `pnpm manage migrate` | Apply pending migrations in one transaction (locked on Postgres, so it can't race a starting server). With PGlite and `pnpm dev` running, the dev server applies them |
| `pnpm manage migrate --plan` | List pending migrations and their statements; apply nothing |
| `pnpm manage showmigrations` | List migrations: `[X]` applied, `[ ]` pending (works while `pnpm dev` runs) |
| `pnpm manage sqlmigrate <name>` | Print a migration's SQL (`0000_initial` or just `0000`) |
| `pnpm manage removemigration [name] [--force]` | Delete the newest migration (SQL, snapshot, journal entry) if it isn't applied: the undo for `makemigrations`. Migrations only go forward once applied |
| `pnpm manage inspectdb <layer> [--out dir]` | Introspect the database into Drizzle code (drizzle-kit pull), written to `<layer>/.inspectdb/` for you to review and move into `schema.ts` |

**Two branches, two migrations.** A migration counts as applied when it is recorded itself, not when a newer one is. So when a branch whose migration is older is merged after a newer one was applied (to your database or to production), `migrate` still applies it, in journal order, and logs a warning naming it. Read that migration once: it was written against the schema before the newer one, and may need a follow-up (`makemigrations --check` says whether the schema and the migrations still agree). If you had already run its SQL by hand, record it instead of running it twice: `insert into drizzle.__drizzle_migrations (hash, created_at) values ('manual', <when>)`, with the migration's `when` from `showmigrations --json`.

## Data and users

| Command | Description |
| --- | --- |
| `pnpm manage shell` | A REPL with `db`, every table, the Drizzle operators and `useModel` / `signals` / `ValidationError` preloaded. Top-level `await` works |
| `pnpm manage dbshell [-c <sql>]` | SQL shell for the project database (PGlite or Postgres): `\dt`, `\d <table>`, `\q` |
| `pnpm manage seed [layer…]` | Run each layer's `server/database/seed.ts`, in layer order |
| `pnpm manage dumpdata [table…] [-o file] [--indent n]` | Dump rows as a JSON fixture `[{ model, pk, fields }]`. Select by layer (`example-blog`), SQL name (`blog_post`) or export name (`post`); default: everything |
| `pnpm manage loaddata <file…>` | Load fixtures: upsert by primary key, tables in foreign-key order, one transaction, sequences reset. Signals and validation are skipped: rows are written as they are in the file |
| `pnpm manage flush [--no-input]` | Delete all rows from every table (`TRUNCATE … RESTART IDENTITY CASCADE`), after asking. Keeps the schema and migration history |
| `pnpm manage createsuperuser [--email] [--name] [--no-input]` | Create an admin user. With `--no-input`, the password comes from `KNIT_SUPERUSER_PASSWORD` |
| `pnpm manage createtoken <email> [--name] [--expires <days>] [--permission a,b]` | Create an [API token](api-tokens.md) for a user and print it once on stdout. `--permission` narrows it to some of the user's permissions |
| `pnpm manage changepassword <email> [--no-input]` | Set a user's password and sign them out everywhere. With `--no-input`, the password comes from `KNIT_NEW_PASSWORD` |
| `pnpm manage sendtestemail <to>[,<to>…] [--mailer]` | Send a test email through the configured mailer |

## Inspecting the project

| Command | Description |
| --- | --- |
| `pnpm manage check` (or `pnpm check`) | Health check: Node version, layers (and folders in `layers/` missing from `extends`), schema clashes and app prefixes, admin field names (with "did you mean"), Knit package versions, names left over from before 0.4, `app.vue`, every setting (see [Configuration](configuration.md)), secret, pending migrations, admin user. Problems carry an [error code](errors/index.md) |
| `pnpm manage check --deploy` | Adds production checks: secret, HTTPS URL, CSP/CSRF/HSTS, setup wizard, auto-migrate, mail, tasks, storage; variables that set nothing become errors |
| `pnpm manage upgrade [version] [--dry-run] [--from <version>]` | Upgrade Knit in one reviewable diff: bumps `@knit-framework/*`, runs the codemods for the breaking changes since your version, replaces the template files Knit owns (skills, `llms.txt`, `CLAUDE.md`, MCP configs) and saves the new copies of files you usually edit (`AGENTS.md`, CI, Docker) in `.knit/upgrade/<version>/` to compare, generates the migration for Knit's tables, and lists what's left to do by hand. Needs a clean git tree (`--force` to skip). See [Upgrading](upgrading.md) |
| `pnpm manage doctor` | When something doesn't work: checks the machine and the environment, then runs everything `check` does. Node against Knit's and Nuxt's supported versions, pnpm against `packageManager`, `node_modules` against the lockfile, one copy of `drizzle-orm`, stale generated types in `.nuxt`, `.env` files (a root `.env` is ignored; misspelt variables), the embedded database's lock and dev-server files, whether `DATABASE_URL` answers, the dev server port, uncommitted migrations. `--json` for agents; paste the output into an issue |
| `pnpm manage describe [--section <name>] [--no-migrations]` | The whole project: apps and labels, models (columns, foreign keys, relations), admin, resources and permissions, tasks, channels, routes, commands, migrations. Sections: `apps`, `models`, `admin`, `resources`, `tasks`, `channels`, `routes`, `commands`, `migrations`, `settings`, `warnings` |
| `pnpm manage routes [--kind pages\|api\|resources]` | Pages, server API routes and every resource endpoint with its permission |
| `pnpm manage openapi [-o <file>]` | The OpenAPI 3.1 document of the project's resources, without a running server |
| `pnpm -s manage mcp [--allow-writes]` | MCP server (stdio) for coding agents. See [Working with AI agents](ai-agents.md) |

With `pnpm dev` running, the Knit tab in Nuxt DevTools shows much of this in the browser (models with row counts, routes, tasks with a **Run now** button, sent mail, live channel subscriptions, errors, pending migrations with an **Apply** button). See [Knit in Nuxt DevTools](devtools.md).

## Tasks, cache, tests

| Command | Description |
| --- | --- |
| `pnpm manage worker [--concurrency n] [--burst] [--no-schedule]` | Process the database task queue and run scheduled tasks |
| `pnpm manage runtask [name] [--payload json] [--enqueue]` | Run a task now (or queue it). Without a name, it lists the tasks |
| `pnpm manage clearcache` | Empty the fs or redis cache |
| `pnpm manage test [--unit\|--e2e\|--watch] [vitest args]` (or `pnpm test`) | Run the test suite with Vitest |
| `pnpm manage <custom>` | Commands from every layer's `commands/*.ts` (see below). They show up in `pnpm manage --help` |

Errors print as one readable line. Set `DEBUG=1` to see the stack trace. The CLI loads `apps/web/.env` just like `pnpm dev` does.

```text
$ pnpm manage shell
knit> await db.query.post.findMany({ with: { category: true }, limit: 3 })
knit> await db.select().from(user).where(eq(user.role, 'admin'))
```

When piping output (e.g. `dumpdata`), use `pnpm -s manage …` or `--output`, so pnpm's own banner stays out of the file.

## What `startapp` writes

`pnpm manage startapp shop` creates a working app in `layers/shop/`:

| File | What it is |
| --- | --- |
| `package.json`, `nuxt.config.ts`, `tsconfig.json` | The layer, with its app label (`knit: { app: 'shop' }`) |
| `server/database/schema.ts` | A starter model, `shopItem` (table `shop_item`) |
| `admin.ts` | Its admin screen |
| `server/resources/shop-items.ts` | A REST API for it: public reads, writes for users with the model's permissions |
| `app/pages/shop/index.vue` | A page that lists items through that API |
| `server/database/seed.ts` | Demo rows for `pnpm manage seed` |
| `commands/shop-stats.ts` | A custom command, `pnpm manage shop-stats` |
| `test/shop.test.ts` | A test with a test database and a factory |
| `i18n/locales/en.json` | Model names for the admin |
| `README.md` | What's in the app and the commands to run |

`--minimal` writes only the config, schema, admin and command. `--no-install` skips adding the app to `extends` and `pnpm install`. Afterwards, run `pnpm manage makemigrations --name shop_initial` and `pnpm manage migrate`; the generated test passes once that migration exists.

## `generate`

`pnpm manage generate <kind> <app> <name>` adds one file to an existing app and never overwrites.

| Kind | Example | Writes |
| --- | --- | --- |
| `resource` | `pnpm manage generate resource shop orders --table shopOrder` | `server/resources/orders.ts`: a REST API for that model |
| `task` | `pnpm manage generate task shop cleanup` | `server/tasks/cleanup.ts`: task `shop.cleanup` |
| `channel` | `pnpm manage generate channel shop updates` | `server/channels/updates.ts`: channel `shop:updates`, signed-in users only |
| `command` | `pnpm manage generate command shop shop-report` | `commands/shop-report.ts`: `pnpm manage shop-report` |
| `test` | `pnpm manage generate test shop orders --table shopOrder` | `test/orders.test.ts` |
| `page` | `pnpm manage generate page shop orders --table shopOrder` | `app/pages/shop/orders.vue`: lists the model through its resource (`--resource <slug>` picks one). Without `--table`, a plain page |
| `policy` | `pnpm manage generate policy shop shopOrder` | Adds a [row-level policy](permissions.md) for the model to `server/database/schema.ts` (the one kind that edits a file instead of creating one). With a column that points at the users table, owners change and delete their own rows and new rows get their creator as owner; otherwise every rule starts commented out. Refuses a model that already has a policy |

Names are lowercase letters, digits and single hyphens, starting with a letter. `--table` takes the model's export name in the app's `schema.ts`; for `resource` and `test` it defaults to the app's only model. A wrong name or table fails with the valid choices.

## Output for scripts and agents

Add `--json` and a command prints exactly one JSON document on stdout; anything for humans goes to stderr. Run it as `pnpm -s manage …` so pnpm's banner stays out. Commands exit 0 on success and 1 on failure.

| Command | Output |
| --- | --- |
| `describe --json [--section <name>]` | The project document, or `{ <section>: … }`. `format` changes only on breaking changes |
| `routes --json [--kind <kind>]` | `{ pages, api, resources }`, or only the chosen key |
| `openapi` | The OpenAPI 3.1 document (always JSON) |
| `check --json` | `{ results: [{ level, message, hint }], errors, warnings }`; exits 1 when there are errors |
| `showmigrations --json` | `{ migrations: [{ name, when, applied }], via }`, `via` is `database` or `dev server` |
| `migrate --json` | `{ applied: [name], via }` |
| `migrate --plan --json` | `{ pending: [{ name, statements }], via }` |
| `makemigrations --json` | `{ created, sql }`; `created` is the new file (relative to the repository root) or `null` |
| `makemigrations --check --json` | `{ changes, sql? }`; exits 1 when there are changes |
| `makemigrations --dry-run --json` | `{ changes, files: [{ file, sql }] }` |
| `sqlmigrate <name> --json` | `{ name, statements }` |
| `removemigration --json` | `{ removed, files }`; `removed` is `null` when there are no migrations |
| `startapp <name> --json` | `{ app, path, files, installed }` |
| `generate … --json` | `{ kind, app, files }` |
| `seed --json` | `{ seeded: [layer] }` |
| `loaddata <file…> --json` | `{ objects, tables, fixtures }` |
| `runtask --json` | Without a name: the task list. With a name: the outcome; with `--enqueue`: `{ name, id, enqueued }` |
| `flush --json`, `createsuperuser --json` | The result as one object. Both need `--no-input` |

**No terminal?** Commands that would ask a question (`flush`, `createsuperuser`, `changepassword`) fail with a message instead of waiting when there is no terminal, for example in CI or under a coding agent. Pass `--no-input` (or `--yes`; `--noinput` still works) and provide passwords through `KNIT_SUPERUSER_PASSWORD` / `KNIT_NEW_PASSWORD`. `makemigrations` fails the same way when drizzle-kit needs to ask whether something was renamed: split the change in two steps.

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

Every `<layer>/commands/<name>.ts` becomes `pnpm manage <name>`. `startapp` and `pnpm manage generate command <app> <name>`
scaffold one, and `layers/example-blog/commands/publishpost.ts` is a working example.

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
layer in `extends` order (core, feature layers, the app) wins. Files starting with `_` are ignored.

Migrations for the whole project live in one folder, `apps/web/server/database/migrations`, because tables in one layer reference tables in another. Commit them.

## See also

- [Models & data](models.md)
- [Testing](testing.md)
- [Deployment](deployment/index.md)
