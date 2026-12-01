/**
 * Type-level tests for `shared/knit-types.ts`, compiled by `tsc -p tsconfig.test.json`
 * (`pnpm typecheck`). That program has no generated `knit-project` types, so it also proves the
 * fallbacks: outside a project every name is a plain `string` and nothing collapses to `never`.
 * The project-side cases live in `apps/web/{app,server}/types/knit-types.typetest.ts`.
 */
import { integer, pgTable, serial, text } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'
import { getAppLabels, modelPermission, setAppLabels } from '../../shared/auth'
import type {
  KnitAppLabel,
  KnitChannelInput,
  KnitChannelName,
  KnitChannelNameOf,
  KnitChannelParams,
  KnitChannelsOf,
  KnitModelIdentity,
  KnitModelPermissions,
  KnitPermission,
  KnitPermissionInput,
  KnitResourceFilterField,
  KnitResourceFilterKey,
  KnitResourceRow,
  KnitResourceSlug,
  KnitResourcesOf,
  KnitTableNames,
  KnitTaskName,
  KnitTaskPayload,
  KnitTaskResult,
  KnitTasksOf,
} from '../../shared/knit-types'
import { defineChannel, publish } from '../../server/lib/realtime'
import { defineResource } from '../../server/lib/resources'
import { defineTask, enqueue, type TaskResultInfo } from '../../server/lib/tasks'

const post = pgTable('test_post', { id: serial('id').primaryKey(), title: text('title').notNull() })
const comment = pgTable('test_comment', {
  id: serial('id').primaryKey(),
  postId: integer('post_id').notNull(),
  body: text('body').notNull(),
})

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
type Expect<T extends true> = T

type Labels = 'shop' | 'shop_orders' | 'blog'

const sendMail = defineTask({
  name: 'mail.send',
  run: async (payload: { to: string }) => ({ sent: payload.to.length > 0, at: new Date() }),
})
const cleanup = defineTask({ name: 'mail.cleanup', run: () => undefined })
const taskModules = { 'mail/tasks': { sendMail, default: sendMail, cleanup, unrelated: 1 } }

const orderItems = defineChannel('orders:{orderId}:items:*:{itemId}', {
  authorize: ctx => ctx.params.orderId !== ctx.params.itemId,
})
const site = defineChannel('site', { authorize: 'public' })
const channelModules = { 'shop/channels': { orderItems, site } }

const comments = defineResource(comment, {
  slug: 'comments',
  filterFields: ['postId'],
  serialize: row => ({ id: row.id, body: row.body, at: new Date() }),
})
const posts = defineResource(post)
const resourceModules = { 'blog/comments': { default: comments }, 'blog/posts': { posts } }

type Tasks = KnitTasksOf<typeof taskModules>
type Channels = KnitChannelsOf<typeof channelModules>
type Resources = KnitResourcesOf<typeof resourceModules>

