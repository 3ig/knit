# KNIT_E2008: A fixture file is not valid

`pnpm manage loaddata` can't read a fixture file, or a record in it doesn't match the project's tables.

## What you see

One of:

```text
Could not read fixture data/demo.json: Unexpected token } in JSON at position 812
```

```text
Fixture data/demo.json must be a JSON array of { model, pk, fields }.
```

```text
Fixture data/demo.json, item 3: expected { model, pk, fields }.
```

```text
Unknown model "blog_posts" in fixture.
```

```text
Unknown field "summary" for model "blog_post".
```

## Why

A fixture is the JSON that `pnpm manage dumpdata` writes: an array of records, each with `model` (the SQL table name or the table's export name), `pk` (the primary key value) and `fields` (an object keyed by the table's column keys). `loaddata` checks the whole file before it writes anything. Wrong JSON, a top-level object instead of an array, a missing `pk` or `fields`, a table that doesn't exist, or a column that was renamed or removed since the fixture was dumped all stop the load. Nothing is written when this happens.

## How to fix it

Give the file the shape `dumpdata` produces:

```json [data/demo.json]
[
  { "model": "blog_category", "pk": 1, "fields": { "name": "News", "slug": "news" } },
  { "model": "blog_post", "pk": 1, "fields": { "title": "Hello", "slug": "hello", "categoryId": 1 } }
]
```

When the schema has changed, dump a fresh fixture from a database that has the data, or edit the field names to match the current `schema.ts`:

```bash
pnpm -s manage dumpdata example-blog --indent 2 -o data/demo.json
pnpm manage loaddata data/demo.json
```

## See also

- [`manage` CLI: data and users](../cli.md#data-and-users)
- [All error codes](index.md)
