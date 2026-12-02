# Working with AI agents

Knit is built so coding agents can learn a project quickly, change it safely and check their own work. Most of this is useful to humans too.

## What an agent gets

| | What it does | Where |
| --- | --- | --- |
| **`AGENTS.md`** | Short rules for building an app: where code goes, conventions, the verify loop, gotchas | Root. `CLAUDE.md` points to it. [`packages/core/AGENTS.md`](../packages/core/AGENTS.md) adds the internals for framework work |
| **`knit` MCP server** | The project describes itself: models, resources, routes, checks, migrations, guides | `pnpm -s manage mcp`, preconfigured in `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json` |
| **`manage … --json`** | The same information, and the result of every change, in scripts and CI | Most commands: see [Output for scripts and agents](cli.md#output-for-scripts-and-agents) |
| **Generators** | New files that already follow the conventions | `pnpm manage startapp`, `pnpm manage generate` |
| **Skills** | Step-by-step recipes for Claude Code; other agents follow them through `AGENTS.md` | `.claude/skills/`: `knit-add-model`, `knit-add-api`, `knit-add-permission`, `knit-add-sign-in`, `knit-add-translation`, `knit-add-task`, `knit-write-e2e-test`, `knit-deploy` |
| **`llms.txt`** | An index of the guides for LLM tools | [`llms.txt`](../llms.txt) in the project; online at `https://3ig.github.io/knit/llms.txt` |
| **Library MCP servers** | Current Nuxt, Nuxt UI and BetterAuth APIs | `nuxt`, `nuxt-ui`, `better-auth` in the same MCP configs |
| **Errors with hints** | Common errors are logged with what to do next ("run makemigrations, then migrate") | Server log and `manage` output |
| **No hanging prompts** | A command that would ask a question fails with the flag to pass instead of waiting | `--no-input`, see [`manage` CLI](cli.md#output-for-scripts-and-agents) |

## The `knit` MCP server

`pnpm -s manage mcp` starts a stdio MCP server. Each tool runs the matching `manage … --json` command, so answers reflect the files on disk at the moment of the call. Every tool declares an output schema and returns structured content as well as text.

| Tool | Returns |
| --- | --- |
| `knit_describe` | The whole project (or one `section`): apps and app labels, models (columns, types, foreign keys, `with:` relations, permissions, admin slug), admin options, resources (URL, fields, writable fields, permission rule per action), tasks and schedules, channels, routes, `manage` commands, migration status |
| `knit_model` | One model by export name, table or admin slug |
| `knit_resource` | One resource by slug or table: fields, writable fields, permission rules and its endpoints |
| `knit_routes` | Pages, server API routes and resource endpoints (optionally one `kind`) |
| `knit_openapi` | The OpenAPI 3.1 document of the project's resources |
| `knit_check` | `manage check`: schema clashes and app prefixes, admin field names ("did you mean"), every setting, layers missing from `extends`, pending migrations; `deploy: true` adds production checks. Problems carry an error code |
| `knit_doctor` | `manage doctor`: Node and pnpm versions, installed packages, one copy of `drizzle-orm`, stale generated types, `.env` files, the database and dev server, ports, uncommitted migrations, then every check |
| `knit_migrations` | Each migration and whether it is applied (works while `pnpm dev` runs) |
| `knit_migration_plan` | The pending migrations with their statements |
| `knit_pending_migration_sql` | The SQL `makemigrations` would write now, without writing it |
| `knit_sqlmigrate` | The statements of one migration |
| `knit_docs` | Knit's guides: the list, or one guide as Markdown. Sections are read as `<section>/<page>`: `errors/KNIT_E1203`, `reference/models`, `deployment/fly` |
| `knit_errors` | Recent server errors (5xx) the running `pnpm dev` logged: method, path, message, stack, Knit's hint and the error code |
| `knit_outbox` | Emails the running `pnpm dev` sent, from every mailer, with recipients and body (a verification or reset link, say) |
| `knit_tasks` | Task runs in the running `pnpm dev` (ok, duration, error) and, with the database backend, the queue's counts and its pending, running and failed rows |
| `knit_reference` | The API reference, generated from the installed version's source: `symbol` for an exact name (`defineResource`, `KnitModelForm`, `NUXT_KNIT_TASKS_BACKEND`, `makemigrations`), `query` to search. Returns signature, import path, parameters, options and examples |

**Resources.** MCP clients that support resources can also read `knit://describe` (the project document), `knit://docs/{topic}` (every guide, as Markdown) and `knit://agents` (the project's `AGENTS.md`).

**Write tools are opt-in.** By default the server only reads. Start it with `pnpm -s manage mcp --allow-writes` to add four tools that change the project: `knit_startapp`, `knit_generate`, `knit_makemigrations` and `knit_migrate`. They run the same commands you would run by hand and return the same JSON. Each takes `dryRun: true`, which changes nothing and returns what it would do: the files and their contents, the migration SQL, or the migrations that would be applied.

**The dev-server tools** (`knit_errors`, `knit_outbox`, `knit_tasks`) read what the running `pnpm dev` keeps in memory, over the same token-protected local bridge `pnpm manage migrate` uses. Nothing is kept outside `nuxt dev`, and without a dev server they answer `running: false` instead of failing. People see the same records, with the models, routes, channels and migrations, in the Knit tab of Nuxt DevTools ([Knit in Nuxt DevTools](devtools.md)).

**Speed.** The project document is cached between calls and rebuilt when a file it depends on changes (schemas, `admin.ts`, resources, tasks, channels, pages, config, migrations). Migration status is always read fresh.

Other MCP clients use the same command:

```json
{ "mcpServers": { "knit": { "command": "pnpm", "args": ["-s", "manage", "mcp"] } } }
```

Keep `-s`: without it pnpm prints a banner on stdout, which breaks the protocol.

## `describe`, `routes` and `openapi`

```bash
pnpm manage describe                              # readable summary
pnpm -s manage describe --json                    # the full document (stable: `format` is bumped on breaking changes)
pnpm -s manage describe --json --section models   # one part
pnpm -s manage describe --json --no-migrations    # skip the database
pnpm -s manage routes --json                      # pages, API routes, resource endpoints
pnpm -s manage openapi -o openapi.json            # the resources' OpenAPI 3.1 document
```

`describe` loads the project the way the server does (layers, schemas, `admin.ts`, resources, tasks, channels) without opening the database. Migration status is read directly, or through a running `pnpm dev`. Anything it couldn't load is listed under `warnings`.

## Docs for agents

- In a project: the guides are in `node_modules/@knit-framework/core/docs/`, and `knit_docs` serves them, so they always match the installed version. So do the [API reference](reference/index.md) (`knit_reference`) and the [error code pages](errors/index.md).
- Online: `https://3ig.github.io/knit/llms.txt` (index), `https://3ig.github.io/knit/llms-full.txt` (every guide in one file), and each guide as Markdown at `https://3ig.github.io/knit/docs/<guide>.md`.

## A good agent loop

1. `knit_describe` (or `knit_model`, `knit_resource`) before writing code.
2. Create files with the generators: `pnpm manage startapp <app>`, `pnpm manage generate resource|task|channel|command|test|page <app> <name>`. Then edit them in `layers/<app>/`.
3. After a schema change: `knit_pending_migration_sql`, then `pnpm manage makemigrations --name …` and `pnpm manage migrate` (both work while `pnpm dev` runs).
4. `knit_check`, `pnpm typecheck`, `pnpm lint`, `pnpm manage test --unit`. An error with a `KNIT_E…` code: read its page (`knit_docs { "topic": "errors/<code>" }`) first. Something odd about the environment: `knit_doctor`.
5. In CI: `pnpm manage check` and `pnpm manage makemigrations --check` fail on a broken schema or a forgotten migration.

## See also

- [AGENTS.md](../AGENTS.md)
- [`manage` CLI](cli.md)
- [How Knit works](architecture.md)
