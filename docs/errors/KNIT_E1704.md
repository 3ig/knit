# KNIT_E1704: A task failed

`pnpm manage runtask <name>` ran the task and its `run` function threw.

## What you see

```text
blog.word-count failed:
TypeError: Cannot read properties of undefined (reading 'split')
    at Object.run (layers/blog/server/tasks/blog.ts:8:28)
```

## Why

`runtask` runs the task once, in the CLI process, with the payload from `--payload` (or `{}`). If `run` throws, the command prints the task's name and the error with its stack trace, then exits with status 1. The error is in your task code or in the data it was given. A common cause is a missing or wrongly shaped payload: without `--payload`, the task receives `{}`.

## How to fix it

Read the error and the first stack line that points into your layer. Then run the task again with the payload it expects:

```bash
pnpm manage runtask blog.word-count --payload '{"postId":1}'
```

Make the task handle missing data instead of crashing:

```ts [layers/blog/server/tasks/blog.ts]
async run(payload: { postId: number }, ctx) {
  const [row] = await ctx.db.select().from(post).where(eq(post.id, payload.postId))
  if (!row) return { words: 0 }
  return { words: row.body.split(/\s+/).length }
}
```

For scripts, add `--json`: the outcome is printed as `{ name, ms, ok, error }` and the exit status is still 1. With the database backend, failed attempts are retried and the error is stored on the task row.

## See also

- [Background tasks](../tasks.md)
- [`manage` CLI: tasks](../cli.md#tasks-cache-tests)
- [All error codes](index.md)
