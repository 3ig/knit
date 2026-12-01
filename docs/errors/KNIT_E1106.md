# KNIT_E1106: No Knit project found

A command that needs a Knit project ran in a folder that isn't inside one.

## What you see

From `pnpm manage`:

```text
Could not find a Knit project above /Users/me/Downloads. Run `pnpm manage` inside the project.
```

From the MCP server, or from `createTestDatabase()` in a test:

```text
Run `manage mcp` inside a Knit project.
[knit:testing] No Knit project found above /tmp/vitest-run; pass migrationsDir.
```

## Why

Knit finds the project by walking up from the current folder to the first `package.json` with a `"knit"` key, or to the first folder with a `pnpm-workspace.yaml`. That folder is the project root, and the `"knit"` block says where the app, the layers and the migrations live. If neither exists in the current folder or any parent, there is no project to work on.

This usually means the command ran from the wrong folder: your home directory, a sibling folder, or a CI step or MCP client whose working directory isn't the repository.

## How to fix it

- Run the command from the project folder (or any folder inside it):

```bash
cd ~/code/my-shop
pnpm manage check
```

- For an MCP client, set the server's working directory (`cwd`) to the project root. See [Working with AI agents](../ai-agents.md).
- In a test that runs outside the project, pass the migrations folder yourself:

```ts [test/db.test.ts]
const t = await createTestDatabase({ schema, migrationsDir: '/path/to/apps/web/server/database/migrations' })
```

- If the root `package.json` lost its settings, add them back:

```json
"knit": { "app": "apps/web", "layersDir": "layers", "migrationsDir": "server/database/migrations" }
```

## See also

- [Project settings](../configuration.md#project-settings)
- [All error codes](index.md)
