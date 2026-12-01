# KNIT_E2005: Unknown app or layer

A command was given an app, layer or table name that isn't part of the project.

## What you see

```text
No app "shpo" in layers/. Apps: example-blog, example-dashboard, shop.
```

or, from `seed` and `inspectdb`:

```text
Unknown layer "blog". Layers: core, example-blog, example-dashboard, web.
```

or, from `dumpdata`:

```text
Unknown table or layer "posts". Tables: blog_post, blog_category, … Layers: example-blog, ….
```

## Why

Each command matches the name against what it can see:

- `generate <kind> <app> <name>` takes a folder name in the layers directory (`layers/` by default).
- `seed [layer…]` and `inspectdb <layer>` take a layer name as the project loads it, which is usually the folder name.
- `dumpdata [table…]` takes a layer name, an SQL table name (`blog_post`) or a table's export name (`post`).

A typo, the app label instead of the folder name (`blog` for `layers/example-blog`), or an app that isn't in `extends` in the app's `nuxt.config.ts` all give this error. The message lists the valid names.

## How to fix it

Use one of the names from the message. To see the project's layers and their app labels:

```bash
pnpm manage describe --section apps
```

If the app is missing, create it, or add its folder to `extends` and run `pnpm install`:

```bash
pnpm manage startapp shop
```

`pnpm manage check` also reports folders in `layers/` that are missing from `extends`.

## See also

- [`manage` CLI: apps and files](../cli.md#apps-and-files)
- [`manage` CLI: data and users](../cli.md#data-and-users)
- [All error codes](index.md)
