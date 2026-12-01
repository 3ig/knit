# KNIT_E1403: An admin action name is not valid

An entry in `actions` or `objectActions` has a `name` with characters Knit doesn't allow.

## What you see

```text
[knit:admin] Action name "Publish selected" on "blog_post" must match /^[\w-]+$/.
```

## Why

An action's `name` is its identifier, not its label: it goes into the admin API URL that runs the action and identifies it in the request. So it may only contain letters, digits, `_` and `-`. Spaces, dots, slashes and other characters are rejected when `registerAdminModel()` runs, which happens when the server loads `admin.ts` and in `pnpm manage check`.

The text people see in the **Actions** menu or on the button is `label`, which can be anything.

## How to fix it

Give the action a short identifier as `name` and put the readable text in `label`:

```ts [layers/blog/admin.ts]
registerAdminModel(post, {
  actions: [{
    name: 'publish',
    label: 'Publish selected',
    async handler({ ids, db }) {
      await db.update(post).set({ published: true }).where(inArray(post.id, ids.map(Number)))
      return { message: `Published ${ids.length} posts` }
    },
  }],
  objectActions: [{
    name: 'send-preview',
    label: 'Send preview email',
    async handler({ row }) {
      return { message: `Preview of "${row.title}" sent` }
    },
  }],
})
```

Then run:

```bash
pnpm manage check
```

## See also

- [Admin](../admin.md)
- [All error codes](index.md)
