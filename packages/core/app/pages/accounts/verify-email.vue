<script setup lang="ts">
definePageMeta({ layout: false })
useHead({ title: 'Verify your email' })

const route = useRoute()
const config = useAccountsConfig()
const { user, loggedIn, fetchSession, verifyEmail, sendVerificationEmail } = useAuth()
await fetchSession()

type Status = 'verified' | 'invalid' | 'pending' | 'verifying'

// BetterAuth's email link verifies, then redirects here with `?verified=1` (or `?error=…`).
// A bare `?token=…` (e.g. pasted from the email) is verified on the client.
const status = ref<Status>(
  route.query.error ? 'invalid' : route.query.verified || user.value?.emailVerified ? 'verified' : 'pending',
)
const resent = ref(false)
const errorMessage = ref('')

onMounted(async () => {
  const token = route.query.token
  if (typeof token !== 'string' || status.value === 'verified') return
  status.value = 'verifying'
  const { error } = await verifyEmail(token)
  status.value = error ? 'invalid' : 'verified'
})

async function resend(): Promise<void> {
  if (!user.value) return
  errorMessage.value = ''
  const { error } = await sendVerificationEmail(user.value.email)
  if (error) errorMessage.value = error.message ?? 'Could not send the email.'
  else resent.value = true
}
</script>

<template>
  <AccountsShell>
    <div class="flex flex-col items-center gap-3 text-center">
      <template v-if="status === 'verified'">
        <UIcon name="i-lucide-badge-check" class="size-10 text-success" />
        <h1 class="text-xl font-semibold text-highlighted">Email verified</h1>
        <p class="text-sm text-muted">Thanks, your email address is confirmed.</p>
        <UButton :to="loggedIn ? config.loginRedirect : '/accounts/login'" :label="loggedIn ? 'Continue' : 'Sign in'" />
      </template>
      <template v-else-if="status === 'verifying'">
        <UIcon name="i-lucide-loader-circle" class="size-10 animate-spin text-primary" />
        <h1 class="text-xl font-semibold text-highlighted">Verifying…</h1>
      </template>
      <template v-else>
        <UIcon :name="status === 'invalid' ? 'i-lucide-link-2-off' : 'i-lucide-mail'" class="size-10" :class="status === 'invalid' ? 'text-error' : 'text-primary'" />
        <h1 class="text-xl font-semibold text-highlighted">
          {{ status === 'invalid' ? 'Invalid verification link' : 'Verify your email' }}
        </h1>
        <p class="text-sm text-muted">
          {{ status === 'invalid'
            ? 'The link is invalid or has expired.'
            : 'We sent a verification link to your email address. Open it to confirm your account.' }}
        </p>
        <template v-if="loggedIn">
          <p v-if="resent" class="text-sm text-success">A new link is on its way to {{ user?.email }}.</p>
          <UButton v-else label="Send a new link" icon="i-lucide-send" @click="resend" />
        </template>
        <UButton v-else to="/accounts/login" label="Sign in to get a new link" variant="subtle" />
        <UAlert v-if="errorMessage" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="errorMessage" />
      </template>
    </div>
  </AccountsShell>
</template>
