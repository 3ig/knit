# KNIT_E2004: The file already exists

`pnpm manage generate` or `pnpm manage startapp` stopped because the file or folder it would write is already there.

## What you see

From `generate`:

```text
layers/shop/server/tasks/cleanup.ts already exists. Not overwriting: delete it first, or pick another name.
```

From `startapp`:

```text
layers/shop already exists.
```

## Why

Both commands only create files; they never overwrite. `generate` checks the target path before it writes anything, so nothing is changed when it fails. `startapp` refuses when the app's folder exists at all, even if it's empty or only partly written. The name you pass becomes the file name (`generate task shop cleanup` writes `server/tasks/cleanup.ts`), so running the same command twice, or picking a name an earlier command already used, gives this error.

## How to fix it

Pick another name:

```bash
pnpm manage generate task shop cleanup-orders
```

Or, if you really want a fresh copy, move the existing file or folder out of the way first and run the command again:

```bash
mv layers/shop/server/tasks/cleanup.ts layers/shop/server/tasks/cleanup.old.ts
pnpm manage generate task shop cleanup
```

For `startapp`, a folder left behind by an earlier, failed run can be deleted if it holds nothing you need. If the app already exists and you only want one more file in it, use `generate`.

## See also

- [`generate`](../cli.md#generate)
- [What `startapp` writes](../cli.md#what-startapp-writes)
- [All error codes](index.md)
