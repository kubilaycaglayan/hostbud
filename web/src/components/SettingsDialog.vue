<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { queuesApi, supervisorApi } from '@/api/client'
import type { SupervisorStatus } from '@/api/types'
import ConfirmDialog from './ConfirmDialog.vue'
import FormError from './FormError.vue'
import NotificationSettings from './NotificationSettings.vue'
import { capacityError, capacityValue } from '@/lib/queue'
import { useNotificationsStore } from '@/stores/notifications'
import { useQueuesStore } from '@/stores/queues'
import { useTerminalSettingsStore, MIN_TERMINAL_SCROLL_SENSITIVITY, MAX_TERMINAL_SCROLL_SENSITIVITY } from '@/stores/terminalSettings'
import { describeError } from '@/stores/toasts'

// Settings (V2-M2): the per-machine cap on parallel queue runs. The server
// validates it too (1–32, or null for no cap) and publishes queue.changed,
// so the Queue panel's waiting state updates live.
const props = defineProps<{ compact?: boolean; machine: string }>()
const open = defineModel<boolean>('open', { default: false })

const queues = useQueuesStore()
const notifications = useNotificationsStore()
const terminalSettings = useTerminalSettingsStore()
const text = ref('')
const saved = ref('')
const savedText = ref('')
const loading = ref(false)
const busy = ref(false)
const touched = ref(false)
const error = ref<{ title: string; message: string; hint?: string } | null>(null)
const problem = computed(() => capacityError(text.value))
const supervisor = ref<SupervisorStatus | null>(null)

watch(open, async (isOpen) => {
  if (!isOpen) return
  touched.value = false
  error.value = null
  saved.value = ''
  loading.value = true
  if (!queues.loaded) void queues.load()
  void notifications.load() // V2-M3: the account's current settings
  void supervisorApi.status().then((status) => { supervisor.value = status }).catch(() => { supervisor.value = null })
  try {
    const c = await queuesApi.capacity(props.machine)
    text.value = c.maxConcurrentRuns === null ? (queues.parallelQueues ? '2' : '') : String(c.maxConcurrentRuns)
    savedText.value = text.value
  } catch (e) {
    error.value = { title: "Couldn't load the settings", ...describeError(e) }
  } finally {
    loading.value = false
  }
}, { immediate: true })

// A changed cap is saved only after the owner confirms it.
const confirmOpen = ref(false)
const confirmTitle = computed(() => `Change the maximum parallel runs to ${text.value.trim() || 'the default (2 when parallel queues are on)'}?`)
function save() {
  touched.value = true
  saved.value = ''
  if (problem.value) return
  if (text.value.trim() !== savedText.value.trim()) confirmOpen.value = true
  else void persist()
}

