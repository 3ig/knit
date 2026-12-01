# create-knit

Creates a [Knit](https://github.com/3ig/knit) project:

```bash
pnpm create knit my-app                  # asks whether to include the example apps
pnpm create knit my-app --no-examples    # start empty
npm create knit@latest my-app            # also works; the project itself uses pnpm
```

It writes the project, runs `pnpm install`, creates the initial migration (`--no-install` skips both) and makes the first git commit (`--no-git` skips it; so does running inside an existing repository). Then:

```bash
cd my-app
pnpm dev    # open http://localhost:3000/admin
```

## What you get

- `apps/web`: your site, extending `@knit-framework/core` (admin, auth, accounts pages, REST resources, tasks, realtime).
- `layers/`: your apps. With `--examples`: a blog with live comments and a client-rendered dashboard. Add your own with `pnpm manage startapp <name>`.
- Tooling: ESLint (`pnpm lint`), a CI workflow (`.github/workflows/ci.yml`: lint, typecheck, checks, tests, build), a Renovate config, editor settings and an end-to-end smoke test (`apps/web/test/e2e/smoke.test.ts`).
- For coding agents: `AGENTS.md`, `llms.txt`, skills, and MCP configuration for Claude Code, Cursor and VS Code, including the project's own `knit` server.
- Docker: a development `docker-compose.yml` (Postgres, Mailpit) and a production `docker/Dockerfile`.

## Options

| Flag | Meaning |
| --- | --- |
| `--examples` / `--no-examples` | Include the example apps, or start empty (asked when omitted) |
| `--no-install` | Only write the files: skip `pnpm install` and the initial migration |
| `--no-git` | Don't run `git init` and make the first commit |

Documentation: https://3ig.github.io/knit/

License: MIT
