<script setup lang="ts">
import { memberHasRole, ORGANIZATION_ROLES, type OrganizationMember, type OrganizationRole } from '../../../../shared/organizations'

definePageMeta({ layout: false, middleware: 'auth' })

const { t } = useI18n()
const route = useRoute()
const { user } = useAuth()
const { getFull, invite, cancelInvitation, updateMemberRole, removeMember, leave, remove } = useOrganization()
const { roleLabel, roleItems, done, fail } = await useKnitOrganizationPage()

const id = computed(() => String(route.params['id']))
const { data: org, error, refresh } = await useAsyncData(() => `knit:organization:${id.value}`, () => getFull(id.value))
useHead({ title: () => org.value?.name ?? t('knit.accounts.organizations.title') })

const me = computed(() => org.value?.members.find(m => m.userId === user.value?.id) ?? null)
/** Owners and admins manage members and invitations (BetterAuth checks it again). */
const canManage = computed(() => memberHasRole(me.value?.role, 'owner', 'admin'))
const isOwner = computed(() => memberHasRole(me.value?.role, 'owner'))
/** Only owners hand out the owner role. */
const assignable = computed<readonly OrganizationRole[]>(() => (isOwner.value ? ORGANIZATION_ROLES : ORGANIZATION_ROLES.filter(r => r !== 'owner')))
const pending = computed(() => (org.value?.invitations ?? []).filter(i => i.status === 'pending'))

const inviteState = reactive<{ email: string, role: OrganizationRole }>({ email: '', role: 'member' })
const inviting = ref(false)
const busy = ref<string | null>(null)
const confirming = ref<{ title: string, action: () => Promise<void> } | null>(null)

async function sendInvite(): Promise<void> {
  const email = inviteState.email.trim()
  if (!email) return
  inviting.value = true
  try {
    const { error } = await invite(id.value, email, inviteState.role)
    if (error) return fail(error.message, t('knit.accounts.organization.inviteFailed'))
    done(t('knit.accounts.organization.invited', { email }))
    inviteState.email = ''
    await refresh()
  }
  finally {
    inviting.value = false
  }
}

async function changeRole(member: OrganizationMember, role: OrganizationRole): Promise<void> {
  busy.value = member.id
  try {
    const { error } = await updateMemberRole(id.value, member.id, role)
    if (error) fail(error.message, t('knit.accounts.organization.roleFailed'))
    else done(t('knit.accounts.organization.roleChanged'))
    await refresh()
  }
  finally {
    busy.value = null
  }
}

function askRemove(member: OrganizationMember): void {
  confirming.value = {
    title: t('knit.accounts.organization.removeConfirm', { name: member.user.name || member.user.email }),
    action: async () => {
      const { error } = await removeMember(id.value, member.id)
      if (error) return fail(error.message, t('knit.accounts.organization.removeFailed'))
      done(t('knit.accounts.organization.removed'))
      await refresh()
    },
  }
}

async function withdraw(invitationId: string): Promise<void> {
  busy.value = invitationId
  try {
    const { error } = await cancelInvitation(invitationId)
    if (error) return fail(error.message, t('knit.accounts.organization.cancelFailed'))
    done(t('knit.accounts.organization.invitationCanceled'))
    await refresh()
  }
  finally {
    busy.value = null
  }
}

function askLeave(): void {
  const name = org.value?.name ?? ''
  confirming.value = {
    title: t('knit.accounts.organization.leaveConfirm', { name }),
    action: async () => {
      const { error } = await leave(id.value)
      if (error) return fail(error.message, t('knit.accounts.organization.leaveFailed'))
      done(t('knit.accounts.organization.left', { name }))
      await navigateTo('/accounts/organizations')
    },
  }
}

function askDelete(): void {
  confirming.value = {
    title: t('knit.accounts.organization.deleteConfirm', { name: org.value?.name ?? '' }),
    action: async () => {
      const { error } = await remove(id.value)
      if (error) return fail(error.message, t('knit.accounts.organization.deleteFailed'))
      done(t('knit.accounts.organization.deleted'))
      await navigateTo('/accounts/organizations')
    },
  }
}

const confirmBusy = ref(false)
async function confirm(): Promise<void> {
  const pendingAction = confirming.value
  if (!pendingAction) return
  confirmBusy.value = true
  try {
    await pendingAction.action()
  }
  finally {
    confirmBusy.value = false
    confirming.value = null
  }
}
</script>

