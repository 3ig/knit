# Row-level permissions

Model permissions answer "may this user change posts?". Row-level permissions answer "may this user change *this* post?": editors change their own posts, a support agent sees the tickets of their team, a customer sees only their own orders.

In Knit you declare those rules once, next to the model, and every part of Knit that reads or writes the model respects them: the admin, resources (your REST APIs), realtime broadcasts, and your own code when it acts as a user.

## Which permission goes where

Four places take something called a permission. They answer different questions, and each only narrows what the one before it allows:

| You write | In | It decides | Values |
| --- | --- | --- | --- |
| **Model permissions** | nothing: Knit creates them for every table (`customPermissions` in `registerAdminModel` adds more) | Who may view, add, change or delete a model **in the admin**; also the names every other rule can use | `<app>.<view\|add\|change\|delete>_<model>`, given to users and groups at `/admin/auth` |
| **Admin switches** | `registerAdminModel(table, { permissions })` | Whether the admin offers an action **at all**, superusers included | `{ create, update, delete }` booleans |
| **Resource and endpoint rules** | `defineResource(table, { permissions })`, `defineEndpoint({ permission })` | Who may call each action of **your API** | `'public'`, `'authenticated'`, `'staff'`, `'superuser'`, a permission name, a function, or `allOf`/`anyOf`/`isOwner` ([Resources](resources.md#permissions)) |
| **Policy rules** | `defineModelMeta(table, { policy })` | **Which rows** a user who passed the rules above may see, change or delete | `scope`, `view`, `change`, `delete`, `create`, `assignOwner`, `assignOrganization` (this page) |

And the check to use in your own server code:

| You want to know | Use |
| --- | --- |
| May this request do something, by permission name? | `await requirePermission(event, 'blog.publish_post')` (403 otherwise), or `hasPerm(session, …)` for a yes or no |
| Is someone signed in, staff, a superuser? | `requireAuth(event)`, `requireStaff(event)`, `requireSuperuser(event)` |
| May this user touch **this row**? | `useModel(table).as(await requestActor(event))`, then read or write through it |
| Should the button show? | `useAuth().can('blog.publish_post')` in the page: display only, the server still checks |

A resource never needs these: it applies its own rules and the model's policy. A `defineEndpoint` route gets its `permission` checked before the handler runs.

## Declare a policy

A policy goes in the model's meta, at the bottom of the layer's `server/database/schema.ts`. `pnpm manage generate policy <app> <model>` writes a starting one there (owners change their own rows, when the model has a column pointing at the users table):

```ts [layers/blog/server/database/schema.ts]
import { defineModelMeta, isRowOwner } from '@knit-framework/core/models'

defineModelMeta(post, {
  policy: {
    // A new post's author is the user who creates it.
    assignOwner: 'authorId',
    // Editors change and delete their own posts; `blog.change_any_post` lifts that.
    change: [isRowOwner('authorId'), 'blog.change_any_post'],
    delete: [isRowOwner('authorId'), 'blog.change_any_post'],
  },
})
```

`blog.change_any_post` is a custom permission: register it on the model in the layer's `admin.ts` (`registerAdminModel(post, { customPermissions: ['change_any_post'] })`), then grant it to a group at `/admin/auth/groups` (see [Auth & permissions](auth.md#groups-permissions)).

| Option | What it decides | When it fails |
| --- | --- | --- |
| `scope` | Which rows the user may see at all: a filter like `{ teamId: user.teamId }`, or `undefined` for every row. A field whose value is `undefined` matches no row | The row is "not found" (404), and lists, counts and exports leave it out |
| `view` | Whether the user may see one row, beyond the scope. Lists apply it to each page after the query, so totals and page sizes follow the scope: express list visibility as `scope` when you can | "Not found" (404) |
| `change` | Whether the user may change the row: `ctx.row` is the stored row, `ctx.values` the incoming changes | 403 |
| `delete` | Whether the user may delete the row | 403 |
| `create` | Whether the user may create a row with these values (`ctx.values`) | 403 |
| `assignOwner` | A field set to the user's id when a signed-in user creates a row and leaves it empty. Setting it to someone else (on create or change) needs the `change` rule to pass for the new row | 403 |
| `assignOrganization` | A field set to the active organization when a row is created with it empty. Anyone but a superuser may only create rows in, or move rows to, the active organization ([Organizations](organizations.md)) | 403 |

A rule is one of:

- `'authenticated'`: any signed-in user;
- a permission, `'blog.change_any_post'`;
- a function of the context, `ctx => ctx.row?.status === 'draft'`; the context has `user`, `access`, `can(permission)`, `organization` (the active organization's `{ id, role }`, or `null`), `row` (view, change, delete) and `values` (create, and the incoming changes for change): `ctx => ctx.values?.status !== 'published'` refuses publishing;
- a list: any one rule allows (`[isRowOwner('authorId'), 'blog.change_any_post']`).

`isRowOwner(field)`, `allRules(...rules)` (every rule must allow), and for [organizations](organizations.md) `inActiveOrganization(field)` (a scope) and `hasOrganizationRole(...roles)` (a rule), come from `@knit-framework/core/models`. A `scope` returns a filter (the same `{ field: value }` objects, SQL, or column callbacks as `useModel().find({ where })`):

```ts
policy: {
  scope: ctx => (ctx.can('support.view_any_ticket') ? undefined : { teamId: ctx.user?.teamId as number }),
}
```

## What a policy changes, and what it doesn't

- **It only narrows.** Model permissions still decide first: without `blog.change_post`, nobody changes posts, policy or not. The policy then decides which posts.
- **Superusers bypass it.**
- **Signed-out users** get rules with `user: null`. A `scope` applies to them too, which matters for public resources: a scope like `{ authorId: ctx.user?.id }` hides every row from visitors (a field whose value is `undefined` matches nothing). When rows should stay public but changes be restricted, use `change` and `delete`, not `scope`.
- **A write can't move a row out of reach.** After a create or a change, inside the same transaction, the row must still be in the user's scope and pass `view`: a user can't move a ticket into another team's scope. Handing a row to someone else through the `assignOwner` field needs the `change` rule to pass for the row as it would be, so an owner can't, and someone with `blog.change_any_post` can.
- **Your own code is unrestricted unless it acts as someone.** Tasks, commands, seeds and plain `useModel(table)` calls see and change every row, as before; raw `useDB()` queries never apply a policy.

## Where it applies

| | Lists and counts | One row | Create | Change | Delete |
| --- | --- | --- | --- | --- | --- |
| **Admin** | list, dashboard counts and recent actions, date drill-down, export, value filters, relation choices | edit page, history | `assignOwner`, `create` (also for new inline rows) | edit, inline editing, inlines (each child against its own model's policy) and many-to-many, actions, object actions | delete, bulk delete (all or nothing), removed inline rows |
| **Resources** | list, `_choices` (both ANDed with the resource's own `scope`) | retrieve | `assignOwner`, `create` | update | delete |
| **Realtime** | `broadcastModel` sends a row's events only to subscribers who may see the row | | | | |
| **`useModel(table).as(actor)`** | `find`, `count`, `exists`, `paginate`, `search` | `get`, `first`, `history` | `create` | `update`, `restore` | `delete`, `bulkDelete`, `hardDelete` |

In the admin, the list and the edit page show which rows a user may change or delete: the edit and delete buttons, inline editing and the form follow the policy, not just the model permission. Inline rows are saved through their own model, so they need that model's permissions (add, change, delete) and its policy applies to each row; a many-to-many selection may only name rows the user may see.

Knit's own models carry policies too. **Users:** only superusers change or delete a superuser or give anyone the `admin` role, so staff who may change users can't make themselves superuser. **Log entries** and **History entries** (`knit_history`): staff see entries for models they may view and that have no row-level policy for them; the entries of those show in each object's own history, which checks the row.

**Soft delete.** For a model with [soft delete](models.md#soft-delete), `restore(id)` checks the `change` rule and `hardDelete(id)` the `delete` rule, and deleting for good also needs the permission `<app>.hard_delete_<model>` (`blog.hard_delete_post`). Knit creates it at startup for every soft-delete model registered in the admin, like the model permissions; grant it to a group at /admin/auth/groups. Superusers have it, and plain `useModel(table)` (tasks, commands) doesn't check it.

A resource's own `scope` and permission rules still apply on top of the policy: a resource can narrow further, never widen.

### Realtime

Each subscriber gets a model broadcast only if the row is in their scope and passes `view`. This applies to live events, `Last-Event-ID` replays and events from other instances (`postgres` backend). When an update takes the row out of a subscriber's view, they get `deleted` with only its primary key, so it disappears from their page. They get that only if they could see the row before, or if Knit can't tell (an SQL scope). The process that published the event keeps a copy of the row while the event is in its replay history and checks against it: a `{ field: value }` scope in memory, an SQL scope with a query. Without that copy (an older replay, or an event from another instance), Knit loads the row by primary key as the subscriber and checks its current state. A `deleted` event then carries only the primary key, and an event for a policy-governed table that this process doesn't know is not delivered. Subscribers with the same user and permissions share one check per event. A subscriber's session and the channel's `authorize` rule are re-checked about once a minute, so losing access also stops delivery. See [Realtime](realtime.md#broadcasting-model-writes).

## In your own code

Act as the request's user, and the policy applies to every read and write:

```ts [layers/blog/server/api/blog/posts/[id].patch.ts]
import { useModel } from '#imports'
import { post } from '../../../database/schema'

export default defineEventHandler(async (event) => {
  const posts = useModel(post).as(await requestActor(event))
  // 404 when the user may not see the post, 403 when they may not change it.
  return posts.update(Number(getRouterParam(event, 'id')), await readBody(event))
})
```

`requestActor(event)` (auto-imported in server code) returns `{ user, access, organization }` for the signed-in user (`organization` is the active organization with their role, or `null`), or `{ user: null }` for a visitor. Writes check the rule against the row locked inside the write's transaction, so there is no gap between the check and the write. `posts.can('change', row)` tells you whether a button should show.

A refused write throws `PermissionDeniedError` (a 403 the API returns as such); a row outside the scope throws `DoesNotExistError` (404).

## Testing

```ts
import { useModel, PermissionDeniedError } from '@knit-framework/core/models'

const editor = { user: { id: 'ada' }, access: { isSuperuser: false, isStaff: true, permissions: ['blog.change_post'] } }
const mine = await useModel(post).as(editor).create({ title: 'Mine', slug: 'mine' })
expect(mine.authorId).toBe('ada')
await expect(useModel(post).as({ ...editor, user: { id: 'bob' } }).update(mine.id, { title: 'x' }))
  .rejects.toBeInstanceOf(PermissionDeniedError)
```

For the HTTP side, sign in two users with `createTestClient` and check that one gets a 403 changing the other's row (see [Testing](testing.md)).

## See also

- [Auth & permissions](auth.md)
- [Organizations](organizations.md)
- [Models & data](models.md)
- [Admin](admin.md)
- [Resources & forms](resources.md#permissions)
- [Realtime](realtime.md)
