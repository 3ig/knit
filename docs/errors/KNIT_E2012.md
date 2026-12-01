# KNIT_E2012: A page needs a resource that doesn't exist

`pnpm manage generate page <app> <name> --table <export>` found no resource for that model.

## What you see

```text
No resource for `shopOrder` in layers/shop/server/resources, and a page reads its rows through one. Create it first: pnpm manage generate resource shop orders --table shopOrder (or pass --resource <slug>).
```

## Why

A page generated with `--table` lists the model's rows with `useResource`, which calls the model's REST API. So the command looks through the app's `server/resources/*.ts` for a `defineResource()` that serves that table. If none does, it stops before writing anything, because the page would have nothing to read from.

## How to fix it

Create the resource first, then the page:

```bash
pnpm manage generate resource shop orders --table shopOrder
pnpm manage generate page shop orders --table shopOrder
```

If the resource exists in another file or app, name its slug with `--resource`:

```bash
pnpm manage generate page shop orders --table shopOrder --resource orders
```

For a page that doesn't list a model, leave out `--table` and you get a plain page:

```bash
pnpm manage generate page shop about
```

## See also

- [`generate`](../cli.md#generate)
- [Resources](../resources.md)
- [All error codes](index.md)
