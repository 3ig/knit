# KNIT_E2007: A command or seed file has the wrong shape

A custom command in `<layer>/commands/*.ts` or a seed in `<layer>/server/database/seed.ts` doesn't export what `pnpm manage` expects, or fails to load.

## What you see

```text
layers/shop/commands/restock.ts must default-export defineManageCommand({ … }) from @knit-framework/core/commands.
```

```text
layers/shop/server/database/seed.ts must default-export a function (use defineSeed from @knit-framework/core/commands).
```

```text
Command "restock" could not be loaded from layers/shop/commands/restock.ts: Cannot find module '../server/database/schema'
```

## Why

Every `<layer>/commands/<name>.ts` becomes `pnpm manage <name>`, and `pnpm manage seed` runs each layer's `server/database/seed.ts`. The CLI imports these files and reads their **default export**. A command must default-export the result of `defineManageCommand()`, and a seed must default-export a function. A named export (`export const restock = …`), a plain object, or a missing `export default` is refused. If the file throws while importing (a syntax error, a stale import after a schema change), `pnpm manage --help` lists the command with the error and running it fails with the third message.

## How to fix it

Default-export the definition:

```ts [layers/shop/commands/restock.ts]
import { defineManageCommand } from '@knit-framework/core/commands'

export default defineManageCommand({
  meta: { description: 'Put a product back in stock' },
  args: { slug: { type: 'positional', required: true } },
  async run({ args, db }) {
    // …
  },
})
```

```ts [layers/shop/server/database/seed.ts]
import { defineSeed } from '@knit-framework/core/commands'

export default defineSeed(async ({ db }) => {
  // …
})
```

For a load error, fix the import or syntax error the message names. `pnpm manage generate command <app> <name>` writes a correct starting file.

## See also

- [Custom management commands](../cli.md#custom-management-commands)
- [Seeds](../cli.md#seeds)
- [All error codes](index.md)
