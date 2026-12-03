<script setup lang="ts">
/**
 * The Knit tab in Nuxt DevTools (dev only; mounted at `/__knit/devtools` by
 * kernel/devtools-module.ts). Reads `GET /api/_knit/dev/overview` every 2 seconds while the page is
 * shown: the browser tab is visible and, when framed, the DevTools panel is open on this tab.
 * A developer tool: English only.
 */
import type { TabsItem } from '@nuxt/ui'
import { DEVTOOLS_ACCESS_CONTEXT, DEVTOOLS_ROUTES, type DevMigrateResult, type DevToolsAccess, type DevOverview, type DevRunTaskResult, type RecentMail } from '../../shared/devtools'

definePageMeta({ layout: false })
useHead({ title: 'Knit DevTools' })

const POLL_MS = 2000

const data = ref<DevOverview | null>(null)
const loadError = ref<string | null>(null)
const tab = ref('models')
const toast = useToast()

function messageOf(error: unknown): string {
  const data = (error as { data?: { statusMessage?: string, message?: string } }).data
  return data?.statusMessage ?? data?.message ?? (error instanceof Error ? error.message : String(error))
}

// Whether this page load got the cookie its requests need (server/handlers/dev-tools-cookie.ts);
// `null` when the page was not rendered by the server for this load.
const access = useState<DevToolsAccess | null>('knit:devtools-access', () =>
  (import.meta.server ? (useRequestEvent()?.context[DEVTOOLS_ACCESS_CONTEXT] as DevToolsAccess | undefined) : undefined) ?? null)
const refused = computed(() => access.value !== null && access.value !== 'ok')
const refusedReason = computed(() => {
  if (access.value === 'remote') return 'This page was opened from another machine. The Knit tab only answers requests that come from the computer running the dev server.'
  if (access.value === 'cross-site') return 'This page was opened from another site. Open it from the app\'s own address.'
  return 'This page was opened under a host name the dev server does not know. The Knit tab only answers on localhost, 127.0.0.1 and [::1].'
})

let inFlight = false
async function refresh(): Promise<void> {
  if (inFlight) return
  inFlight = true
  try {
    data.value = await $fetch<DevOverview>(DEVTOOLS_ROUTES.overview)
    loadError.value = null
  }
  catch (error) {
    loadError.value = messageOf(error)
  }
  finally {
    inFlight = false
  }
}

// Polling runs only while someone can see the page. In the DevTools dock the page stays loaded
// while the panel is closed or another tab is open, so the browser tab being visible is not enough:
// the document must also be on screen (IntersectionObserver) and its frame must not be hidden.
const onScreen = ref(true)
function shown(): boolean {
  if (document.visibilityState !== 'visible' || !onScreen.value) return false
  try {
    const frame = window.frameElement
    if (frame && typeof frame.checkVisibility === 'function') return frame.checkVisibility({ visibilityProperty: true, opacityProperty: true })
  }
  catch {
    // Framed by another origin: the observer and the page's visibility decide.
  }
  return true
}

let timer: ReturnType<typeof setInterval> | undefined
let observer: IntersectionObserver | undefined
function refreshIfShown(): void {
  if (!refused.value && shown()) void refresh()
}
onMounted(() => {
  if (refused.value) return
  void refresh()
  timer = setInterval(refreshIfShown, POLL_MS)
  document.addEventListener('visibilitychange', refreshIfShown)
  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver((entries) => {
      const visible = entries.at(-1)?.isIntersecting ?? true
      const was = onScreen.value
      onScreen.value = visible
      if (visible && !was) refreshIfShown()
    })
    observer.observe(document.documentElement)
  }
})
onBeforeUnmount(() => {
  clearInterval(timer)
  observer?.disconnect()
  document.removeEventListener('visibilitychange', refreshIfShown)
})

// --- Actions ---

