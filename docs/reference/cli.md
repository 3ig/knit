# Command line

Every built-in `pnpm manage` command and its options. Run `pnpm manage <command> --help` for the same in a terminal. For concepts and examples, read the [guide](../cli.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## changepassword

Change a user's password and sign them out everywhere.

```bash
pnpm manage changepassword <email>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<email>` | positional |  | Email address of the user |
| `--input` | boolean | `true` | Prompt for missing values |
| `--yes` | boolean |  | Same as --no-input |

## check

Inspect the project for common problems. --deploy adds production checks.

```bash
pnpm manage check
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--deploy` | boolean |  | Also check production settings |
| `--json` | boolean |  | Print JSON: { results: [{ level, message, hint?, code?, docs? }], errors, warnings } (exit code unchanged) |

## clearcache

Empty the configured cache (knit.cache: fs or redis). The memory cache lives in the server process.

```bash
pnpm manage clearcache
```


## createsuperuser

Create a user with the `admin` role (via BetterAuth's admin API).

```bash
pnpm manage createsuperuser
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--email` | string |  | Email address |
| `--name` | string |  | Display name |
| `--input` | boolean | `true` | Prompt for missing values |
| `--yes` | boolean |  | Same as --no-input |
| `--json` | boolean |  | Print the created user as JSON (needs --no-input) |

## createtoken

Create an API token for a user and print it once (for scripts, CI and other servers).

```bash
pnpm manage createtoken <email>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<email>` | positional |  | Email address of the user the token acts as |
| `--name` | string | `CLI` | A label to tell tokens apart |
| `--expires` | string |  | Days until the token expires (default: never, or the site's longest lifetime) |
| `--permission` | string |  | Narrow the token to these permissions, comma-separated (default: everything the user may do) |

## dbshell

Interactive SQL shell for the project database (PGlite or Postgres).

```bash
pnpm manage dbshell
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--command` | string |  | Run this SQL and exit |

## describe

Describe the project: apps, models (columns, relations), admin, resources, tasks, channels, routes, commands, migrations.

```bash
pnpm manage describe
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--json` | boolean |  | Print the full description as JSON (stable format, for agents and tools) |
| `--section` | string |  | Only this part: apps, models, admin, resources, tasks, channels, routes, commands, migrations, settings, warnings |
| `--migrations` | boolean | `true` | Include migration status (default true; --no-migrations skips the database) |

## doctor

Check the machine and the project: Node and pnpm, installed packages, generated types, env files, the database, ports, then everything `check` does. Paste its output into an issue.

```bash
pnpm manage doctor
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--json` | boolean |  | Print JSON: { results: [{ level, message, hint?, code?, docs? }], errors, warnings } |

## dumpdata

Write table rows as a JSON fixture ([{ model, pk, fields }]) that `loaddata` can read.

```bash
pnpm manage dumpdata <tables>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<tables>` | positional |  | Layer names, SQL table names or export names (default: every table) |
| `--output` | string |  | Write to this file instead of stdout |
| `--indent` | string | `2` | JSON indentation (spaces); 0 for compact |

## flush

Delete every row from every table (keeps the schema and migration history).

```bash
pnpm manage flush
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--input` | boolean | `true` | Ask for confirmation |
| `--yes` | boolean |  | Same as --no-input |
| `--json` | boolean |  | Print the result as JSON (needs --no-input) |

## generate

Add one file to an existing app: resource, task, channel, command, test, page, policy.

```bash
pnpm manage generate <kind> <app> <name>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<kind>` | positional |  | What to create: resource \| task \| channel \| command \| test \| page \| policy |
| `<app>` | positional |  | The app (a folder in the layers directory), e.g. `shop` |
| `<name>` | positional |  | File name without extension, e.g. `order-items` (for policy: the model, e.g. `shopItem`) |
| `--table` | string |  | For resource, test, page: the model's export name in the app's schema, e.g. `shopItem` (default: the app's only model) |
| `--resource` | string |  | For page with --table: slug of the resource to read (default: the app's resource for that table) |
| `--organization` | boolean |  | For policy: scope the rows to the active organization (inActiveOrganization + assignOrganization on the model's organizationId column) |
| `--dry-run` | boolean |  | Write nothing; print the file and its contents |
| `--json` | boolean |  | Print `{ kind, app, files }` as JSON (with --dry-run: `{ kind, app, files, contents }`) |

## inspectdb

Introspect the database into Drizzle tables in a layer (drizzle-kit pull).

```bash
pnpm manage inspectdb <layer>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<layer>` | positional |  | Target layer name (e.g. `example-blog`) |
| `--out` | string | `.inspectdb` | Output folder, relative to the layer |

## loaddata

Load JSON fixtures (from dumpdata): upserts by primary key, in foreign-key order, in one transaction.

```bash
pnpm manage loaddata <files>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<files>` | positional |  | Fixture file(s) |
| `--json` | boolean |  | Print JSON: { objects, tables, fixtures } |

## makemigrations

Diff all layer schemas against existing migrations and generate new SQL (drizzle-kit generate).

```bash
pnpm manage makemigrations
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--name` | string |  | Migration name, e.g. `add_post_tags` |
| `--empty` | boolean |  | Create an empty migration for custom SQL |
| `--check` | boolean |  | Write nothing; exit 1 if the schema has changes without a migration (for CI) |
| `--dry-run` | boolean |  | Write nothing; print the SQL that would be generated |
| `--json` | boolean |  | Print JSON: { created, sql }; --check: { changes, sql? }; --dry-run: { changes, files: [{ file, sql }] } |

## mcp

Run a Model Context Protocol server (stdio) that describes this project to coding agents.

```bash
pnpm manage mcp
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--allow-writes` | boolean |  | Also offer tools that change the project: knit_makemigrations, knit_migrate, knit_generate, knit_startapp |

## migrate

Apply pending migrations (one transaction; locked on Postgres; through `pnpm dev` when it holds PGlite).

```bash
pnpm manage migrate
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--plan` | boolean |  | List the pending migrations and their statements; apply nothing |
| `--json` | boolean |  | Print JSON: { applied, via }; with --plan: { pending: [{ name, statements }], via } |

## openapi

Print the OpenAPI 3.1 document of the project's resources (no running server needed).

```bash
pnpm manage openapi
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--output` | string |  | Write to this file instead of stdout |

## removemigration

Delete the newest migration if it has not been applied (undo a `makemigrations`).

```bash
pnpm manage removemigration <name>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<name>` | positional |  | Optional safety check: the newest migration's name or number, e.g. `0004` |
| `--force` | boolean |  | Skip the database check (the migration may be applied somewhere else) |
| `--json` | boolean |  | Print JSON: { removed, files } (removed is null when there are no migrations) |

## routes

List pages, server API routes and resource endpoints.

```bash
pnpm manage routes
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--json` | boolean |  | Print JSON: { pages, api, resources } (only the --kind key when given) |
| `--kind` | string |  | Only one kind: pages, api, resources |

## runtask

Run a task now, in this process (or --enqueue it on the database queue).

```bash
pnpm manage runtask <name>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<name>` | positional |  | Task name, e.g. blog.word-count (omit to list tasks) |
| `--payload` | string |  | JSON payload, e.g. '{"postId":1}' |
| `--enqueue` | boolean |  | Insert into the database queue instead of running now |
| `--json` | boolean |  | With no name: list tasks as JSON. With a name: print the outcome as JSON ({ name, id, enqueued } with --enqueue) |

## seed

Run each layer's server/database/seed.ts (default export `(ctx) => Promise<void>`), in layer order.

```bash
pnpm manage seed <layers>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<layers>` | positional |  | Only seed these layers (default: all) |
| `--json` | boolean |  | Print JSON: { seeded: [<layer>, …] } (what the seeds print goes to stderr) |

## sendtestemail

Send a test email to check the mail configuration (NUXT_MAIL_*).

```bash
pnpm manage sendtestemail <to>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<to>` | positional |  | Recipient address(es), comma-separated |
| `--mailer` | string |  | Override NUXT_MAIL_MAILER: console \| smtp \| memory |

## shell

Interactive TypeScript-friendly REPL with `db`, every table and Drizzle operators preloaded.

```bash
pnpm manage shell
```


## showmigrations

List migrations and whether each has been applied ([X] applied, [ ] pending).

```bash
pnpm manage showmigrations
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--json` | boolean |  | Print JSON: { migrations: [{ name, when, applied }], via } |

## sqlmigrate

Print the SQL of a migration. Accepts the full name or its number, e.g. 0000.

```bash
pnpm manage sqlmigrate <name>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<name>` | positional |  | Migration name, e.g. `0000_initial` or `0000` |
| `--json` | boolean |  | Print JSON: { name, statements } |

## startapp

Scaffold a new feature layer ("app") under the layers directory.

```bash
pnpm manage startapp <name>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<name>` | positional |  | App name, e.g. `shop` or `shop-orders` |
| `--install` | boolean | `true` | Add to the app's `extends` and run `pnpm install` |
| `--minimal` | boolean |  | Only config, schema, admin and one command (no resource, page, seed, test, locale or README) |
| `--dry-run` | boolean |  | Write nothing: list the files (with --json, their contents too) |
| `--json` | boolean |  | Print `{ app, path, files }` as JSON instead of progress lines |

## test

Run the test suite with Vitest. Extra args go to Vitest.

```bash
pnpm manage test
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--unit` | boolean |  | Only fast in-process tests (skip the e2e build) |
| `--e2e` | boolean |  | Only end-to-end tests (builds the app) |
| `--watch` | boolean |  | Re-run on file changes |

## upgrade

Upgrade Knit: bump the packages, run the codemods for breaking changes, update the template files Knit owns, generate the migration for Knit's tables, and list what is left to do by hand.

```bash
pnpm manage upgrade <version>
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `<version>` | positional |  | Target version (default: the latest on npm) |
| `--dry-run` | boolean |  | Change nothing; report what would happen |
| `--from` | string |  | The version the project was on, when the packages were already bumped by hand (e.g. 0.4.1); default: package.json#knit.template, else the installed version |
| `--force` | boolean |  | Run even with uncommitted changes |
| `--json` | boolean |  | Print JSON: { from, to, codemods, template, migration, manual } |
| `--resume-from` | string |  | Internal: continue an upgrade from this version with the new CLI |

## worker

Process the database task queue and run scheduled tasks.

```bash
pnpm manage worker
```

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `--concurrency` | string | `1` | Parallel task slots |
| `--interval` | string |  | Poll interval in ms (default: knit.tasks.pollInterval) |
| `--burst` | boolean |  | Exit once the queue is empty |
| `--schedule` | boolean | `true` | Run cron-scheduled tasks (--no-schedule to disable) |

## See also

- [API reference](index.md)
