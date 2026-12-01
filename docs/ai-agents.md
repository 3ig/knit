# Working with AI agents

Knit is built so coding agents can learn a project quickly, change it safely and check their own work. Most of this is useful to humans too.

## What an agent gets

| | What it does | Where |
| --- | --- | --- |
| **`AGENTS.md`** | Short rules for building an app: where code goes, conventions, the verify loop, gotchas | Root. `CLAUDE.md` points to it. [`packages/core/AGENTS.md`](../packages/core/AGENTS.md) adds the internals for framework work |
| **`knit` MCP server** | The project describes itself: models, resources, routes, checks, migrations, guides | `pnpm -s manage mcp`, preconfigured in `.mcp.json`, `.cursor/mcp.json`, `.vscode/mcp.json` |
| **`manage … --json`** | The same information in scripts and CI | `describe`, `check`, `showmigrations`, `runtask` |
| **Skills** | Step-by-step recipes for Claude Code | `.claude/skills/knit-add-model`, `knit-add-api` |
| **`llms.txt`** | An index of the guides for LLM tools | [`llms.txt`](../llms.txt) |
| **Library MCP servers** | Current Nuxt, Nuxt UI and BetterAuth APIs | `nuxt`, `nuxt-ui`, `better-auth` in the same MCP configs |
| **Errors with hints** | Common errors are logged with what to do next ("run makemigrations, then restart") | Server log and `manage` output |

## The `knit` MCP server

`pnpm -s manage mcp` starts a stdio MCP server. Its tools are read-only and run the matching `manage … --json` command, so they reflect the files on disk at the moment of the call.

| Tool | Returns |
| --- | --- |
| `knit_describe` | The whole project (or one `section`): apps and app labels, models (columns, types, foreign keys, `with:` relations, permissions, admin slug), admin options, resources (URL, fields, writable fields, permission rule per action), tasks and schedules, channels, pages and API routes, `manage` commands, migration status |
| `knit_model` | One model by export name, table or admin slug |
| `knit_check` | `manage check`: schema clashes and app prefixes, admin field names ("did you mean"), layers missing from `extends`, pending migrations; `deploy: true` adds production checks |
| `knit_migrations` | Each migration and whether it is applied (works while `pnpm dev` runs) |
| `knit_pending_migration_sql` | The SQL `makemigrations` would write now, without writing it |
| `knit_sqlmigrate` | The SQL of one migration |
| `knit_docs` | The guides in `docs/` |

Other MCP clients use the same command:

```json
{ "mcpServers": { "knit": { "command": "pnpm", "args": ["-s", "manage", "mcp"] } } }
```

Keep `-s`: without it pnpm prints a banner on stdout, which breaks the protocol.

## `manage describe`

```bash
pnpm manage describe                   # readable summary
pnpm -s manage describe --json         # the full document (stable: `format` is bumped on breaking changes)
pnpm -s manage describe --json --no-migrations   # skip the database
```

It loads the project the way the server does (layers, schemas, `admin.ts`, resources, tasks, channels) without opening the database. Migration status is read directly, or through a running `pnpm dev`. Anything it couldn't load is listed under `warnings`.

## A good agent loop

1. `knit_describe` (or `knit_model`) before writing code.
2. Make the change in `layers/<app>/`.
3. After a schema change: `knit_pending_migration_sql`, then `pnpm manage makemigrations --name …` and `pnpm manage migrate`.
4. `knit_check`, `pnpm typecheck`, `pnpm manage test --unit`.
5. In CI: `pnpm manage check` and `pnpm manage makemigrations --check` fail on a broken schema or a forgotten migration.

## See also

- [AGENTS.md](../AGENTS.md)
- [`manage` CLI](cli.md)
- [How Knit works](architecture.md)