const running = ref<string | null>(null)
async function runTask(name: string): Promise<void> {
  running.value = name
  try {
    const result = await $fetch<DevRunTaskResult>(DEVTOOLS_ROUTES.runTask, { method: 'POST', body: { name } })
    toast.add({
      title: result.error ? `${name} failed` : `${name}: ${result.status}`,
      ...(result.error ? { description: result.error } : {}),
      color: result.error ? 'error' : 'success',
    })
    await refresh()
  }
  catch (error) {
    toast.add({ title: `Could not run ${name}`, description: messageOf(error), color: 'error' })
  }
  finally {
    running.value = null
  }
}

const migrating = ref(false)
async function applyMigrations(): Promise<void> {
  migrating.value = true
  try {
    const result = await $fetch<DevMigrateResult>(DEVTOOLS_ROUTES.migrate, { method: 'POST' })
    toast.add({ title: result.applied.length ? `Applied ${result.applied.length} migration(s)` : 'Nothing to apply', color: 'success' })
    await refresh()
  }
  catch (error) {
    toast.add({ title: 'Migrations failed', description: messageOf(error), color: 'error' })
  }
  finally {
    migrating.value = false
  }
}

// --- Mail detail ---

const openMail = ref<RecentMail | null>(null)
const mailOpen = computed({
  get: () => openMail.value !== null,
  set: (value: boolean) => {
    if (!value) openMail.value = null
  },
})

// --- Errors ---

const openErrors = ref(new Set<number>())
function toggleError(index: number): void {
  const next = new Set(openErrors.value)
  if (next.has(index)) next.delete(index)
  else next.add(index)
  openErrors.value = next
}

// --- View helpers ---

const tabs = computed<TabsItem[]>(() => {
  const d = data.value
  const count = (n: number | undefined): Pick<TabsItem, 'badge'> => (n ? { badge: n } : {})
  return [
    { label: 'Models', value: 'models', icon: 'i-lucide-database', ...count(d?.models.length) },
    { label: 'Routes', value: 'routes', icon: 'i-lucide-route', ...count(d ? d.routes.pages.length + d.routes.api.length : undefined) },
    { label: 'Tasks', value: 'tasks', icon: 'i-lucide-list-checks', ...count(d?.tasks.registered.length) },
    { label: 'Mail', value: 'mail', icon: 'i-lucide-mail', ...count(d?.mail.length) },
    { label: 'Realtime', value: 'realtime', icon: 'i-lucide-radio-tower', ...count(d?.realtime.channels.length) },
    { label: 'Errors', value: 'errors', icon: 'i-lucide-triangle-alert', ...(d?.errors.length ? { badge: { label: String(d.errors.length), color: 'error' as const, variant: 'subtle' as const } } : {}) },
  ]
})

const queueEntries = computed(() => Object.entries(data.value?.tasks.queue ?? {}))
const totalSubscribers = computed(() => (data.value?.realtime.channels ?? []).reduce((sum, c) => sum + c.subscribers, 0))

function time(value: string): string {
  return new Date(value).toLocaleTimeString()
}

function methodColor(method: string): 'success' | 'info' | 'warning' | 'error' | 'neutral' {
  if (method === 'GET') return 'success'
  if (method === 'POST') return 'info'
  if (method === 'PATCH' || method === 'PUT') return 'warning'
  if (method === 'DELETE') return 'error'
  return 'neutral'
}
</script>

