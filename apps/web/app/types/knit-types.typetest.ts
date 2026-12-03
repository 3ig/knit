/**
 * Type tests for the project-wide generated types (`Knit.Permission`, `Knit.Resources`,
 * `Knit.Channels`), client side. Nothing imports this file, so it is never bundled; `pnpm typecheck`
 * (`nuxt typecheck`) compiles it. Every `@ts-expect-error` line must keep failing to compile.
 */
import type { comment } from '../../../../layers/example-blog/server/database/schema'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
type Expect<T extends true> = T
type Has<Union, Member> = Member extends Union ? true : false

export type Cases = [
  Expect<Has<Knit.Permission, 'blog.change_post'>>,
  Expect<Equal<Has<Knit.Permission, 'blog.chnage_post'>, false>>,
  Expect<Equal<keyof Knit.Resources, 'comments' | 'posts'>>,
  Expect<Equal<Knit.Resources['comments']['table'], typeof comment>>,
  Expect<Equal<Knit.Resources['comments']['filterFields'], 'postId' | 'approved'>>,
  // Rows are what the resource's `serialize()` returns, as JSON (dates are strings).
  Expect<Equal<Knit.Resources['comments']['row']['author'], { id: string, name: string }>>,
  Expect<Equal<Knit.Resources['comments']['row']['createdAt'], string>>,
  // Without `serialize()`, the table's columns.
  Expect<Equal<Knit.Resources['posts']['row']['title'], string>>,
  Expect<Equal<keyof Knit.Channels, 'comments:post:{id}'>>,
  Expect<Equal<keyof Knit.Tasks, 'blog.word-count' | 'blog.stats' | 'knit.prune-history' | 'knit.send-mail' | 'knit.prune-rate-limits'>>,
]

declare const dynamicName: string
declare const postId: number

export function permissions(): void {
  const { can } = useAuth()
  can('blog.change_post')
  can(['blog.change_post', 'blog.delete_comment'])
  // Custom permissions are only known at runtime, so any other string still compiles.
  can('blog.publish_post')
  // @ts-expect-error a permission is a string
  can(42)
}

export async function resources(): Promise<void> {
  // No generic: the slug types rows, bodies and filters.
  const comments = useResource('comments')
  const list = comments.list({ filters: () => ({ postId, approved: true }) })
  const authorName: string | undefined = list.items.value[0]?.author.name
  const body: string | undefined = list.items.value[0]?.body
  comments.list({ filters: { postId__gte: 3 } })
  await comments.create({ postId, body: 'Nice post!', authorId: 'u1' })
  await comments.update(1, { body: 'Edited' })
  await comments.fetchPage({ postId, page: 2 })
  const one = await comments.get(1)
  const createdAt: string = one.createdAt

  // @ts-expect-error not one of the resource's filterFields
  comments.list({ filters: { body: 'x' } })
  // @ts-expect-error not a column of the table
  await comments.create({ nope: true })
  // @ts-expect-error wrong column type
  await comments.update(1, { body: 42 })
  // @ts-expect-error not a field of the row
  void one.nope
  // @ts-expect-error unknown resource slug
  useResource('nope')

  // `posts` has no serializer: rows are the table's columns.
  const posts = useResource('posts').list({ filters: { categoryId: 1 } })
  const postTitle: string | undefined = posts.items.value[0]?.title

  // The explicit form keeps working.
  const explicit = useResource<typeof comment, { author: { id: string, name: string } }>('comments')
  const explicitAuthor: string = (await explicit.get(1)).author.name
  // A slug computed at runtime: rows are plain records.
  const dynamic = await useResource(dynamicName).get(1)
  const record: Record<string, unknown> = dynamic
  void [authorName, body, createdAt, postTitle, explicitAuthor, record]
}

export function channels(): void {
  useRealtime('comments:post:42')
  useRealtime(() => `comments:post:${postId}`)
  useRealtime(() => (postId ? `comments:post:${postId}` : null))
  useRealtime(['comments:post:1', 'comments:post:2'])
  useRealtime(ref(dynamicName))
  useRealtimeModel({ refresh: () => undefined }, () => `comments:post:${postId}`)
  // Naming the event data type turns the channel check off.
  const typed = useRealtime<{ id: number }>(() => `comments:post:${postId}`, { onEvent: e => void e.data.id })
  const lastId: number | undefined = typed.lastEvent.value?.data.id
  const untyped: unknown = useRealtime('comments:post:1', { onEvent: e => void e.data }).lastEvent.value?.data
  void [lastId, untyped]
  // @ts-expect-error matches no declared channel
  useRealtime('comments:nope:1')
  // @ts-expect-error matches no declared channel
  useRealtime(['comments:post:1', 'site'])
  // @ts-expect-error matches no declared channel
  useRealtime(() => (postId ? `nope:${postId}` : null))
  // @ts-expect-error matches no declared channel
  useRealtime(() => `nope:${postId}`)
  // @ts-expect-error matches no declared channel
  useRealtimeModel({ refresh: () => undefined }, () => `nope:${postId}`)
}
