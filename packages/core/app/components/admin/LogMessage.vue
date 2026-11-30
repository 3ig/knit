<script setup lang="ts">
import type { AdminLogEntry } from '#framework/admin-types'

/** Human summary of a history entry's `changeMessage` (Django: `LogEntry.get_change_message`). */
const props = defineProps<{ entry: AdminLogEntry }>()

const human = (key: string): string => key.replace(/Id$/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()

const text = computed(() => {
  const { actionFlag, changeMessage: m } = props.entry
  if (actionFlag === 'delete') return 'Deleted.'
  if (actionFlag === 'action') return [m?.action ? `Ran “${m.action}”.` : 'Ran an action.', m?.note].filter(Boolean).join(' ')
  if (actionFlag === 'add') return 'Added.'
  const parts: string[] = []
  if (m?.fields?.length) parts.push(`Changed ${m.fields.map(human).join(', ')}.`)
  for (const [label, counts] of Object.entries(m?.inlines ?? {})) {
    const bits = [
      counts.added && `${counts.added} added`,
      counts.changed && `${counts.changed} changed`,
      counts.deleted && `${counts.deleted} deleted`,
    ].filter(Boolean)
    parts.push(`${label}: ${bits.join(', ')}.`)
  }
  if (m?.manyToMany?.length) parts.push(`Updated ${m.manyToMany.join(', ')}.`)
  return parts.join(' ') || 'No fields changed.'
})
</script>

<template>
  <span>{{ text }}</span>
</template>
