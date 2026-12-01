# @knit-framework/cli

The command line of [Knit](https://github.com/3ig/knit). In a Knit project it runs as `pnpm manage <command>`:

```bash
pnpm manage startapp shop                 # a new app: model, admin, API, page, seed, test
pnpm manage generate task shop cleanup    # one more file: resource | task | channel | command | test | page
pnpm manage makemigrations --name init    # --check for CI, --dry-run to preview
pnpm manage migrate                       # works while `pnpm dev` runs
pnpm manage check                         # project checks (--deploy for production)
pnpm manage describe --json               # the whole project, for tools and agents
pnpm manage routes                        # pages, API routes, resource endpoints
pnpm -s manage openapi -o openapi.json    # the REST resources' OpenAPI 3.1 document
pnpm -s manage mcp                        # MCP server for coding agents
```

Also `shell`, `dbshell`, `createsuperuser`, `dumpdata`/`loaddata`, `seed`, `test`, `worker`, `runtask` and more. Run `pnpm manage --help` for the full list. Most commands take `--json`, and none waits for input without a terminal (`--no-input`).

Documentation: https://3ig.github.io/knit/docs/cli · License: MIT
