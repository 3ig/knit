<script setup lang="ts">
/**
 * Renders a component from a layer's `app/admin/` folder by name (`ColorPicker` → `<AdminColorPicker>`),
 * passing every attribute and listener on (so `v-model` works). A name no layer provides shows a
 * placeholder in development and nothing in production; `pnpm manage check` reports it.
 */
import { adminComponentName } from '#knit/admin-types'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  /** Component name without the `Admin` prefix (as in the admin config). */
  name: string
}>()

const nuxtApp = useNuxtApp()
const registered = computed(() => adminComponentName(props.name))
// `app/admin/` components are registered globally (see kernel/schema-module.ts).
const component = computed(() => nuxtApp.vueApp.component(registered.value))
const dev = import.meta.dev
</script>

<template>
  <component :is="component" v-if="component" v-bind="$attrs" />
  <UAlert
    v-else-if="dev"
    color="warning"
    variant="subtle"
    icon="i-lucide-puzzle"
    :title="$t('knit.admin.extension.missing', { name: registered })"
    :description="$t('knit.admin.extension.missingHint', { file: `app/admin/${name.replace(/^Admin(?=[A-Z0-9])/, '')}.vue` })"
  />
</template>
