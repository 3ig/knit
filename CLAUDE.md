# CLAUDE.md

Read and follow [AGENTS.md](AGENTS.md); it is the single source of truth for building with Knit. Working inside `packages/core` or `packages/cli`? Also read [packages/core/AGENTS.md](packages/core/AGENTS.md).

Project MCP servers (`.mcp.json`):
- `knit`: this project's models, resources, routes, OpenAPI, checks, migrations and Knit's guides. Start with `knit_describe`. It only reads unless started with `--allow-writes`.
- `nuxt`, `nuxt-ui`, `better-auth`: library APIs; use them instead of guessing.

Skills in `.claude/skills/`: `knit-add-model`, `knit-add-api`, `knit-add-permission`, `knit-add-sign-in`, `knit-add-translation`, `knit-add-task`, `knit-write-e2e-test`, `knit-deploy`. New files: `pnpm manage startapp <app>` and `pnpm manage generate <kind> <app> <name>`.