<template>
  <AccountsShell wide>
    <div class="space-y-8">
      <UButton to="/accounts/organizations" icon="i-lucide-arrow-left" :label="t('knit.accounts.organization.backToList')" color="neutral" variant="link" class="px-0" />

      <UAlert v-if="error || !org" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="t('knit.accounts.organization.notFound')" />
      <template v-else>
        <div class="flex items-center gap-4">
          <UAvatar :alt="org.name" v-bind="org.logo ? { src: org.logo } : {}" icon="i-lucide-building-2" size="xl" />
          <div class="min-w-0 flex-1">
            <h1 class="truncate text-xl font-semibold text-highlighted">{{ org.name }}</h1>
            <p class="truncate font-mono text-sm text-muted">{{ org.slug }}</p>
          </div>
          <UBadge v-if="me" :label="roleLabel(me.role)" color="neutral" variant="subtle" />
        </div>

        <section class="space-y-3">
          <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.accounts.organization.members') }}</h2>
          <ul class="divide-y divide-default rounded-md border border-default" data-testid="members">
            <li v-for="member in org.members" :key="member.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
              <UAvatar :alt="member.user.name" v-bind="member.user.image ? { src: member.user.image } : {}" icon="i-lucide-user" size="sm" />
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium text-highlighted">
                  {{ member.user.name }}
                  <span v-if="member.userId === user?.id" class="text-muted">({{ t('knit.accounts.organization.you') }})</span>
                </p>
                <p class="truncate text-xs text-muted">{{ member.user.email }}</p>
              </div>
              <template v-if="canManage && member.userId !== user?.id && (isOwner || !memberHasRole(member.role, 'owner'))">
                <USelect
                  :model-value="(member.role as OrganizationRole)"
                  :items="roleItems(assignable)"
                  :aria-label="t('knit.accounts.organization.role')"
                  :loading="busy === member.id"
                  size="sm"
                  class="w-36"
                  @update:model-value="(role: OrganizationRole) => changeRole(member, role)"
                />
                <UButton :label="t('knit.accounts.organization.remove')" icon="i-lucide-user-minus" color="error" variant="ghost" size="sm" @click="askRemove(member)" />
              </template>
              <UBadge v-else :label="roleLabel(member.role)" color="neutral" variant="outline" />
            </li>
          </ul>
        </section>

        <section v-if="canManage" class="space-y-3">
          <div>
            <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.accounts.organization.invite') }}</h2>
            <p class="text-sm text-muted">{{ t('knit.accounts.organization.inviteDescription') }}</p>
          </div>
          <UForm :state="inviteState" class="flex flex-wrap items-end gap-2" @submit="sendInvite">
            <UFormField :label="t('knit.common.email')" name="email" class="min-w-0 flex-1">
              <UInput v-model="inviteState.email" type="email" autocomplete="off" :placeholder="t('knit.common.emailPlaceholder')" class="w-full" />
            </UFormField>
            <UFormField :label="t('knit.accounts.organization.role')" name="role">
              <USelect v-model="inviteState.role" :items="roleItems(assignable)" class="w-36" />
            </UFormField>
            <UButton type="submit" icon="i-lucide-send" :label="t('knit.accounts.organization.inviteSubmit')" :loading="inviting" :disabled="!inviteState.email.trim()" />
          </UForm>

          <div v-if="pending.length" class="space-y-2">
            <h3 class="text-xs font-semibold uppercase text-muted">{{ t('knit.accounts.organization.pending') }}</h3>
            <ul class="divide-y divide-default rounded-md border border-default" data-testid="invitations">
              <li v-for="invitation in pending" :key="invitation.id" class="flex flex-wrap items-center gap-3 px-4 py-2">
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm text-highlighted">{{ invitation.email }}</p>
                  <p class="text-xs text-muted">
                    {{ roleLabel(invitation.role) }} ·
                    <i18n-t keypath="knit.accounts.organization.expires" scope="global">
                      <template #date><NuxtTime :datetime="invitation.expiresAt" :locale="$i18n.locale" date-style="medium" /></template>
                    </i18n-t>
                  </p>
                </div>
                <UButton :label="t('knit.accounts.organization.cancelInvitation')" icon="i-lucide-x" color="neutral" variant="ghost" size="sm" :loading="busy === invitation.id" @click="withdraw(invitation.id)" />
              </li>
            </ul>
          </div>
        </section>

        <USeparator />

        <section class="space-y-3">
          <h2 class="text-sm font-semibold text-highlighted">{{ t('knit.accounts.organization.dangerZone') }}</h2>
          <div class="flex flex-wrap gap-2">
            <UButton :label="t('knit.accounts.organization.leave')" icon="i-lucide-log-out" color="warning" variant="subtle" @click="askLeave" />
            <UButton v-if="isOwner" :label="t('knit.accounts.organization.delete')" icon="i-lucide-trash-2" color="error" variant="subtle" @click="askDelete" />
          </div>
        </section>
      </template>
    </div>

    <UModal :open="confirming !== null" :title="confirming?.title ?? ''" @update:open="(open: boolean) => { if (!open) confirming = null }">
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton :label="t('knit.common.cancel')" color="neutral" variant="ghost" @click="confirming = null" />
          <UButton :label="t('knit.common.continue')" color="error" :loading="confirmBusy" @click="confirm" />
        </div>
      </template>
    </UModal>
  </AccountsShell>
</template>