<template>
  <div class="min-h-screen bg-default text-default">
    <header class="sticky top-0 z-10 flex items-center gap-3 border-b border-default bg-default/90 px-4 py-2 backdrop-blur">
      <UIcon name="i-lucide-spool" class="size-5 text-primary" />
      <h1 class="font-semibold">
        Knit
      </h1>
      <span class="text-xs text-muted">dev server</span>
      <div class="ms-auto flex items-center gap-2">
        <span v-if="loadError && !refused" class="text-xs text-error">{{ loadError }}</span>
        <span v-else-if="data" class="flex items-center gap-1.5 text-xs text-muted">
          <span class="size-1.5 rounded-full bg-success" />
          Updated {{ time(data.generatedAt) }}
        </span>
        <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" size="sm" aria-label="Refresh" @click="refresh()" />
        <UColorModeButton size="sm" />
      </div>
    </header>

    <main class="space-y-4 p-4">
      <UAlert
        v-if="refused"
        color="warning"
        variant="subtle"
        icon="i-lucide-shield-alert"
        title="The Knit tab is not available here"
      >
        <template #description>
          <p>{{ refusedReason }}</p>
          <p v-if="access !== 'cross-site'" class="mt-1">
            To use it under another host name (a tunnel, a dev container, a name on your network), list the name in
            <code class="font-mono">NUXT_KNIT_DEV_ALLOWED_HOSTS</code>, for example
            <code class="font-mono">NUXT_KNIT_DEV_ALLOWED_HOSTS=myapp.test</code>, and restart the dev server.
          </p>
        </template>
      </UAlert>

      <div v-else-if="!data && !loadError" class="flex items-center gap-2 text-sm text-muted">
        <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
        Loading…
      </div>

      <template v-if="data">
        <!-- Migrations -->
        <UAlert
          v-if="data.migrations.error"
          color="error"
          variant="subtle"
          icon="i-lucide-database-zap"
          title="Migration status unavailable"
          :description="data.migrations.error"
        />
        <UAlert
          v-else-if="data.migrations.pending.length"
          color="warning"
          variant="subtle"
          icon="i-lucide-database-zap"
          :title="`${data.migrations.pending.length} pending migration(s)`"
          :description="data.migrations.pending.join(', ')"
          :actions="[{ label: 'Apply', color: 'warning', variant: 'solid', loading: migrating, onClick: applyMigrations }]"
        />
        <p v-else class="flex items-center gap-1.5 text-xs text-muted">
          <UIcon name="i-lucide-database" class="size-3.5" />
          {{ data.migrations.entries.length }} migration(s), all applied.
        </p>

        <UTabs v-model="tab" :items="tabs" :content="false" variant="link" size="sm" class="w-full" />

        <!-- Models -->
        <section v-if="tab === 'models'" class="overflow-x-auto rounded-lg border border-default">
          <table class="w-full text-sm">
            <thead class="bg-elevated text-left text-xs text-muted">
              <tr>
                <th class="px-3 py-2 font-medium">
                  Table
                </th>
                <th class="px-3 py-2 font-medium">
                  Admin
                </th>
                <th class="px-3 py-2 text-right font-medium">
                  Fields
                </th>
                <th class="px-3 py-2 font-medium">
                  Options
                </th>
                <th class="px-3 py-2 text-right font-medium">
                  Rows
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-default">
              <tr v-for="m in data.models" :key="m.table">
                <td class="px-3 py-2">
                  <div class="font-mono text-xs">
                    {{ m.table }}
                  </div>
                  <div class="text-xs text-muted">
                    {{ m.name }}
                  </div>
                </td>
                <td class="px-3 py-2">
                  <a v-if="m.adminSlug" :href="`/admin/${m.adminSlug}`" target="_blank" class="font-mono text-xs text-primary hover:underline">/admin/{{ m.adminSlug }}</a>
                  <span v-else class="text-xs text-dimmed">not registered</span>
                </td>
                <td class="px-3 py-2 text-right tabular-nums">
                  {{ m.fields }}
                </td>
                <td class="px-3 py-2">
                  <div class="flex flex-wrap gap-1">
                    <UBadge v-if="m.policy" label="policy" size="sm" color="primary" variant="subtle" />
                    <UBadge v-if="m.softDelete" :label="`soft delete: ${m.softDelete}`" size="sm" color="warning" variant="subtle" />
                    <UBadge v-if="m.history" label="history" size="sm" color="info" variant="subtle" />
                    <UBadge v-if="m.search" :label="`search: ${m.search}`" size="sm" color="success" variant="subtle" />
                  </div>
                </td>
                <td class="px-3 py-2 text-right tabular-nums">
                  <span v-if="m.rows === null" class="text-xs text-dimmed">no table</span>
                  <span v-else-if="m.rowsApproximate" title="Estimated from the table's statistics; exact for small tables">~{{ m.rows.toLocaleString() }}</span>
                  <span v-else>{{ m.rows.toLocaleString() }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <!-- Routes -->
        <section v-else-if="tab === 'routes'" class="space-y-6">
          <div>
            <h2 class="mb-2 text-sm font-semibold">
              Pages <span class="font-normal text-muted">({{ data.routes.pages.length }})</span>
            </h2>
            <div class="overflow-x-auto rounded-lg border border-default">
              <table class="w-full text-sm">
                <tbody class="divide-y divide-default">
                  <tr v-for="p in data.routes.pages" :key="`${p.path} ${p.file}`">
                    <td class="px-3 py-1.5 font-mono text-xs">
                      {{ p.path }}
                    </td>
                    <td class="px-3 py-1.5 font-mono text-xs text-muted">
                      {{ p.file }}
                    </td>
                    <td class="px-3 py-1.5 text-right">
                      <UBadge :label="p.layer || 'app'" size="sm" color="neutral" variant="outline" />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h2 class="mb-2 text-sm font-semibold">
              Server routes <span class="font-normal text-muted">({{ data.routes.api.length }})</span>
            </h2>
            <div class="overflow-x-auto rounded-lg border border-default">
              <table class="w-full text-sm">
                <tbody class="divide-y divide-default">
                  <tr v-for="r in data.routes.api" :key="`${r.method} ${r.path}`">
                    <td class="w-20 px-3 py-1.5">
                      <UBadge :label="r.method" size="sm" :color="methodColor(r.method)" variant="subtle" class="font-mono" />
                    </td>
                    <td class="px-3 py-1.5">
                      <div class="font-mono text-xs">
                        {{ r.path }}
                      </div>
                      <div v-if="r.summary" class="text-xs text-muted">
                        {{ r.summary }}
                      </div>
                    </td>
                    <td class="px-3 py-1.5 text-xs">
                      <span v-if="r.permission" class="font-mono">{{ r.permission }}</span>
                    </td>
                    <td class="px-3 py-1.5 font-mono text-xs text-muted">
                      {{ r.file }}
                    </td>
                    <td class="px-3 py-1.5 text-right">
                      <UBadge :label="r.source === 'file' ? r.layer : r.layer ? `${r.layer} (module)` : 'module'" size="sm" color="neutral" variant="outline" />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h2 class="mb-2 text-sm font-semibold">
              Resources <span class="font-normal text-muted">({{ data.routes.resources.length }})</span>
            </h2>
            <p v-if="!data.routes.resources.length" class="text-sm text-muted">
              No resources. Add one with <code class="font-mono">pnpm manage generate resource &lt;app&gt; &lt;name&gt;</code>.
            </p>
            <div v-else class="overflow-x-auto rounded-lg border border-default">
              <table class="w-full text-sm">
                <thead class="bg-elevated text-left text-xs text-muted">
                  <tr>
                    <th class="px-3 py-2 font-medium">
                      URL
                    </th>
                    <th v-for="action in ['list', 'retrieve', 'create', 'update', 'delete']" :key="action" class="px-3 py-2 font-medium">
                      {{ action }}
                    </th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-default">
                  <tr v-for="r in data.routes.resources" :key="r.slug">
                    <td class="px-3 py-1.5">
                      <div class="font-mono text-xs">
                        {{ r.url }}
                      </div>
                      <div class="font-mono text-xs text-muted">
                        {{ r.table }}
                      </div>
                    </td>
                    <td v-for="action in ['list', 'retrieve', 'create', 'update', 'delete']" :key="action" class="px-3 py-1.5 font-mono text-xs" :class="r.permissions[action] === 'denied' ? 'text-dimmed' : ''">
                      {{ r.permissions[action] }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h2 class="mb-2 text-sm font-semibold">
              Endpoints <span class="font-normal text-muted">({{ data.routes.endpoints.length }})</span>
            </h2>
            <p v-if="!data.routes.endpoints.length" class="text-sm text-muted">
              No routes declared with <code class="font-mono">defineEndpoint()</code>.
            </p>
            <div v-else class="overflow-x-auto rounded-lg border border-default">
              <table class="w-full text-sm">
                <tbody class="divide-y divide-default">
                  <tr v-for="e in data.routes.endpoints" :key="`${e.method} ${e.path}`">
                    <td class="w-20 px-3 py-1.5">
                      <UBadge :label="e.method" size="sm" :color="methodColor(e.method)" variant="subtle" class="font-mono" />
                    </td>
                    <td class="px-3 py-1.5">
                      <div class="font-mono text-xs">
                        {{ e.path }}
                      </div>
                      <div v-if="e.summary" class="text-xs text-muted">
                        {{ e.summary }}
                      </div>
                    </td>
                    <td class="px-3 py-1.5 font-mono text-xs">
                      {{ e.permission }}
                    </td>
                    <td class="px-3 py-1.5 font-mono text-xs text-muted">
                      {{ e.file }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- Tasks -->
        <section v-else-if="tab === 'tasks'" class="space-y-6">
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <span class="text-muted">Backend</span>
            <UBadge :label="data.tasks.backend" size="sm" color="neutral" variant="outline" />
            <template v-if="queueEntries.length">
              <span class="ms-4 text-muted">Queue</span>
              <UBadge v-for="[status, n] in queueEntries" :key="status" :label="`${status}: ${n}`" size="sm" :color="status === 'failed' && n ? 'error' : 'neutral'" variant="subtle" />
            </template>
          </div>

          <div>
            <h2 class="mb-2 text-sm font-semibold">
              Registered <span class="font-normal text-muted">({{ data.tasks.registered.length }})</span>
            </h2>
            <p v-if="!data.tasks.registered.length" class="text-sm text-muted">
              No tasks. Add one with <code class="font-mono">pnpm manage generate task &lt;app&gt; &lt;name&gt;</code>.
            </p>
            <div v-else class="overflow-x-auto rounded-lg border border-default">
              <table class="w-full text-sm">
                <tbody class="divide-y divide-default">
                  <tr v-for="t in data.tasks.registered" :key="t.name">
                    <td class="px-3 py-1.5">
                      <div class="font-mono text-xs">
                        {{ t.name }}
                      </div>
                      <div v-if="t.description" class="text-xs text-muted">
                        {{ t.description }}
                      </div>
                    </td>
                    <td class="px-3 py-1.5 text-xs">
                      <span v-if="t.schedule" class="flex items-center gap-1 font-mono">
                        <UIcon name="i-lucide-clock" class="size-3.5 text-muted" />
                        {{ t.schedule }}<span v-if="t.timezone" class="text-muted"> ({{ t.timezone }})</span>
                      </span>
                    </td>
                    <td class="px-3 py-1.5 text-right">
                      <UButton
                        label="Run now"
                        icon="i-lucide-play"
                        size="xs"
                        color="neutral"
                        variant="outline"
                        :loading="running === t.name"
                        :disabled="running !== null && running !== t.name"
                        @click="runTask(t.name)"
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h2 class="mb-2 text-sm font-semibold">
              Recent runs <span class="font-normal text-muted">(this process)</span>
            </h2>
            <p v-if="!data.tasks.runs.length" class="text-sm text-muted">
              No runs yet.
            </p>
            <div v-else class="overflow-x-auto rounded-lg border border-default">
              <table class="w-full text-sm">
                <tbody class="divide-y divide-default">
                  <tr v-for="(run, i) in data.tasks.runs" :key="`${run.time}-${i}`">
                    <td class="w-24 px-3 py-1.5 text-xs text-muted tabular-nums">
                      {{ time(run.time) }}
                    </td>
                    <td class="px-3 py-1.5 font-mono text-xs">
                      {{ run.name }}
                    </td>
                    <td class="px-3 py-1.5">
                      <UBadge :label="run.ok ? 'ok' : 'failed'" size="sm" :color="run.ok ? 'success' : 'error'" variant="subtle" />
                      <span v-if="run.attempt > 1" class="ms-2 text-xs text-muted">attempt {{ run.attempt }}</span>
                    </td>
                    <td class="px-3 py-1.5 text-right text-xs text-muted tabular-nums">
                      {{ run.ms }} ms
                    </td>
                    <td class="max-w-md truncate px-3 py-1.5 text-xs text-error" :title="run.error">
                      {{ run.error }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- Mail -->
        <section v-else-if="tab === 'mail'">
          <p v-if="!data.mail.length" class="text-sm text-muted">
            No mail sent since the dev server started. Try <code class="font-mono">pnpm manage sendtestemail you@example.com</code>.
          </p>
          <div v-else class="overflow-x-auto rounded-lg border border-default">
            <table class="w-full text-sm">
              <tbody class="divide-y divide-default">
                <tr v-for="(mail, i) in data.mail" :key="`${mail.time}-${i}`" class="cursor-pointer hover:bg-elevated/50" @click="openMail = mail">
                  <td class="w-24 px-3 py-1.5 text-xs text-muted tabular-nums">
                    {{ time(mail.time) }}
                  </td>
                  <td class="px-3 py-1.5">
                    {{ mail.subject }}
                  </td>
                  <td class="px-3 py-1.5 text-xs text-muted">
                    {{ mail.to.join(', ') }}
                  </td>
                  <td class="px-3 py-1.5 text-right">
                    <UBadge :label="mail.mailer" size="sm" color="neutral" variant="outline" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Realtime -->
        <section v-else-if="tab === 'realtime'" class="space-y-4">
          <div class="flex flex-wrap items-center gap-2 text-sm">
            <span class="text-muted">Backend</span>
            <UBadge :label="data.realtime.backend" size="sm" color="neutral" variant="outline" />
            <span class="ms-4 text-muted">Subscriptions in this process</span>
            <span class="tabular-nums">{{ totalSubscribers }}</span>
          </div>
          <p v-if="!data.realtime.channels.length" class="text-sm text-muted">
            No channels. Add one with <code class="font-mono">pnpm manage generate channel &lt;app&gt; &lt;name&gt;</code>.
          </p>
          <div v-else class="overflow-x-auto rounded-lg border border-default">
            <table class="w-full text-sm">
              <thead class="bg-elevated text-left text-xs text-muted">
                <tr>
                  <th class="px-3 py-2 font-medium">
                    Channel
                  </th>
                  <th class="px-3 py-2 font-medium">
                    Who may subscribe
                  </th>
                  <th class="px-3 py-2 font-medium">
                    Active
                  </th>
                  <th class="px-3 py-2 text-right font-medium">
                    Subscribers
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-default">
                <tr v-for="c in data.realtime.channels" :key="c.name">
                  <td class="px-3 py-1.5">
                    <div class="font-mono text-xs">
                      {{ c.name }}
                    </div>
                    <div v-if="c.description" class="text-xs text-muted">
                      {{ c.description }}
                    </div>
                  </td>
                  <td class="px-3 py-1.5 font-mono text-xs">
                    {{ c.authorize }}
                  </td>
                  <td class="px-3 py-1.5">
                    <div class="flex flex-wrap gap-1">
                      <UBadge v-for="a in c.active" :key="a.name" :label="`${a.name} · ${a.subscribers}`" size="sm" color="neutral" variant="subtle" class="font-mono" />
                    </div>
                  </td>
                  <td class="px-3 py-1.5 text-right tabular-nums" :class="c.subscribers ? 'font-semibold' : 'text-dimmed'">
                    {{ c.subscribers }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <UAlert
            v-if="data.realtime.undeclared.length"
            color="warning"
            variant="subtle"
            title="Subscriptions on undeclared channels"
            :description="data.realtime.undeclared.map(u => `${u.name} (${u.subscribers})`).join(', ')"
          />
        </section>

        <!-- Errors -->
        <section v-else-if="tab === 'errors'">
          <p v-if="!data.errors.length" class="text-sm text-muted">
            No server errors since the dev server started.
          </p>
          <ul v-else class="divide-y divide-default rounded-lg border border-default">
            <li v-for="(e, i) in data.errors" :key="`${e.time}-${i}`" class="p-3">
              <button type="button" class="flex w-full items-start gap-3 text-left" @click="toggleError(i)">
                <UIcon :name="openErrors.has(i) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="mt-0.5 size-4 shrink-0 text-muted" />
                <span class="w-20 shrink-0 text-xs text-muted tabular-nums">{{ time(e.time) }}</span>
                <UBadge :label="String(e.status)" size="sm" color="error" variant="subtle" class="shrink-0" />
                <span class="min-w-0 flex-1">
                  <span class="block break-words text-sm">{{ e.message }}</span>
                  <span v-if="e.method || e.path" class="block font-mono text-xs text-muted">{{ e.method }} {{ e.path }}</span>
                </span>
              </button>
              <div v-if="openErrors.has(i)" class="mt-2 space-y-2 ps-7">
                <p v-if="e.hint" class="flex items-start gap-1.5 text-sm">
                  <UIcon name="i-lucide-lightbulb" class="mt-0.5 size-4 shrink-0 text-warning" />
                  {{ e.hint }}
                </p>
                <a v-if="e.code && e.docsUrl" :href="e.docsUrl" target="_blank" rel="noopener" class="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline">
                  {{ e.code }}
                  <UIcon name="i-lucide-external-link" class="size-3" />
                </a>
                <span v-else-if="e.code" class="font-mono text-xs">{{ e.code }}</span>
                <pre v-if="e.stack" class="max-h-80 overflow-auto rounded-md bg-elevated p-3 font-mono text-xs leading-relaxed">{{ e.stack }}</pre>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </main>

    <UModal v-model:open="mailOpen" :title="openMail?.subject ?? ''" :ui="{ content: 'sm:max-w-3xl' }">
      <template #body>
        <div v-if="openMail" class="space-y-4">
          <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt class="text-muted">
              From
            </dt>
            <dd>{{ openMail.from }}</dd>
            <dt class="text-muted">
              To
            </dt>
            <dd>{{ openMail.to.join(', ') }}</dd>
            <template v-if="openMail.cc.length">
              <dt class="text-muted">
                Cc
              </dt>
              <dd>{{ openMail.cc.join(', ') }}</dd>
            </template>
            <template v-if="openMail.bcc.length">
              <dt class="text-muted">
                Bcc
              </dt>
              <dd>{{ openMail.bcc.join(', ') }}</dd>
            </template>
            <dt class="text-muted">
              Sent
            </dt>
            <dd>{{ time(openMail.time) }} via {{ openMail.mailer }}</dd>
          </dl>
          <div v-if="openMail.html">
            <h3 class="mb-1 text-xs font-medium text-muted">
              HTML
            </h3>
            <!-- Sandboxed: no scripts, no same-origin access. Light background, as mail clients render it. -->
            <iframe :srcdoc="openMail.html" sandbox="" title="HTML body" class="h-96 w-full rounded-md border border-default bg-white" />
          </div>
          <div v-if="openMail.text">
            <h3 class="mb-1 text-xs font-medium text-muted">
              Text
            </h3>
            <pre class="max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-elevated p-3 font-mono text-xs">{{ openMail.text }}</pre>
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>
