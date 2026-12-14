<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { z } from 'zod'

// "Add user" (the users model's `addPage`): BetterAuth creates the user, so it works with sign-up
// off. Without a password, the user gets an email with a link to choose one.
definePageMeta({ layout: 'admin' })

const { t } = useI18n()
const toast = useToast()
const { can, isSuperuser } = useAuth()
useHead({ title: () => t('knit.auth.add.title') })

const schema = computed(() => z.object({
  email: z.email(t('knit.auth.add.invalidEmail')),
  name: z.string().max(200),
  mode: z.enum(['link', 'password']),
  password: z.string(),
  staff: z.boolean(),
  superuser: z.boolean(),
}).refine(v => v.mode === 'link' || v.password.length >= 8, { path: ['password'], message: t('knit.common.minPassword', { count: 8 }) }))
type AddUserForm = z.output<typeof schema.value>

const state = reactive<AddUserForm>({ email: '', name: '', mode: 'link', password: '', staff: false, superuser: false })
const modes = computed(() => [
  { value: 'link', label: t('knit.auth.add.modeLink'), description: t('knit.auth.add.modeLinkDescription') },
  { value: 'password', label: t('knit.auth.add.modePassword'), description: t('knit.auth.add.modePasswordDescription') },
])
const saving = ref(false)

async function submit(event: FormSubmitEvent<AddUserForm>): Promise<void> {
  saving.value = true
  try {
    const data = event.data
    const created = await $fetch<{ id: string, email: string, invited: boolean }>('/api/_knit/auth/users', {
      method: 'POST',
      body: {
        email: data.email,
        ...(data.name ? { name: data.name } : {}),
        ...(data.mode === 'password' ? { password: data.password } : {}),
        ...(data.staff ? { staff: true } : {}),
        ...(data.superuser ? { superuser: true } : {}),
      },
    })
    toast.add({
      title: t('knit.auth.add.added'),
      ...(created.invited ? { description: t('knit.auth.add.addedInvited', { email: created.email }) } : {}),
      color: 'success',
      icon: 'i-lucide-check',
    })
    // Groups and permissions are set on the user's page.
    await navigateTo(`/admin/auth/users/${encodeURIComponent(created.id)}`)
  }
  catch (e) {
    const message = (e as { data?: { statusMessage?: string } }).data?.statusMessage ?? t('knit.auth.add.failed')
    toast.add({ title: message, color: 'error', icon: 'i-lucide-circle-alert' })
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <UDashboardPanel id="admin-auth-user-new">
    <template #header>
      <AdminNavbar
        :breadcrumbs="[
          { label: t('knit.auth.title'), to: '/admin/auth' },
          { label: t('knit.auth.users'), to: '/admin/auth/users' },
          { label: t('knit.auth.add.title') },
        ]"
      />
    </template>
    <template #body>
      <div class="mx-auto w-full max-w-2xl">
        <UAlert
          v-if="!can('auth.add_user')"
          color="warning"
          variant="subtle"
          icon="i-lucide-lock"
          :title="t('knit.auth.add.noPermission')"
        />
        <UForm v-else :schema="schema" :state="state" class="space-y-6" @submit="submit">
          <p class="text-sm text-muted">{{ t('knit.auth.add.description') }}</p>
          <UFormField name="email" :label="t('knit.common.email')" required>
            <UInput v-model="state.email" type="email" autocomplete="off" :placeholder="t('knit.common.emailPlaceholder')" class="w-full" autofocus />
          </UFormField>
          <UFormField name="name" :label="t('knit.common.name')" :hint="t('knit.auth.add.optional')">
            <UInput v-model="state.name" autocomplete="off" class="w-full" />
          </UFormField>
          <UFormField name="mode" :label="t('knit.common.password')">
            <URadioGroup v-model="state.mode" :items="modes" />
          </UFormField>
          <UFormField v-if="state.mode === 'password'" name="password" :label="t('knit.auth.add.password')" :description="t('knit.common.minPassword', { count: 8 })" required>
            <UInput v-model="state.password" type="password" autocomplete="new-password" class="w-full" />
          </UFormField>
          <div class="grid gap-4 sm:grid-cols-2">
            <UCard :ui="{ body: 'sm:p-4' }">
              <USwitch v-model="state.staff" :label="t('knit.auth.user.staff')" :description="t('knit.auth.add.staffDescription')" />
            </UCard>
            <UCard :ui="{ body: 'sm:p-4' }">
              <USwitch
                v-model="state.superuser"
                :disabled="!isSuperuser"
                :label="t('knit.auth.user.superuser')"
                :description="t('knit.auth.user.superuserDescription')"
              />
            </UCard>
          </div>
          <div class="flex justify-end gap-2">
            <UButton to="/admin/auth/users" color="neutral" variant="ghost" :label="t('knit.common.cancel')" />
            <UButton type="submit" icon="i-lucide-user-plus" :loading="saving" :label="t('knit.auth.add.submit')" />
          </div>
        </UForm>
      </div>
    </template>
  </UDashboardPanel>
</template>
