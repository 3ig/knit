<script setup lang="ts">
/**
 * Language switcher. Switches without a reload and remembers
 * the choice in the `knit_locale` cookie. Lists every locale the app and its layers ship.
 *
 * <KnitLocaleSelect size="sm" variant="ghost" />
 */
import type { SelectMenuProps } from '@nuxt/ui'

withDefaults(defineProps<{
  /** Nuxt UI select size. */
  size?: SelectMenuProps['size']
  /** Nuxt UI select variant. */
  variant?: SelectMenuProps['variant']
}>(), { size: 'sm', variant: 'ghost' })

const { t } = useI18n()
const { localeItems, currentLocale, switchLocale } = useKnitLocale()

const model = computed<string>({
  get: () => currentLocale.value,
  set: code => void switchLocale(code),
})
</script>

<template>
  <ULocaleSelect
    v-model="model"
    :locales="localeItems"
    :size="size"
    :variant="variant"
    color="neutral"
    :aria-label="t('knit.common.language')"
    class="w-36"
  />
</template>
