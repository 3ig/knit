<script lang="ts">
/**
 * Renders a component from a layer's `app/admin/` folder by name (`ColorPicker` → `<AdminColorPicker>`),
 * passing every attribute and listener on (so `v-model` works). A name no layer provides shows a
 * placeholder in development and nothing in production; `pnpm manage check` reports it.
 *
 * It is also an error boundary: a card, panel, widget or cell component that throws (while it is set
 * up, rendered or handling an event) is replaced by a small inline error instead of taking the page
 * down: the component's name and the message in development, a neutral line in production.
 *
 * Written without a template because of the server: there, a child that throws while rendering
 * throws through its parent's render, where `onErrorCaptured` never sees it. So on the server the
 * child is rendered to a string of its own first (`ssrRender` below), and the error replaces it.
 */
import type { Component, ComponentInternalInstance, VNode } from 'vue'
import { UAlert } from '#components'
import { adminComponentName } from '#knit/admin-types'

/** What the server renderer collects: strings, nested buffers and promises of them. */
type Rendered = string | Rendered[] | Promise<Rendered[]>
type Push = (item: Rendered) => void

/** `vue/server-renderer`, as far as it is used here. */
interface ServerRenderer {
  ssrRenderComponent: (component: Component, props: Record<string, unknown> | null, children: null, parent: ComponentInternalInstance) => Rendered[] | Promise<Rendered[]>
  ssrRenderVNode: (push: Push, vnode: VNode, parent: ComponentInternalInstance) => void
}

/** The name this component is registered under: an extension with that name would render itself. */
const SELF = 'AdminExtension'

async function unroll(buffer: Rendered[]): Promise<string> {
  let html = ''
  for (const item of buffer) {
    const part = await item
    html += typeof part === 'string' ? part : await unroll(part)
  }
  return html
}

export default defineComponent({
  name: SELF,
  inheritAttrs: false,
  props: {
    /** Component name without the `Admin` prefix (as in the admin config). */
    name: { type: String, required: true },
  },
  setup(props, { attrs }) {
    const nuxtApp = useNuxtApp()
    const { t } = useI18n()
    const dev = import.meta.dev
    const registered = computed(() => adminComponentName(props.name))
    // `app/admin/` components are registered globally (see kernel/schema-module.ts).
    const component = computed<Component | undefined>(() => (registered.value === SELF ? undefined : nuxtApp.vueApp.component(registered.value)))

    // A failure on the server travels with the page, so the browser shows the same error instead of
    // rendering the component again over the server's markup. Nothing is stored unless it fails.
    const stateKey = `knit-admin-extension-${useId()}`
    const fromServer = useState<string | undefined>(stateKey)
    const failure = ref<string | undefined>(import.meta.client && nuxtApp.isHydrating ? fromServer.value : undefined)
    if (import.meta.client) onMounted(() => clearNuxtState(stateKey))

    function fail(error: unknown): void {
      failure.value = error instanceof Error ? error.message || error.name : String(error)
      if (import.meta.server) fromServer.value = dev ? failure.value : ''
    }

    onErrorCaptured((error, instance, info) => {
      fail(error)
      // Reported like any other component error (error tracking, the dev overlay's log), then stopped here.
      void nuxtApp.hooks.callHook('vue:error', error, instance, info)
      return false
    })
    watch(() => props.name, () => {
      failure.value = undefined
    })

    const compact = { root: 'p-2.5 gap-2', title: 'text-xs', description: 'text-xs break-words', icon: 'size-4' }
    const errorNode = (): VNode => h(UAlert, {
      'color': 'error',
      'variant': 'subtle',
      'icon': 'i-lucide-triangle-alert',
      'title': dev ? t('knit.admin.extension.failed', { name: registered.value }) : t('knit.admin.extension.unavailable'),
      ...(dev && failure.value ? { description: failure.value } : {}),
      'ui': compact,
      'role': 'alert',
      'data-admin-extension-error': '',
    })
    const missingNode = (): VNode | null => (dev
      ? h(UAlert, {
          color: 'warning',
          variant: 'subtle',
          icon: 'i-lucide-puzzle',
          title: t('knit.admin.extension.missing', { name: registered.value }),
          description: t('knit.admin.extension.missingHint', { file: `app/admin/${props.name.replace(/^Admin(?=[A-Z0-9])/, '')}.vue` }),
        })
      : null)

    /** In the browser: the component, or the error once one was captured. */
    function renderClient(): VNode | null {
      if (failure.value !== undefined) return errorNode()
      return component.value ? h(component.value, attrs) : missingNode()
    }

    /**
     * On the server: the component rendered on its own, replaced by the error if anything in it
     * throws. The renderer is imported here, and only in the server build: the browser never loads it.
     */
    const renderServer = import.meta.server
      ? (push: Push, parent: ComponentInternalInstance): void => {
          // @ts-ignore: Nuxt resolves `vue` for type checking but not this subpath; the build resolves both.
          const renderer = import('vue/server-renderer') as Promise<ServerRenderer>
          push(renderer.then(async ({ ssrRenderComponent, ssrRenderVNode }) => {
            const vnodeHtml = (node: VNode | null): Promise<string> => {
              if (!node) return Promise.resolve('<!---->')
              const buffer: Rendered[] = []
              ssrRenderVNode(item => buffer.push(item), node, parent)
              return unroll(buffer)
            }
            const target = component.value
            if (!target) return [await vnodeHtml(missingNode())]
            let html: string
            try {
              html = await unroll(await ssrRenderComponent(target, attrs, null, parent))
            }
            catch (error) {
              if (failure.value === undefined) fail(error)
              html = ''
            }
            // An error Vue handled itself (thrown in `setup`) reached `onErrorCaptured`: the markup is not to be trusted.
            return [failure.value === undefined ? html : await vnodeHtml(errorNode())]
          }))
        }
      : undefined

    return { renderClient, renderServer }
  },
  render() {
    return this.renderClient()
  },
  // Only the server build has this.
  ...(import.meta.server
    ? {
        ssrRender(ctx: { renderServer?: (push: Push, parent: ComponentInternalInstance) => void }, push: Push, parent: ComponentInternalInstance): void {
          ctx.renderServer?.(push, parent)
        },
      }
    : {}),
})
</script>
