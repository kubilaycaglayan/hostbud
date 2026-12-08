import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

export const LATENCY_MEASUREMENT_MS = 30_000

/** A click-to-measure, desktop-only view of the focused terminal's WS RTT. */
export const useLatencyStore = defineStore('latency', () => {
  const active = ref(false)
  const paneId = ref<string | null>(null)
  const value = ref<number | null>(null)
  let timer: ReturnType<typeof setTimeout> | null = null

  const display = computed(() => value.value === null ? '' : `${Math.round(value.value)} ms`)

  function stop() {
    if (timer !== null) clearTimeout(timer)
    timer = null
    active.value = false
    paneId.value = null
    value.value = null
  }

  function start(id: string) {
    stop()
    active.value = true
    paneId.value = id
    timer = setTimeout(stop, LATENCY_MEASUREMENT_MS)
  }

  function report(id: string, latencyMs: number | null) {
    if (active.value && paneId.value === id && latencyMs !== null) value.value = latencyMs
  }

  return { active, paneId, value, display, start, stop, report }
})
