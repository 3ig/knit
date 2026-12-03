<script setup lang="ts">
import { renderSVG } from 'uqr'
import { SOCIAL_PROVIDER_INFO, OIDC_PROVIDER_ID, type SocialProviderId } from '../../../shared/sign-in'

definePageMeta({ layout: false, middleware: 'auth' })

const { t, locale } = useI18n()
useHead({ title: () => t('knit.accounts.security.title') })

const route = useRoute()
const toast = useToast()
const auth = useAuth()
const { client, user, session, isStaff } = auth
const { data: options } = await useSignInOptions()

const enrol = computed(() => route.query['enrol'] === '1')
const returnTo = computed(() => accountsSafeRedirect(route.query['redirect'], '/admin'))

function fail(message: string | undefined, fallback: string): void {
  toast.add({ title: message || fallback, color: 'error', icon: 'i-lucide-circle-alert' })
}
function done(title: string): void {
  toast.add({ title, color: 'success', icon: 'i-lucide-check' })
}

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    done(t('knit.accounts.security.copied'))
  }
  catch {
    fail(undefined, t('knit.accounts.security.copyFailed'))
  }
}
/** Saves the backup codes as a text file named after the site, so they can be kept offline. */
function downloadBackupCodes(): void {
  const url = URL.createObjectURL(new Blob([`${backupCodes.value.join('\n')}\n`], { type: 'text/plain' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `${location.hostname}-backup-codes.txt` })
  a.click()
  URL.revokeObjectURL(url)
}
/** The secret in groups of four, easier to type into an authenticator app. */
const groupedSecret = computed(() => setup.value?.secret.match(/.{1,4}/g)?.join(' ') ?? '')

// --- Connected accounts (also tells whether the user has a password) ---------------------------

interface LinkedAccount { id: string, providerId: string, accountId: string, createdAt: Date | string }
const accounts = ref<LinkedAccount[]>([])
async function loadAccounts(): Promise<void> {
  const { data } = await client.listAccounts()
  accounts.value = (data ?? []) as LinkedAccount[]
}
const hasPassword = computed(() => accounts.value.some(a => a.providerId === 'credential'))

function providerLabel(id: string): string {
  if (id === 'credential') return t('knit.accounts.security.password')
  if (id === OIDC_PROVIDER_ID) return options.value.oidc?.label ?? id
  return SOCIAL_PROVIDER_INFO[id as SocialProviderId]?.label ?? id
}
function providerIcon(id: string): string {
  if (id === 'credential') return 'i-lucide-lock-keyhole'
  if (id === OIDC_PROVIDER_ID) return 'i-lucide-key-round'
  return SOCIAL_PROVIDER_INFO[id as SocialProviderId]?.icon ?? 'i-lucide-link'
}
const linkable = computed(() => [
  ...options.value.providers.map(p => p.id),
  ...(options.value.oidc ? [OIDC_PROVIDER_ID] : []),
].filter(id => !accounts.value.some(a => a.providerId === id)))

async function link(provider: string): Promise<void> {
  const { error } = await client.linkSocial({ provider, callbackURL: '/accounts/security' })
  if (error) fail(error.message, t('knit.accounts.security.linkFailed'))
}
async function unlink(account: LinkedAccount): Promise<void> {
  const { error } = await client.unlinkAccount({ accountId: account.id })
  if (error) return fail(error.message, t('knit.accounts.security.unlinkFailed'))
  done(t('knit.accounts.security.unlinked', { provider: providerLabel(account.providerId) }))
  await loadAccounts()
}

// --- Two-factor authentication -----------------------------------------------------------------

const twoFactorOn = computed(() => Boolean(user.value?.twoFactorEnabled))
/** Staff must keep two-factor on here: turning it off locks them out of the admin. */
const staffNeedsTwoFactor = computed(() => options.value.twoFactor === 'staff' && isStaff.value)
const password = ref('')
const busy = ref(false)
/** Set while enrolling: the QR code, the secret for manual entry, and the backup codes. */
const setup = ref<{ svg: string, secret: string, uri: string } | null>(null)
const backupCodes = ref<string[]>([])
const confirmCode = ref('')

function secretOf(uri: string): string {
  try {
    return new URL(uri).searchParams.get('secret') ?? ''
  }
  catch {
    return ''
  }
}

async function startEnrolment(): Promise<void> {
  busy.value = true
  try {
    const { data, error } = await auth.enableTwoFactor(password.value || undefined)
    if (error || !data || !('totpURI' in data)) return fail(error?.message, t('knit.accounts.security.twoFactorFailed'))
    setup.value = { svg: renderSVG(data.totpURI, { border: 2 }), secret: secretOf(data.totpURI), uri: data.totpURI }
    backupCodes.value = data.backupCodes
    password.value = ''
  }
  finally {
    busy.value = false
  }
}

async function finishEnrolment(): Promise<void> {
  busy.value = true
  try {
    const { error } = await auth.confirmTwoFactor(confirmCode.value.replace(/\s+/g, ''))
    if (error) return fail(error.message, t('knit.accounts.twoFactor.invalid'))
    setup.value = null
    confirmCode.value = ''
    done(t('knit.accounts.security.twoFactorEnabled'))
  }
  finally {
    busy.value = false
  }
}

async function turnOff(): Promise<void> {
  busy.value = true
  try {
    const { error } = await auth.disableTwoFactor(password.value || undefined)
    if (error) return fail(error.message, t('knit.accounts.security.twoFactorFailed'))
    password.value = ''
    backupCodes.value = []
    done(t('knit.accounts.security.twoFactorDisabled'))
  }
  finally {
    busy.value = false
  }
}

async function newBackupCodes(): Promise<void> {
  busy.value = true
  try {
    const { data, error } = await auth.generateBackupCodes(password.value || undefined)
    if (error || !data) return fail(error?.message, t('knit.accounts.security.twoFactorFailed'))
    backupCodes.value = data.backupCodes
    password.value = ''
  }
  finally {
    busy.value = false
  }
}

// --- Passkeys ----------------------------------------------------------------------------------

interface PasskeyRow { id: string, name?: string | null, createdAt: Date | string, deviceType: string }
const passkeys = ref<PasskeyRow[]>([])
const passkeyName = ref('')
const confirmingRemoval = ref<string | null>(null)
const renaming = ref<{ id: string, name: string } | null>(null)

async function loadPasskeys(): Promise<void> {
  if (!options.value.passkeys) return
  const { data } = await client.passkey.listUserPasskeys()
  passkeys.value = (data ?? []) as PasskeyRow[]
}
async function addPasskey(): Promise<void> {
  const name = passkeyName.value.trim()
  const { error } = await client.passkey.addPasskey(name ? { name } : {})
  // The browser's two usual answers, in the user's language: this device has one already, or the prompt was closed.
  const code = error && 'code' in error ? error.code : undefined
  if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return fail(undefined, t('knit.accounts.security.passkeyExists'))
  if (code === 'ERROR_CEREMONY_ABORTED') {
    toast.add({ title: t('knit.accounts.security.passkeyCancelled'), color: 'neutral', icon: 'i-lucide-info' })
    return
  }
  if (error) return fail(error.message, t('knit.accounts.security.passkeyFailed'))
  passkeyName.value = ''
  done(t('knit.accounts.security.passkeyAdded'))
  await loadPasskeys()
}
async function renamePasskey(): Promise<void> {
  if (!renaming.value) return
  const { error } = await client.passkey.updatePasskey({ id: renaming.value.id, name: renaming.value.name.trim() })
  if (error) return fail(error.message, t('knit.accounts.security.passkeyFailed'))
  renaming.value = null
  await loadPasskeys()
}
async function removePasskey(id: string): Promise<void> {
  const { error } = await client.passkey.deletePasskey({ id })
  confirmingRemoval.value = null
  if (error) return fail(error.message, t('knit.accounts.security.passkeyFailed'))
  done(t('knit.accounts.security.passkeyRemoved'))
  await loadPasskeys()
}

// --- Sessions ----------------------------------------------------------------------------------

const otherSessions = ref(0)
async function loadSessions(): Promise<void> {
  const { data } = await client.listSessions()
  otherSessions.value = (data ?? []).filter(s => s.token !== session.value?.token).length
}
async function revokeOthers(): Promise<void> {
  const { error } = await client.revokeOtherSessions()
  if (error) return fail(error.message, t('knit.accounts.security.sessionsFailed'))
  done(t('knit.accounts.security.sessionsRevoked'))
  await loadSessions()
}

onMounted(() => Promise.all([loadAccounts(), loadPasskeys(), loadSessions()]))
</script>

<template>
  <AccountsShell wide>
    <div v-if="user" class="space-y-8">
      <div class="flex items-center gap-3">
        <UButton to="/accounts/profile" icon="i-lucide-arrow-left" color="neutral" variant="ghost" :aria-label="t('knit.accounts.password.backToProfile')" />
        <h1 class="text-xl font-semibold text-highlighted">{{ t('knit.accounts.security.title') }}</h1>
      </div>

      <UAlert
        v-if="enrol && !twoFactorOn"
        color="warning"
        variant="subtle"
        icon="i-lucide-shield-alert"
        :title="t('knit.accounts.security.enrolRequired')"
        :description="t('knit.accounts.security.enrolRequiredDescription')"
      />
      <UAlert
        v-else-if="enrol && twoFactorOn && isStaff"
        color="success"
        variant="subtle"
        icon="i-lucide-shield-check"
        :title="t('knit.accounts.security.enrolDone')"
        :actions="[{ label: t('knit.accounts.profile.admin'), to: returnTo, color: 'success' }]"
      />

      <!-- Two-factor authentication -->
      <section v-if="options.twoFactor !== 'off' || twoFactorOn" class="space-y-3" data-testid="two-factor">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.accounts.security.twoFactor') }}</h2>
            <p class="text-sm text-muted">{{ t('knit.accounts.security.twoFactorDescription') }}</p>
          </div>
          <UBadge
            :label="twoFactorOn ? t('knit.accounts.security.on') : t('knit.accounts.security.off')"
            :color="twoFactorOn ? 'success' : 'neutral'"
            variant="subtle"
          />
        </div>

        <div v-if="setup" class="space-y-4 rounded-md border border-default p-4">
          <p class="text-sm">{{ t('knit.accounts.security.scan') }}</p>
          <!-- A QR code needs dark modules on a light background in both color modes. -->
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div class="mx-auto size-48 overflow-hidden rounded-md bg-white" data-testid="totp-qr" v-html="setup.svg" />
          <div class="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-muted">
            <span>{{ t('knit.accounts.security.secret') }}</span>
            <code class="break-all font-mono text-toned" data-testid="totp-secret">{{ groupedSecret }}</code>
            <UButton icon="i-lucide-copy" size="xs" color="neutral" variant="ghost" :aria-label="t('knit.accounts.security.copy')" @click="copy(setup.secret)" />
          </div>
          <!-- On a phone the QR code is on the screen it would scan: an otpauth:// link opens the authenticator app instead. -->
          <div class="flex justify-center">
            <UButton :to="setup.uri" external :label="t('knit.accounts.security.openInApp')" icon="i-lucide-smartphone" size="sm" color="neutral" variant="subtle" />
          </div>
          <form class="flex flex-wrap items-end gap-2" @submit.prevent="confirmCode && finishEnrolment()">
            <UFormField :label="t('knit.accounts.twoFactor.code')" class="min-w-0 flex-1">
              <UInput v-model="confirmCode" autocomplete="one-time-code" inputmode="numeric" placeholder="123456" class="w-full" autofocus />
            </UFormField>
            <UButton type="submit" :label="t('knit.accounts.security.confirm')" :loading="busy" :disabled="!confirmCode" />
          </form>
        </div>

        <div v-if="backupCodes.length" class="space-y-2 rounded-md border border-default p-4" data-testid="backup-codes">
          <p class="text-sm font-medium text-highlighted">{{ t('knit.accounts.security.backupCodes') }}</p>
          <p class="text-sm text-muted">{{ t('knit.accounts.security.backupCodesDescription') }}</p>
          <ul class="grid grid-cols-2 gap-1 font-mono text-sm">
            <li v-for="code in backupCodes" :key="code">{{ code }}</li>
          </ul>
          <div class="flex flex-wrap gap-2 pt-1">
            <UButton :label="t('knit.accounts.security.copy')" icon="i-lucide-copy" size="sm" color="neutral" variant="subtle" @click="copy(backupCodes.join('\n'))" />
            <UButton :label="t('knit.accounts.security.download')" icon="i-lucide-download" size="sm" color="neutral" variant="subtle" @click="downloadBackupCodes" />
          </div>
        </div>

        <p v-if="twoFactorOn && !setup && staffNeedsTwoFactor" class="text-sm text-muted">{{ t('knit.accounts.security.staffNeedsTwoFactor') }}</p>

        <!-- Enter turns two-factor on; with it on, the two buttons are clicked deliberately. -->
        <form v-if="!setup" class="flex flex-wrap items-end gap-2" @submit.prevent="!twoFactorOn && options.twoFactor !== 'off' && (!hasPassword || password) && startEnrolment()">
          <UFormField v-if="hasPassword" :label="t('knit.accounts.password.current')" class="min-w-56 flex-1">
            <UInput v-model="password" type="password" autocomplete="current-password" class="w-full" />
          </UFormField>
          <template v-if="twoFactorOn">
            <UButton type="button" :label="t('knit.accounts.security.newBackupCodes')" color="neutral" variant="subtle" :loading="busy" :disabled="hasPassword && !password" @click="newBackupCodes" />
            <UButton type="button" :label="t('knit.accounts.security.turnOff')" color="error" variant="subtle" :loading="busy" :disabled="hasPassword && !password" @click="turnOff" />
          </template>
          <UButton
            v-else-if="options.twoFactor !== 'off'"
            :label="t('knit.accounts.security.turnOn')"
            icon="i-lucide-shield-check"
            :loading="busy"
            :disabled="hasPassword && !password"
            type="submit"
          />
        </form>
      </section>

      <!-- Passkeys -->
      <template v-if="options.passkeys">
        <USeparator />
        <section class="space-y-3" data-testid="passkeys">
          <div>
            <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.accounts.security.passkeys') }}</h2>
            <p class="text-sm text-muted">{{ t('knit.accounts.security.passkeysDescription') }}</p>
          </div>
          <ul v-if="passkeys.length" class="divide-y divide-default rounded-md border border-default">
            <li v-for="key in passkeys" :key="key.id" class="flex flex-wrap items-center gap-2 p-3">
              <UIcon name="i-lucide-fingerprint" class="size-5 text-muted" />
              <template v-if="renaming?.id === key.id">
                <UInput v-model="renaming.name" size="sm" class="min-w-0 flex-1" @keydown.enter="renamePasskey" />
                <UButton :label="t('knit.common.save')" size="sm" @click="renamePasskey" />
                <UButton :label="t('knit.common.cancel')" size="sm" color="neutral" variant="ghost" @click="renaming = null" />
              </template>
              <template v-else>
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium">{{ key.name || t('knit.accounts.security.unnamedPasskey') }}</p>
                  <NuxtTime :datetime="new Date(key.createdAt)" :locale="locale" date-style="medium" class="text-xs text-muted" />
                </div>
                <UButton icon="i-lucide-pencil" size="sm" color="neutral" variant="ghost" :aria-label="t('knit.accounts.security.rename')" @click="renaming = { id: key.id, name: key.name ?? '' }" />
                <UButton icon="i-lucide-trash-2" size="sm" color="error" variant="ghost" :aria-label="t('knit.accounts.security.remove')" @click="confirmingRemoval = key.id" />
              </template>
              <div v-if="confirmingRemoval === key.id" class="flex w-full flex-wrap items-center gap-2 rounded-md bg-error/10 p-2 text-sm">
                <span class="min-w-0 flex-1">{{ t('knit.accounts.security.removeConfirm') }}</span>
                <UButton :label="t('knit.accounts.security.remove')" size="sm" color="error" @click="removePasskey(key.id)" />
                <UButton :label="t('knit.common.cancel')" size="sm" color="neutral" variant="ghost" @click="confirmingRemoval = null" />
              </div>
            </li>
          </ul>
          <p v-else class="text-sm text-muted">{{ t('knit.accounts.security.noPasskeys') }}</p>
          <form class="flex flex-wrap items-end gap-2" @submit.prevent="addPasskey">
            <UFormField :label="t('knit.accounts.security.passkeyName')" class="min-w-56 flex-1">
              <UInput v-model="passkeyName" :placeholder="t('knit.accounts.security.passkeyNamePlaceholder')" class="w-full" />
            </UFormField>
            <UButton type="submit" :label="t('knit.accounts.security.addPasskey')" icon="i-lucide-plus" />
          </form>
        </section>
      </template>

      <USeparator />

      <!-- Connected accounts -->
      <section class="space-y-3" data-testid="connected-accounts">
        <div>
          <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.accounts.security.connected') }}</h2>
          <p class="text-sm text-muted">{{ t('knit.accounts.security.connectedDescription') }}</p>
        </div>
        <ul class="divide-y divide-default rounded-md border border-default">
          <li v-for="account in accounts" :key="account.id" class="flex items-center gap-2 p-3">
            <UIcon :name="providerIcon(account.providerId)" class="size-5 text-muted" />
            <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ providerLabel(account.providerId) }}</span>
            <UButton
              v-if="account.providerId !== 'credential' && accounts.length > 1"
              :label="t('knit.accounts.security.unlink')"
              icon="i-lucide-unlink"
              size="sm"
              color="neutral"
              variant="ghost"
              @click="unlink(account)"
            />
          </li>
        </ul>
        <div v-if="linkable.length" class="flex flex-wrap gap-2">
          <UButton
            v-for="id in linkable"
            :key="id"
            :label="t('knit.accounts.security.link', { provider: providerLabel(id) })"
            :icon="providerIcon(id)"
            color="neutral"
            variant="subtle"
            @click="link(id)"
          />
        </div>
      </section>

      <!-- API tokens -->
      <template v-if="options.apiTokens">
        <USeparator />
        <AccountsApiTokens />
      </template>

      <USeparator />

      <!-- Sessions -->
      <section class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.accounts.security.sessions') }}</h2>
          <p class="text-sm text-muted">{{ t('knit.accounts.security.otherSessions', { count: otherSessions }, otherSessions) }}</p>
        </div>
        <UButton :label="t('knit.accounts.security.revokeOthers')" icon="i-lucide-log-out" color="warning" variant="subtle" :disabled="!otherSessions" @click="revokeOthers" />
      </section>
    </div>
  </AccountsShell>
</template>
