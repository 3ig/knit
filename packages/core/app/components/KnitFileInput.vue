<script setup lang="ts">
/**
 * File field input: uploads to `/api/_knit/files` (signed-in users) and v-models the
 * resulting `StoredFile` — exactly what a `fileColumn()` stores. While a file uploads it shows
 * the progress, speed and time left, with a cancel button; a file the server would refuse (too
 * large, a type that isn't allowed) is refused before it is sent. Stored images, audio and video
 * get a preview.
 *
 * <KnitFileInput v-model="post.cover" accept="image/*" label="Cover image" />
 */
import { fileUrl, type StoredFile } from '#knit/files-types'

const props = withDefaults(defineProps<{
  /** The stored file (`v-model`), or `null` when empty. */
  modelValue?: StoredFile | null
  /** MIME types / extensions, e.g. `image/*,application/pdf`. */
  accept?: string
  /** Defaults to "Drop a file here or click to browse" in the active language. */
  label?: string
  /** Help text under the drop zone. Defaults to the largest size the server accepts. */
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
  /** An upload failed or was refused; `message` says why. */
  'error': [message: string]
}>()

const { t, locale } = useI18n()
const { upload, cancel, check, loadLimits, limits, progress, uploading } = useUpload()
const selected = ref<File | null>(null)
/** The file being sent, kept for "Try again". */
const pending = ref<File | null>(null)
const error = ref<string | null>(null)
const canRetry = ref(false)

onMounted(() => void loadLimits())

function fail(message: string, retry: boolean): void {
  error.value = message
  canRetry.value = retry
  emit('error', message)
}

async function send(file: File): Promise<void> {
  error.value = null
  const refused = await check(file)
  if (refused?.reason === 'size') {
    fail(t('knit.admin.files.tooLarge', { name: file.name, size: filesizeformat(file.size), max: filesizeformat(refused.max) }), false)
    return
  }
  if (refused?.reason === 'type') {
    fail(t('knit.admin.files.typeNotAllowed', { type: refused.type }), false)
    return
  }
  pending.value = file
  try {
    const [stored] = await upload(file)
    pending.value = null
    emit('update:modelValue', stored ?? null)
  }
  catch (e) {
    if (e instanceof UploadCancelledError) {
      pending.value = null
      return
    }
    const status = e instanceof UploadError ? e.status : 0
    fail(status === 0 ? t('knit.admin.files.interrupted') : (e as Error).message || t('knit.admin.files.uploadFailed'), true)
  }
}

watch(selected, (file) => {
  if (!file) return
  selected.value = null
  void send(file)
})

function retry(): void {
  if (pending.value) void send(pending.value)
}

function dismiss(): void {
  error.value = null
  pending.value = null
}

const seconds = computed(() => new Intl.NumberFormat(locale.value, { style: 'unit', unit: 'second', unitDisplay: 'short', maximumFractionDigits: 0 }))
const minutes = computed(() => new Intl.NumberFormat(locale.value, { style: 'unit', unit: 'minute', unitDisplay: 'short', maximumFractionDigits: 0 }))

/** "12.3 MB of 70 MB · 4.2 MB/s · 15 sec left" while sending, "Finishing…" once sent. */
const detail = computed(() => {
  const p = progress.value
  if (!p) return ''
  if (p.phase === 'processing') return t('knit.admin.files.finishing')
  const parts = [t('knit.admin.files.progress', { loaded: filesizeformat(p.loaded), total: filesizeformat(p.total) })]
  if (p.bytesPerSecond > 0) parts.push(t('knit.admin.files.speed', { speed: filesizeformat(p.bytesPerSecond) }))
  if (p.secondsLeft !== null && p.bytesPerSecond > 0) {
    const left = p.secondsLeft < 90 ? seconds.value.format(Math.max(1, Math.ceil(p.secondsLeft))) : minutes.value.format(Math.ceil(p.secondsLeft / 60))
    parts.push(t('knit.admin.files.timeLeft', { time: left }))
  }
  return parts.join(' · ')
})

function iconFor(type: string): string {
  if (type.startsWith('image/')) return 'i-lucide-file-image'
  if (type.startsWith('audio/')) return 'i-lucide-file-audio'
  if (type.startsWith('video/')) return 'i-lucide-file-video'
  if (type.startsWith('text/')) return 'i-lucide-file-text'
  if (type === 'application/pdf') return 'i-lucide-file-type'
  if (/zip|compressed|tar/.test(type)) return 'i-lucide-file-archive'
  return 'i-lucide-file'
}

const kind = computed(() => {
  const type = props.modelValue?.type ?? ''
  return type.startsWith('image/') ? 'image' : type.startsWith('audio/') ? 'audio' : type.startsWith('video/') ? 'video' : 'other'
})

const hint = computed(() => props.description ?? (limits.value ? t('knit.admin.files.limit', { size: filesizeformat(limits.value.maxSize) }) : undefined))
</script>

<template>
  <div class="space-y-2">
    <div v-if="modelValue && !uploading" class="space-y-2 rounded-md border border-default bg-elevated/50 p-2">
      <div class="flex items-center gap-3">
        <img v-if="kind === 'image'" :src="fileUrl(modelValue)" alt="" class="size-10 shrink-0 rounded object-cover">
        <UIcon v-else :name="iconFor(modelValue.type)" class="size-6 shrink-0 text-muted" />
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
          :disabled="disabled"
          @click="emit('update:modelValue', null)"
        />
      </div>
      <!-- The file route answers Range requests, so seeking works. -->
      <audio v-if="kind === 'audio'" :src="fileUrl(modelValue)" controls preload="metadata" class="w-full" />
      <video v-else-if="kind === 'video'" :src="fileUrl(modelValue)" controls preload="metadata" class="max-h-64 w-full rounded bg-black" />
    </div>

    <div v-if="uploading && pending" class="space-y-2 rounded-md border border-default p-3" role="status" aria-live="polite">
      <div class="flex items-center gap-3">
        <UIcon :name="iconFor(pending.type)" class="size-6 shrink-0 text-primary" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium text-highlighted">
            {{ pending.name }}
          </p>
          <p class="text-xs text-muted tabular-nums">
            {{ detail }}
          </p>
        </div>
        <span class="text-sm font-medium tabular-nums text-highlighted">{{ progress?.percent ?? 0 }}%</span>
        <UButton
          icon="i-lucide-x"
          color="neutral"
          variant="ghost"
          size="sm"
          :aria-label="t('knit.admin.files.cancel')"
          @click="cancel"
        />
      </div>
      <UProgress
        :model-value="progress?.phase === 'processing' ? null : (progress?.percent ?? 0)"
        size="sm"
        :get-value-label="(value: number | null | undefined) => value === null || value === undefined ? t('knit.admin.files.finishing') : `${value}%`"
      />
    </div>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="error"
      orientation="horizontal"
      :actions="canRetry && pending ? [{ label: t('knit.admin.files.retry'), icon: 'i-lucide-rotate-ccw', color: 'error', variant: 'outline', size: 'xs', onClick: retry }] : []"
      close
      @update:open="dismiss"
    />

    <UFileUpload
      v-if="!uploading"
      v-model="selected"
      :accept="accept"
      :label="label ?? (modelValue ? t('knit.admin.files.replace') : t('knit.admin.files.drop'))"
      v-bind="hint !== undefined ? { description: hint } : {}"
      :disabled="disabled"
      :preview="false"
      icon="i-lucide-upload"
      :class="modelValue ? 'min-h-20 w-full' : 'min-h-28 w-full'"
    />
  </div>
</template>
