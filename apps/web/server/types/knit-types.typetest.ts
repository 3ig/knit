/**
 * Type tests for the project-wide generated types (`Knit.Permission`, `Knit.Tasks`,
 * `Knit.Channels`), server side. Nothing imports this file, so it is never bundled; `pnpm typecheck`
 * (`nuxt typecheck`) compiles it. Every `@ts-expect-error` line must keep failing to compile.
 */
import { defineResource } from '@knit-framework/core/resources'
import { blogStats, wordCount } from '../../../../layers/example-blog/server/tasks/blog'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
type Expect<T extends true> = T
type Has<Union, Member> = Member extends Union ? true : false

export type PermissionCases = [
  // App labels come from the layers' `knit: { app }` (or their names).
  Expect<Equal<Knit.AppLabel, 'auth' | 'admin' | 'knit' | 'blog'>>,
  // Model permissions are derived from the table names: `blog_post` → `blog.<action>_post`.
  Expect<Has<Knit.Permission, 'blog.view_post' | 'blog.add_post' | 'blog.change_post' | 'blog.delete_post'>>,
  Expect<Has<Knit.Permission, 'blog.change_comment'>>,
  Expect<Has<Knit.Permission, 'auth.change_user'>>,
  // A typo is not a known permission…
  Expect<Equal<Has<Knit.Permission, 'blog.chnage_post'>, false>>,
  // …and neither is the wrong app for a model.
  Expect<Equal<Has<Knit.Permission, 'auth.change_post'>, false>>,
  // The union is closed (it did not degrade to `string`).
  Expect<Equal<string extends Knit.Permission ? true : false, false>>,
]

export type TaskCases = [
  Expect<Equal<keyof Knit.Tasks, 'blog.word-count' | 'blog.stats' | 'knit.prune-history' | 'knit.send-mail' | 'knit.prune-rate-limits'>>,
  Expect<Equal<Knit.Tasks['blog.word-count']['payload'], { postId: number }>>,
  Expect<Equal<Knit.Tasks['blog.word-count']['result'], { postId: number, title: string, words: number }>>,
  Expect<Equal<Knit.Tasks['blog.stats']['result'], { published: number, drafts: number }>>,
]

export type ChannelCases = [
  Expect<Equal<keyof Knit.Channels, 'comments:post:{id}'>>,
  Expect<Equal<Knit.Channels['comments:post:{id}'], { id: string }>>,
  Expect<Equal<Knit.ChannelName, `comments:post:${string}`>>,
]

declare const event: Parameters<typeof requirePermission>[0]
declare const session: Awaited<ReturnType<typeof requireAuth>>
declare const dynamicName: string
declare const postId: number

export async function permissions(): Promise<void> {
  await requirePermission(event, 'blog.change_post')
  await requirePermission(event, ['blog.change_post', 'blog.delete_comment'])
  // Custom permissions are only known at runtime, so any other string still compiles.
  await requirePermission(event, 'blog.publish_post')
  await requirePermission(event, 'blog.chnage_post')
  await hasPerm(session, 'blog.add_comment')
  await hasPerms(session, ['blog.add_comment', 'reports.export'])
  // @ts-expect-error a permission is a string
  await requirePermission(event, 42)
}

export async function tasks(): Promise<void> {
  // By name: the payload is checked and the result is typed.
  const counted = await enqueue('blog.word-count', { postId: 1 })
  const words: number | undefined = counted.result?.words
  const name: 'blog.word-count' = counted.name
  // `{}` is a valid payload for `blog.stats`, so it may be left out.
  const stats = await enqueue('blog.stats')
  const drafts: number | undefined = stats.result?.drafts
  await enqueue('blog.stats', {}, { runAt: new Date() })
  // By task object.
  const direct = await enqueue(wordCount, { postId: 1 })
  const title: string | undefined = direct.result?.title
  await enqueue(blogStats)
  // A name computed at runtime is not checked; its result is `unknown`.
  const dynamic = await enqueue(dynamicName, { anything: true })
  const untyped: unknown = dynamic.result

  // @ts-expect-error wrong payload for the task
  await enqueue('blog.stats', { wrong: true })
  // @ts-expect-error wrong payload type
  await enqueue('blog.word-count', { postId: 'one' })
  // @ts-expect-error the payload is required
  await enqueue('blog.word-count')
  // @ts-expect-error unknown task name
  await enqueue('nope.task')
  // @ts-expect-error wrong payload for the task object
  await enqueue(wordCount, { postId: 'one' })
  // @ts-expect-error not a field of the result
  void counted.result?.nope

  const info = await getTaskResult('some-id')
  if (info?.name === 'blog.stats') {
    const published: number | undefined = info.result?.published
    void published
  }
  const named = await getTaskResult<'blog.word-count'>('some-id')
  const count: number | undefined = named?.result?.words
  void [words, name, drafts, title, untyped, count]
}

export async function channels(): Promise<void> {
  await publish('comments:post:42', 'created', { id: 1 })
  await publish(`comments:post:${postId}`, 'created', { id: 1 })
  // A non-literal string is not checked at compile time.
  await publish(dynamicName, 'created', { id: 1 })
  // @ts-expect-error matches no declared channel
  await publish('comments:nope:1', 'created', { id: 1 })
  // @ts-expect-error matches no declared channel
  await publish(`nope:${postId}`, 'created', { id: 1 })

  defineChannel('orders:{orderId}:items:*:{itemId}', {
    authorize: [
      'staff',
      'blog.change_post',
      'shop.custom_permission',
      (ctx) => {
        const orderId: string = ctx.params.orderId
        const itemId: string = ctx.params.itemId
        // @ts-expect-error not a parameter of the pattern
        void ctx.params.nope
        return ctx.can('blog.change_post') && orderId !== itemId
      },
    ],
    filter: (_message, ctx) => ctx.params.orderId !== '',
  })
  // @ts-expect-error a rule is a level, a permission (`<app>.<codename>`) or a function
  defineChannel('site', { authorize: 'pubic' })

  broadcastModel(tables.comment, { channel: row => `comments:post:${row.postId}` })
  broadcastModel(tables.comment, { channel: row => [`comments:post:${row.postId}`] })
  broadcastModel(tables.comment, { channel: () => dynamicName })
  // @ts-expect-error matches no declared channel
  broadcastModel(tables.comment, { channel: row => `nope:${row.postId}` })
  // @ts-expect-error matches no declared channel
  broadcastModel(tables.comment, { channel: () => `nope:${postId}` })
}

export function resources(): void {
  const defined = defineResource(tables.comment, {
    filterFields: ['postId'],
    permissions: {
      list: 'public',
      create: 'blog.add_comment',
      update: ['staff', 'shop.custom_permission', ctx => ctx.can('blog.change_comment')],
      // @ts-expect-error a rule is a level, a permission (`<app>.<codename>`) or a function
      delete: 'nobody',
    },
  })
  // Without a `slug` the table name is the slug, as at runtime.
  const slug: 'blog_comment' = defined.slug
  void slug
}
