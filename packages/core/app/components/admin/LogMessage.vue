<script setup lang="ts">
import type { AdminLogEntry } from '#knit/admin-types'

/** Human summary of a history entry's `changeMessage`. */
const props = defineProps<{ entry: AdminLogEntry }>()
const { t, n, locale } = useI18n()
const { fieldLabel } = useAdminI18n()

const human = (key: string): string => key.replace(/Id$/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
/** Field names in the active language (`knit.models.<slug>.fields.<key>`), else humanized keys. */
const field = (key: string): string => fieldLabel(props.entry.model, key, human(key))
const list = (items: string[]): string => new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(items)

const text = computed(() => {
  const { actionFlag, changeMessage: m } = props.entry
  if (actionFlag === 'delete') return m?.trashed ? t('knit.admin.log.trashed') : m?.permanent ? t('knit.admin.log.deletedPermanently') : t('knit.admin.log.deleted')
  if (m?.restored) return t('knit.admin.log.restored')
  if (actionFlag === 'action') return [m?.action ? t('knit.admin.log.ranAction', { action: m.action }) : t('knit.admin.log.ranAnAction'), m?.note].filter(Boolean).join(' ')
  if (actionFlag === 'add') return t('knit.admin.log.added')
  const parts: string[] = []
  if (m?.fields?.length) parts.push(t('knit.admin.log.changed', { fields: list(m.fields.map(field)) }))
  for (const [label, counts] of Object.entries(m?.inlines ?? {})) {
    const bits = [
      counts.added && t('knit.admin.log.inlineAdded', { count: n(counts.added) }, counts.added),
      counts.changed && t('knit.admin.log.inlineChanged', { count: n(counts.changed) }, counts.changed),
      counts.deleted && t('knit.admin.log.inlineDeleted', { count: n(counts.deleted) }, counts.deleted),
    ].filter((bit): bit is string => Boolean(bit))
    parts.push(t('knit.admin.log.inline', { label, changes: bits.join(', ') }))
  }
  if (m?.manyToMany?.length) parts.push(t('knit.admin.log.updated', { relations: list(m.manyToMany) }))
  return parts.join(' ') || t('knit.admin.log.noChanges')
})
</script>

<template>
  <span>{{ text }}</span>
</template>
