# KNIT_E1702: Unknown task

A task was enqueued or run by a name that no registered task has.

## What you see

From `pnpm manage runtask`:

```text
Unknown task "blog.wordcount". Known: blog.nightly, blog.word-count
```

From `enqueue()` in server code:

```text
Unknown task "blog.wordcount". Define it in a layer's server/tasks/*.ts.
```

## Why

Tasks are found by their `name` field, not by their file or export name. Knit registers every task **exported** from a layer's `server/tasks/*.ts`. A task is unknown when the name is misspelled, when `defineTask()` is assigned to a variable but not exported, when the file is in another folder, or when the layer is missing from `extends` in the app's `nuxt.config.ts`.

## How to fix it

List the tasks Knit can see:

```bash
pnpm manage runtask
```

Then check the definition. The name is what you pass to `enqueue()` and `runtask`, and the task must be exported:

```ts [layers/blog/server/tasks/blog.ts]
import { defineTask } from '@knit-framework/core/tasks'

export const wordCount = defineTask({
  name: 'blog.word-count',
  async run(payload: { postId: number }, ctx) { /* … */ },
})
```

Enqueueing by a literal name is type-checked against `Knit.Tasks`, so a typo shows up in `pnpm typecheck`. You can also pass the task object: `enqueue(wordCount, { postId: 1 })`. After adding a file, restart the server if it doesn't pick it up.

## See also

- [Background tasks](../tasks.md)
- [Typed tasks](../tasks.md#typed-tasks)
- [All error codes](index.md)
