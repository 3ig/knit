/**
 * Stamps the request's CSP nonce on every head script/style/link tag unhead renders. The Nitro
 * plugin `knit-security.ts` stamps the finished document too; this one matters for streamed
 * responses, where Nuxt takes the nonce from the head tags and reuses it for later chunks.
 */
export default defineNuxtPlugin({
  name: 'knit:csp-nonce',
  enforce: 'pre',
  setup(nuxtApp) {
    const nonce = useRequestEvent()?.context.knitCspNonce
    const head = nuxtApp.ssrContext?.head
    if (!nonce || !head) return
    head.use({
      key: 'knit:csp-nonce',
      hooks: {
        'tags:afterResolve': ({ tags }: { tags: { tag: string, props: Record<string, unknown> }[] }) => {
          for (const tag of tags) {
            if (tag.tag === 'script' || tag.tag === 'style' || tag.tag === 'link') tag.props['nonce'] = nonce
          }
        },
      },
    })
  },
})
