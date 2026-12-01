import type { ContentNavigationItem } from '@nuxt/content'
import type { ComputedRef, InjectionKey } from 'vue'

export const navigationKey: InjectionKey<ComputedRef<ContentNavigationItem[]>> = Symbol('navigation')
