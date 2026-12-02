# KNIT_E1405: An admin page path or dashboard card name is not valid

A `registerAdminPage()` path or a `registerDashboardCard()` name has characters Knit doesn't allow, or a page path collides with a model.

## What you see

```text
[knit:admin] Admin page path "blog insights" is not valid: use letters, digits, "_", "-" and "/" (e.g. "blog-insights"), and not "login" or "setup".
[knit:admin] Dashboard card name "Blog stats" must match /^[\w-]+$/.
```

From `pnpm manage check`:

```text
Admin page "blog_post/stats" starts with the model slug "blog_post"; its page would hide the model's list. Choose another path
```

## Why

A page's `path` is its URL under `/admin` (`app/pages/admin/<path>.vue`), and a card's `name` is the last segment of its data URL (`/api/_admin/_cards/<name>`). Both may only contain letters, digits, `_` and `-` (and `/` between the segments of a page path). `login` and `setup` are the admin's own public pages.

A page whose first segment is a model's slug would sit at the same URL as that model's list and change forms (`/admin/<slug>/…`), and win.

## How to fix it

Use a URL-safe path or name; the readable text goes in `label` and `title`:

```ts [layers/blog/admin.ts]
registerAdminPage({ path: 'blog-insights', label: 'Insights', group: 'Blog' })
registerDashboardCard({ name: 'blog-stats', component: 'BlogStatsCard', title: 'Blog stats' })
```

Rename the page file to match (`app/pages/admin/blog-insights.vue`), then run:

```bash
pnpm manage check
```

## See also

- [Admin: Extending the admin](../admin.md#extending-the-admin)
- [All error codes](index.md)
