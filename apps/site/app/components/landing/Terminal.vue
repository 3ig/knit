<script setup lang="ts">
const props = defineProps<{ title: string, copy?: string }>()
const { copied, copy: copyText } = useCopy()
</script>

<template>
  <div class="overflow-hidden rounded-xl border border-stone-800 bg-stone-950 text-stone-200 shadow-xl">
    <div class="flex items-center gap-2 border-b border-stone-800 px-4 py-2.5">
      <span class="size-2.5 rounded-full bg-stone-700" />
      <span class="size-2.5 rounded-full bg-stone-700" />
      <span class="size-2.5 rounded-full bg-stone-700" />
      <span class="ml-2 truncate font-mono text-xs text-stone-400">{{ props.title }}</span>
      <button
        v-if="props.copy"
        type="button"
        class="ml-auto flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono text-xs text-stone-400 hover:text-white"
        @click="copyText(props.copy)"
      >
        <UIcon :name="copied ? 'i-lucide-check' : 'i-lucide-copy'" class="size-3.5" />
        {{ copied ? 'Copied' : 'Copy' }}
      </button>
    </div>
    <pre class="overflow-x-auto p-4 font-mono text-[0.8rem] leading-relaxed"><slot /></pre>
  </div>
</template>
