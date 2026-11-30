<script setup lang="ts">
import { MODEL_ACTIONS, type ModelAction, type PermissionInfo } from '#framework/auth-types'

/**
 * Permission picker: one row per model with view/add/change/delete checkboxes plus any custom
 * permissions. `v-model` holds the selected permission ids.
 */
const props = withDefaults(defineProps<{
  permissions: PermissionInfo[]
  /** Permissions already held another way (e.g. via groups), shown as inherited. */
  inherited?: string[]
  disabled?: boolean
}>(), { inherited: () => [], disabled: false })

const selected = defineModel<number[]>({ required: true })
const { t } = useI18n()
const filter = ref('')

interface Row {
  key: string
  app: string
  model: string | null
  actions: Partial<Record<ModelAction, PermissionInfo>>
  custom: PermissionInfo[]
}

const rows = computed<Row[]>(() => {
  const map = new Map<string, Row>()
  for (const perm of props.permissions) {
    const key = `${perm.app}.${perm.model ?? '*'}`
    const row = map.get(key) ?? { key, app: perm.app, model: perm.model, actions: {}, custom: [] }
    const action = MODEL_ACTIONS.find(a => perm.model && perm.codename === `${a}_${perm.model}`)
    if (action) row.actions[action] = perm
    else row.custom.push(perm)
    map.set(key, row)
  }
  const q = filter.value.trim().toLowerCase()
  return [...map.values()].filter(r => !q || r.key.includes(q) || r.custom.some(c => c.name.toLowerCase().includes(q)))
})

const selectedSet = computed(() => new Set(selected.value))
const inheritedSet = computed(() => new Set(props.inherited))

function isOn(perm: PermissionInfo): boolean {
  return selectedSet.value.has(perm.id)
}

function toggle(perm: PermissionInfo, on: boolean | 'indeterminate'): void {
  const next = new Set(selected.value)
  if (on === true) next.add(perm.id)
  else next.delete(perm.id)
  selected.value = [...next]
}

function rowPerms(row: Row): PermissionInfo[] {
  return [...MODEL_ACTIONS.flatMap(a => (row.actions[a] ? [row.actions[a]!] : [])), ...row.custom]
}

function rowState(row: Row): boolean | 'indeterminate' {
  const perms = rowPerms(row)
  const on = perms.filter(isOn).length
  return on === 0 ? false : on === perms.length ? true : 'indeterminate'
}

function toggleRow(row: Row, on: boolean | 'indeterminate'): void {
  const next = new Set(selected.value)
  for (const perm of rowPerms(row)) {
    if (on === true) next.add(perm.id)
    else next.delete(perm.id)
  }
  selected.value = [...next]
}
</script>

<template>
  <div class="space-y-3">
    <UInput v-model="filter" icon="i-lucide-search" :placeholder="t('knit.auth.matrix.filter')" class="w-full sm:w-72" />
    <div class="overflow-x-auto rounded-lg border border-default">
      <table class="w-full text-sm">
        <thead class="bg-elevated/50 text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th class="px-3 py-2 font-medium">{{ t('knit.auth.matrix.model') }}</th>
            <th v-for="action in MODEL_ACTIONS" :key="action" class="px-3 py-2 text-center font-medium">{{ t(`knit.auth.matrix.actions.${action}`) }}</th>
            <th class="px-3 py-2 font-medium">{{ t('knit.auth.matrix.other') }}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-default">
          <tr v-for="row in rows" :key="row.key" :data-row="row.key">
            <td class="px-3 py-2">
              <div class="flex items-center gap-2">
                <UCheckbox
                  :model-value="rowState(row)"
                  :disabled="disabled"
                  :aria-label="t('knit.auth.matrix.allOn', { name: row.key })"
                  @update:model-value="v => toggleRow(row, v)"
                />
                <span class="font-mono text-default">{{ row.app }}<span class="text-muted">.</span>{{ row.model ?? '*' }}</span>
              </div>
            </td>
            <td v-for="action in MODEL_ACTIONS" :key="action" class="px-3 py-2 text-center">
              <template v-if="row.actions[action]">
                <UTooltip :text="row.actions[action]!.perm">
                  <span class="inline-flex items-center gap-1">
                    <UCheckbox
                      :model-value="isOn(row.actions[action]!)"
                      :disabled="disabled"
                      :aria-label="row.actions[action]!.name"
                      :data-perm="row.actions[action]!.perm"
                      @update:model-value="v => toggle(row.actions[action]!, v)"
                    />
                    <UIcon
                      v-if="inheritedSet.has(row.actions[action]!.perm) && !isOn(row.actions[action]!)"
                      name="i-lucide-users-round"
                      class="size-3.5 text-info"
                      :aria-label="t('knit.auth.matrix.viaGroup')"
                    />
                  </span>
                </UTooltip>
              </template>
              <span v-else class="text-dimmed">—</span>
            </td>
            <td class="px-3 py-2">
              <div class="flex flex-col gap-1.5">
                <UCheckbox
                  v-for="perm in row.custom"
                  :key="perm.id"
                  :model-value="isOn(perm)"
                  :disabled="disabled"
                  :label="perm.name"
                  :description="perm.perm"
                  :data-perm="perm.perm"
                  @update:model-value="v => toggle(perm, v)"
                />
              </div>
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td colspan="6" class="px-3 py-6 text-center text-muted">{{ t('knit.auth.matrix.empty') }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="inherited.length" class="flex items-center gap-1.5 text-xs text-muted">
      <UIcon name="i-lucide-users-round" class="size-3.5 text-info" /> {{ t('knit.auth.matrix.viaGroup') }}
    </p>
  </div>
</template>
