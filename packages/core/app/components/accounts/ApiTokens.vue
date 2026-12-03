<script setup lang="ts">
/**
 * The "API tokens" section of the security page: the signed-in user's tokens, a form to create
 * one (shown once) and a button to revoke each. Rendered only while `knit.auth.apiTokens` is on.
 */
import type { ApiTokenCreated, ApiTokenList } from '../../../shared/api-tokens'

const { t, locale } = useI18n()
const toast = useToast()

const list = ref<ApiTokenList>({ tokens: [], canCreate: false, permissions: [], maxLifetime: 0 })
const name = ref('')
const expiresInDays = ref('')
const narrowed = ref(false)
const chosen = ref<string[]>([])
const created = ref<ApiTokenCreated | null>(null)
const confirming = ref<string | null>(null)
const busy = ref(false)

function fail(error: unknown, fallback: string): void {
  const data = (error as { data?: { message?: string, statusMessage?: string } } | null)?.data
  toast.add({ title: data?.message || data?.statusMessage || fallback, color: 'error', icon: 'i-lucide-circle-alert' })
}

async function load(): Promise<void> {
  try {
    list.value = await $fetch<ApiTokenList>('/api/_knit/tokens')
  }
  catch (error) {
    fail(error, t('knit.accounts.tokens.failed'))
  }
}

async function create(): Promise<void> {
  busy.value = true
  try {
    created.value = await $fetch<ApiTokenCreated>('/api/_knit/tokens', {
      method: 'POST',
      body: {
        name: name.value.trim(),
        permissions: narrowed.value ? chosen.value : null,
        expiresInDays: Number(expiresInDays.value) || null,
      },
    })
    name.value = ''
    expiresInDays.value = ''
    narrowed.value = false
    chosen.value = []
    await load()
  }
  catch (error) {
    fail(error, t('knit.accounts.tokens.failed'))
  }
  finally {
    busy.value = false
  }
}

async function revoke(id: string): Promise<void> {
  confirming.value = null
  try {
    await $fetch(`/api/_knit/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (created.value?.id === id) created.value = null
    toast.add({ title: t('knit.accounts.tokens.revoked'), color: 'success', icon: 'i-lucide-check' })
    await load()
  }
  catch (error) {
    fail(error, t('knit.accounts.tokens.failed'))
  }
}

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast.add({ title: t('knit.accounts.security.copied'), color: 'success', icon: 'i-lucide-check' })
  }
  catch {
    // No clipboard access: the token stays on screen to copy by hand.
  }
}

const expired = (iso: string | null): boolean => iso !== null && new Date(iso).getTime() <= Date.now()

onMounted(load)
</script>

<template>
  <section class="space-y-3" data-testid="api-tokens">
    <div>
      <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.accounts.tokens.title') }}</h2>
      <p class="text-sm text-muted">{{ t('knit.accounts.tokens.description') }}</p>
    </div>

    <UAlert
      v-if="created"
      color="success"
      variant="subtle"
      icon="i-lucide-key-round"
      :title="t('knit.accounts.tokens.createdTitle', { name: created.name })"
      :description="t('knit.accounts.tokens.createdDescription')"
      data-testid="api-token-created"
    >
      <template #actions>
        <code class="min-w-0 flex-1 break-all rounded bg-default px-2 py-1 text-xs" data-testid="api-token-value">{{ created.token }}</code>
        <UButton :label="t('knit.accounts.tokens.copy')" icon="i-lucide-copy" size="sm" color="neutral" variant="subtle" @click="copy(created.token)" />
        <UButton :label="t('knit.accounts.tokens.dismiss')" size="sm" color="neutral" variant="ghost" @click="created = null" />
      </template>
    </UAlert>

    <ul v-if="list.tokens.length" class="divide-y divide-default rounded-md border border-default">
      <li v-for="token in list.tokens" :key="token.id" class="flex flex-wrap items-center gap-2 p-3">
        <UIcon name="i-lucide-key-round" class="size-5 text-muted" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">
            {{ token.name }} <code class="text-xs text-muted">{{ token.start }}…</code>
          </p>
          <p class="text-xs text-muted">
            <span v-if="expired(token.expiresAt)" class="text-error">{{ t('knit.accounts.tokens.expired') }}</span>
            <span v-else-if="token.expiresAt">{{ t('knit.accounts.tokens.expires') }} <NuxtTime :datetime="new Date(token.expiresAt)" :locale="locale" date-style="medium" /></span>
            <span v-else>{{ t('knit.accounts.tokens.noExpiry') }}</span>
            ·
            <span v-if="token.lastUsedAt">{{ t('knit.accounts.tokens.lastUsed') }} <NuxtTime :datetime="new Date(token.lastUsedAt)" :locale="locale" date-style="medium" time-style="short" /></span>
            <span v-else>{{ t('knit.accounts.tokens.neverUsed') }}</span>
            ·
            <span>{{ token.permissions ? t('knit.accounts.tokens.narrowedTo', { count: token.permissions.length }, token.permissions.length) : t('knit.accounts.tokens.fullAccess') }}</span>
          </p>
        </div>
        <UButton :label="t('knit.accounts.tokens.revoke')" icon="i-lucide-ban" size="sm" color="error" variant="ghost" @click="confirming = token.id" />
        <div v-if="confirming === token.id" class="flex w-full flex-wrap items-center gap-2 rounded-md bg-error/10 p-2 text-sm">
          <span class="min-w-0 flex-1">{{ t('knit.accounts.tokens.revokeConfirm') }}</span>
          <UButton :label="t('knit.accounts.tokens.revoke')" size="sm" color="error" @click="revoke(token.id)" />
          <UButton :label="t('knit.common.cancel')" size="sm" color="neutral" variant="ghost" @click="confirming = null" />
        </div>
      </li>
    </ul>
    <p v-else class="text-sm text-muted">{{ t('knit.accounts.tokens.none') }}</p>

    <form v-if="list.canCreate" class="space-y-3" @submit.prevent="create">
      <div class="flex flex-wrap items-end gap-2">
        <UFormField :label="t('knit.accounts.tokens.name')" class="min-w-56 flex-1">
          <UInput v-model="name" :placeholder="t('knit.accounts.tokens.namePlaceholder')" class="w-full" required maxlength="100" data-testid="api-token-name" />
        </UFormField>
        <UFormField :label="t('knit.accounts.tokens.expiresIn')" v-bind="list.maxLifetime ? { help: t('knit.accounts.tokens.maxLifetime', { count: list.maxLifetime }, list.maxLifetime) } : {}" class="w-40">
          <UInput v-model="expiresInDays" type="number" min="1" :max="list.maxLifetime || 3650" :placeholder="list.maxLifetime ? String(list.maxLifetime) : t('knit.accounts.tokens.never')" class="w-full" />
        </UFormField>
        <UButton type="submit" :label="t('knit.accounts.tokens.create')" icon="i-lucide-plus" :loading="busy" :disabled="!name.trim() || (narrowed && !chosen.length)" data-testid="api-token-create" />
      </div>
      <div v-if="list.permissions.length" class="space-y-2">
        <UCheckbox v-model="narrowed" :label="t('knit.accounts.tokens.narrow')" :description="t('knit.accounts.tokens.narrowDescription')" />
        <USelectMenu v-if="narrowed" v-model="chosen" :items="list.permissions" multiple :placeholder="t('knit.accounts.tokens.choosePermissions')" class="w-full" />
      </div>
    </form>
    <p v-else class="text-sm text-muted">{{ t('knit.accounts.tokens.staffOnly') }}</p>
  </section>
</template>
