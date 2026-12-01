<script setup lang="ts">
/**
 * File field input: uploads to `/api/_knit/files` (signed-in users) and v-models the
 * resulting `StoredFile` — exactly what a `fileColumn()` stores.
 *
 * <KnitFileInput v-model="post.cover" accept="image/*" label="Cover image" />
 */
import { FILES_ENDPOINT, fileUrl, type StoredFile, type UploadResponse } from '#knit/files-types'

const props = withDefaults(defineProps<{
  /** The stored file (`v-model`), or `null` when empty. */
  modelValue?: StoredFile | null
  /** MIME types / extensions, e.g. `image/*,application/pdf`. */
  accept?: string
  /** Defaults to "Drop a file here or click to browse" in the active language. */
  label?: string
  /** Help text under the drop zone. */
  description?: string
  /** Render the input disabled. */
  disabled?: boolean
}>(), {
  modelValue: null,
  accept: '*',
  disabled: false,
})

const emit = defineEmits<{
  /** After an upload succeeds (the new `StoredFile`) or the file is removed (`null`). */
  'update:modelValue': [file: StoredFile | null]
  /** An upload failed; `message` is the server's error message. */
  'error': [message: string]
}>()

const { t } = useI18n()
const selected = ref<File | null>(null)
const uploading = ref(false)
const error = ref<string | null>(null)

function errorMessage(e: unknown): string {
  const err = e as { data?: { statusMessage?: string, message?: string }, statusMessage?: string, message?: string }
  return err.data?.statusMessage || err.data?.message || err.statusMessage || err.message || t('knit.admin.files.uploadFailed')
}

async function upload(file: File): Promise<void> {
  uploading.value = true
  error.value = null
  try {
    const body = new FormData()
    body.append('file', file)
    const res = await $fetch<UploadResponse>(FILES_ENDPOINT, { method: 'POST', body })
    emit('update:modelValue', res.files[0] ?? null)
  }
  catch (e) {
    error.value = errorMessage(e)
    emit('error', error.value)
  }
  finally {
    uploading.value = false
    selected.value = null
  }
}

watch(selected, (file) => {
  if (file) void upload(file)
})

const isImage = computed(() => !!props.modelValue?.type.startsWith('image/'))
</script>

<template>
  <div class="space-y-2">
    <div v-if="modelValue" class="flex items-center gap-3 rounded-md border border-default bg-elevated/50 p-2">
      <img v-if="isImage" :src="fileUrl(modelValue)" alt="" class="size-10 shrink-0 rounded object-cover">
      <UIcon v-else name="i-lucide-file" class="size-6 shrink-0 text-muted" />
      <div class="min-w-0 flex-1">
        <ULink :to="fileUrl(modelValue)" target="_blank" external class="block truncate text-sm font-medium text-highlighted">
          {{ modelValue.name }}
        </ULink>
        <p class="text-xs text-muted">
          {{ filesizeformat(modelValue.size) }} · {{ modelValue.type }}
        </p>
      </div>
      <UButton
        icon="i-lucide-x"
        color="neutral"
        variant="ghost"
        size="sm"
        :aria-label="t('knit.admin.files.remove')"
        :disabled="disabled || uploading"
        @click="emit('update:modelValue', null)"
      />
    </div>
    <UFileUpload
      v-model="selected"
      :accept="accept"
      :label="uploading ? t('knit.admin.files.uploading') : label ?? t('knit.admin.files.drop')"
      v-bind="description !== undefined ? { description } : {}"
      :disabled="disabled || uploading"
      :preview="false"
      icon="i-lucide-upload"
      class="min-h-28 w-full"
    />
    <UProgress v-if="uploading" animation="carousel" size="xs" />
    <p v-if="error" class="text-sm text-error">
      {{ error }}
    </p>
  </div>
</template>
