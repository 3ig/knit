# @knit-framework/cli

The `knit` command of [Knit](https://github.com/3ig/knit) (Django's `manage.py`). In a Knit project it runs as `pnpm manage <command>`:

```bash
pnpm manage startapp shop                 # a new app (Nuxt layer)
pnpm manage makemigrations --name init    # --check for CI, --dry-run to preview
pnpm manage migrate                       # works while `pnpm dev` runs
pnpm manage describe --json               # the whole project, for tools and agents
pnpm -s manage mcp                        # MCP server for coding agents
pnpm manage check                         # system checks (--deploy for production)
```

Also `shell`, `dbshell`, `createsuperuser`, `dumpdata`/`loaddata`, `seed`, `test`, `worker`, `runtask` and more. Run `pnpm manage --help` for the full list.

Documentation: https://github.com/3ig/knit/blob/main/docs/cli.md · License: MIT
