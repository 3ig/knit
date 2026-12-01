# KNIT_E1404: An admin slug is already registered

Two `registerAdminModel()` calls for different tables ended up with the same slug.

## What you see

```text
[knit:admin] Slug "posts" is already registered for table "blog_post".
```

## Why

The slug is the model's URL segment in the admin (`/admin/<slug>`) and in its API, so it must be unique. It defaults to the SQL table name, which is unique already. You get this error when you set `slug` yourself and two models use the same one, for example `slug: 'posts'` in two layers.

Registering the *same* table again (as happens when `pnpm dev` reloads) just replaces the earlier entry. Only a different table under a taken slug is an error.

## How to fix it

Give one of the models another slug, or remove `slug` to use the table name:

```ts [layers/news/admin.ts]
registerAdminModel(newsPost, {
  slug: 'news-posts',
  label: 'News post',
})
```

Search your layers for the slug to find both registrations:

```bash
grep -rn "slug: 'posts'" layers/*/admin.ts
```

Then check:

```bash
pnpm manage check
```

Links you made to `/admin/<slug>` change with the slug, so update them too.

## See also

- [Admin](../admin.md)
- [All error codes](index.md)