async function persist() {
  busy.value = true
  error.value = null
  try {
    const c = await queuesApi.setCapacity(props.machine, capacityValue(text.value))
    text.value = c.maxConcurrentRuns === null ? (queues.parallelQueues ? '2' : '') : String(c.maxConcurrentRuns)
    savedText.value = text.value
    saved.value = c.maxConcurrentRuns === null ? 'Saved: default limit (2 when parallel queues are on).' : `Saved: at most ${c.maxConcurrentRuns} at once.`
  } catch (e) {
    error.value = { title: "Couldn't save the cap", ...describeError(e) }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40 bg-overlay" />
      <DialogContent
        class="fixed z-40 flex flex-col overflow-hidden border border-border bg-surface text-fg"
        :class="props.compact ? 'inset-0 h-dvh w-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]' : 'left-1/2 top-1/2 max-h-[min(40rem,85vh)] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded'"
      >
        <div class="flex items-start justify-between gap-2 border-b border-border px-3 py-2">
          <div class="min-w-0">
            <DialogTitle class="text-base font-bold">
              Settings
            </DialogTitle>
            <DialogDescription class="text-sm text-muted">
              Notifications for your account, and settings for this machine.
            </DialogDescription>
          </div>
          <DialogClose aria-label="Close settings" title="Close" class="touch-target inline-flex min-h-11 min-w-11 items-center justify-center rounded border border-border">
            ×
          </DialogClose>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto p-3">
          <NotificationSettings class="mb-4 border-b border-border pb-4" />
          <section class="mb-4 border-b border-border pb-4 text-sm" data-testid="terminal-scroll-settings">
            <h2 class="font-bold">Terminal scrolling</h2>
            <label class="mt-2 block" for="terminal-scroll-sensitivity">
              Touchpad scroll speed ({{ terminalSettings.scrollSensitivity.toFixed(2).replace(/0+$/, '').replace(/\.$/, '') }}×)
            </label>
            <input
              id="terminal-scroll-sensitivity"
              aria-label="Touchpad scroll speed"
              type="range"
              autocomplete="off"
              :min="MIN_TERMINAL_SCROLL_SENSITIVITY"
              :max="MAX_TERMINAL_SCROLL_SENSITIVITY"
              step="0.25"
              :value="terminalSettings.scrollSensitivity"
              class="mt-2 w-full accent-accent"
              @input="terminalSettings.setScrollSensitivity(Number(($event.target as HTMLInputElement).value))"
            >
            <p class="text-muted">Updates open terminals immediately and is remembered in this browser. Higher values scroll farther per gesture.</p>
          </section>
          <section v-if="supervisor" data-testid="supervisor-settings" class="mb-4 border-b border-border pb-4 text-sm">
            <h2 class="font-bold">Quiet run supervisor</h2>
            <p v-if="!supervisor.enabled" class="mt-1 text-muted">Off. {{ supervisor.reason }}</p>
            <p v-else class="mt-1 text-muted">On: {{ supervisor.provider }} / {{ supervisor.model }}; up to {{ supervisor.maxPerRunHour }} classifications per run per hour. Recent pane text leaves this host for the provider. {{ supervisor.scrub ? 'Common secrets are scrubbed first.' : 'Secret scrubbing is disabled.' }} Flags are advisory and never advance a queue.</p>
          </section>
          <FormError v-if="error" id="settings-error" :title="error.title" :message="error.message" :hint="error.hint" />
          <form class="flex flex-col gap-2" aria-label="Queue runs" @submit.prevent="save">
            <h2 class="font-bold">
              Queue runs
            </h2>
            <p class="text-sm text-muted">
              Maximum simultaneous queue runs on this machine. A stale run counts until you act on it. Parallel queues default to 2; the limit is ignored while parallel queues are off.
            </p>
            <p v-if="!queues.parallelQueues" data-testid="parallel-off" class="text-sm text-muted">
              Parallel queues are off (Queue panel → Run queues in parallel), so the cap does not apply. Turning them on requires confirmation.
            </p>
            <label class="block">Maximum parallel runs
              <input
                v-model="text"
                type="text"
                inputmode="numeric"
                autocomplete="off"
                placeholder="2 when parallel queues are on"
                :disabled="loading"
                :aria-invalid="touched && problem ? 'true' : undefined"
                class="mt-1 min-h-11 w-full rounded border border-border bg-bg px-3 text-base"
              >
            </label>
            <p v-if="touched && problem" class="text-sm text-danger">
              {{ problem }}
            </p>
            <p v-if="saved" role="status" class="text-sm text-ok">
              {{ saved }}
            </p>
            <div class="flex justify-end">
              <button type="submit" :disabled="busy || loading" class="touch-target min-h-11 rounded bg-accent px-3 font-bold text-bg">
                Save
              </button>
            </div>
          </form>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
  <ConfirmDialog
    v-model:open="confirmOpen"
    :title="confirmTitle"
    body="Queue runs on this machine start only while fewer than this many are active."
    action="Change limit"
    :compact="props.compact"
    @confirm="persist"
  />
</template>