export type Cases = [
  // Permissions: the longest label wins, as `modelIdentity()` does at runtime.
  Expect<Equal<KnitModelIdentity<'shop_orders_item', Labels>, { app: 'shop_orders', model: 'item' }>>,
  Expect<Equal<KnitModelIdentity<'shop_product', Labels>, { app: 'shop', model: 'product' }>>,
  // `shop_orders` alone is the model `orders` of `shop` (a label needs a model after it).
  Expect<Equal<KnitModelIdentity<'shop_orders', Labels>, { app: 'shop', model: 'orders' }>>,
  // No registered label: the part before the first `_`, else the `general` app.
  Expect<Equal<KnitModelIdentity<'crm_lead_note', Labels>, { app: 'crm', model: 'lead_note' }>>,
  Expect<Equal<KnitModelIdentity<'settings', Labels>, { app: 'general', model: 'settings' }>>,
  Expect<Equal<
    KnitModelPermissions<'blog_post', Labels>,
    'blog.view_post' | 'blog.add_post' | 'blog.change_post' | 'blog.delete_post'
  >>,
  Expect<Equal<
    KnitModelPermissions<'shop_orders_item' | 'shop_product', Labels>,
    | `shop_orders.${'view' | 'add' | 'change' | 'delete'}_item`
    | `shop.${'view' | 'add' | 'change' | 'delete'}_product`
  >>,
  // Table names come from the tables, not from the export names; non-tables are skipped.
  Expect<Equal<KnitTableNames<{ post: typeof post, comment: typeof comment, other: number }>, 'test_post' | 'test_comment'>>,

  // Tasks: literal names, payload and (awaited) result.
  Expect<Equal<keyof Tasks, 'mail.send' | 'mail.cleanup'>>,
  Expect<Equal<Tasks['mail.send'], { payload: { to: string }, result: { sent: boolean, at: Date } }>>,

  // Channels: params from `{name}` segments; `*` adds nothing.
  Expect<Equal<keyof Channels, 'orders:{orderId}:items:*:{itemId}' | 'site'>>,
  Expect<Equal<Channels['orders:{orderId}:items:*:{itemId}'], { orderId: string, itemId: string }>>,
  Expect<Equal<KnitChannelParams<'site'>, Record<never, string>>>,
  Expect<Equal<KnitChannelParams<string>, Record<string, string>>>,
  Expect<Equal<KnitChannelNameOf<'orders:{orderId}:items:*:{itemId}'>, `orders:${string}:items:${string}:${string}`>>,
  Expect<Equal<KnitChannelNameOf<'site'>, 'site'>>,

  // Resources: the literal slug (the table name without one), filter fields, serialized rows.
  Expect<Equal<keyof Resources, 'comments' | 'test_post'>>,
  Expect<Equal<Resources['comments']['filterFields'], 'postId'>>,
  Expect<Equal<Resources['comments']['row'], { id: number, body: string, at: string }>>,
  Expect<Equal<Resources['comments']['table'], typeof comment>>,
  Expect<Equal<Resources['test_post']['row']['title'], string>>,
  // No `filterFields`: nothing is filterable.
  Expect<Equal<Resources['test_post']['filterFields'], never>>,

  // Empty barrels (a project without tasks, channels or resources): no keys, and the name
  // types built on them fall back to `string` (asserted below for this program).
  Expect<Equal<keyof KnitTasksOf<Record<never, never>>, never>>,
  Expect<Equal<keyof KnitChannelsOf<Record<never, never>>, never>>,
  Expect<Equal<keyof KnitResourcesOf<Record<never, never>>, never>>,
  // A barrel whose modules export nothing relevant behaves the same.
  Expect<Equal<keyof KnitTasksOf<{ 'app/file': { helper: number } }>, never>>,
  // A project whose only resource has no `filterFields`.
  Expect<Equal<KnitResourcesOf<{ 'blog/posts': { posts: typeof posts } }>['test_post']['filterFields'], never>>,
  Expect<Equal<KnitResourceFilterKey<never>, never>>,
  Expect<Equal<KnitResourceFilterKey<'postId'>, 'postId' | `postId__${string}`>>,
  Expect<Equal<KnitResourceFilterKey<string>, string>>,
  Expect<Equal<KnitResourceFilterField<'anything'>, string>>,

  // Outside a project (this program): permissive strings, never `never`.
  Expect<Equal<KnitAppLabel, string>>,
  Expect<Equal<KnitPermission, string>>,
  Expect<Equal<KnitTaskName, string>>,
  Expect<Equal<KnitChannelName, string>>,
  Expect<Equal<KnitResourceSlug, string>>,
  Expect<Equal<KnitChannelInput<'anything:goes'>, 'anything:goes'>>,
  Expect<Equal<KnitTaskPayload<'any.task'>, unknown>>,
  Expect<Equal<KnitTaskResult<'any.task'>, unknown>>,
  Expect<Equal<KnitResourceRow<'anything'>, Record<string, unknown>>>,
  Expect<Equal<string extends KnitPermissionInput ? true : false, true>>,
]

/** Never called: the fallback signatures have to accept what untyped code passes today. */
export async function fallbackCallSites(name: string): Promise<void> {
  const byName: TaskResultInfo = await enqueue('any.task', { any: 'payload' })
  await enqueue('any.task')
  await enqueue(name, 1)
  const byTask = await enqueue(sendMail, { to: 'a@b.c' })
  // The result crossed a JSON boundary: the date is a string.
  const at: string | undefined = byTask.result?.at
  // @ts-expect-error wrong payload for the task object
  await enqueue(sendMail, { to: 1 })
  await publish('any:channel', 'created', { id: 1 })
  await publish(name, 'created', { id: 1 })
  void [byName, at]
}

describe('project-wide types', () => {
  it('derives the same permission string as modelPermission() does at runtime', () => {
    const before = getAppLabels()
    setAppLabels(['shop', 'shop_orders', 'blog'])
    try {
      const item: KnitModelPermissions<'shop_orders_item', Labels> = 'shop_orders.change_item'
      const product: KnitModelPermissions<'shop_product', Labels> = 'shop.view_product'
      const orders: KnitModelPermissions<'shop_orders', Labels> = 'shop.delete_orders'
      const lead: KnitModelPermissions<'crm_lead_note', Labels> = 'crm.add_lead_note'
      const settings: KnitModelPermissions<'settings', Labels> = 'general.view_settings'
      expect(modelPermission('shop_orders_item', 'change')).toBe(item)
      expect(modelPermission('shop_product', 'view')).toBe(product)
      expect(modelPermission('shop_orders', 'delete')).toBe(orders)
      expect(modelPermission('crm_lead_note', 'add')).toBe(lead)
      expect(modelPermission('settings', 'view')).toBe(settings)
    }
    finally {
      setAppLabels(before)
    }
  })

  it('keeps the literal names on the definitions', () => {
    expect(sendMail.definition.name).toBe('mail.send')
    expect(orderItems.name).toBe('orders:{orderId}:items:*:{itemId}')
    expect(comments.slug).toBe('comments')
    expect(posts.slug).toBe('test_post')
    expect(Object.keys({ taskModules, channelModules, resourceModules, site, cleanup })).toHaveLength(5)
  })
})
