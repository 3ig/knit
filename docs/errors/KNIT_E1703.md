# KNIT_E1703: A task definition is not valid

`defineTask()` was called without a `name` or without a `run` function.

## What you see

```text
defineTask(): `name` is required.
```

or

```text
defineTask(blog.word-count): `run` must be a function.
```

## Why

`defineTask()` checks its argument when the task file is loaded, so the error appears at server startup or when `pnpm manage runtask` or `pnpm manage worker` imports your tasks. Every task needs a non-empty `name`, which is how it is enqueued and listed, and a `run(payload, ctx)` function, which does the work. A missing `run` is often a typo (`runs`, `handler`) or a function imported from a file that doesn't export it.

## How to fix it

Give the task both fields:

```ts [layers/blog/server/tasks/blog.ts]
import { defineTask } from '@knit-framework/core/tasks'

export const nightly = defineTask({
  name: 'blog.nightly',
  schedule: '0 3 * * *',
  async run(_payload, ctx) {
    ctx.log('cleaning up')
  },
})
```

Use `<app>.<task>` names so tasks from different apps don't clash. `pnpm manage generate task <app> <name>` writes a correct file for you.

## See also

- [Background tasks](../tasks.md)
- [`generate`](../cli.md#generate)
- [All error codes](index.md)
