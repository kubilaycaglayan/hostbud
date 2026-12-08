import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { LATENCY_MEASUREMENT_MS, useLatencyStore } from './latency'

describe('latency store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers()
  })

  it('records only the clicked pane for 30 seconds, then clears', () => {
    const store = useLatencyStore()

    store.start('pane-a')
    store.report('pane-b', 12.4)
    expect(store.active).toBe(true)
    expect(store.value).toBeNull()

    store.report('pane-a', 12.4)
    expect(store.display).toBe('12 ms')

    vi.advanceTimersByTime(LATENCY_MEASUREMENT_MS - 1)
    expect(store.active).toBe(true)
    vi.advanceTimersByTime(1)
    expect(store.active).toBe(false)
    expect(store.display).toBe('')
  })

  it('restarts the 30-second window when clicked again', () => {
    const store = useLatencyStore()

    store.start('pane-a')
    vi.advanceTimersByTime(20_000)
    store.start('pane-b')
    store.report('pane-a', 20)
    store.report('pane-b', 30)
    expect(store.display).toBe('30 ms')

    vi.advanceTimersByTime(20_000)
    expect(store.active).toBe(true)
    vi.advanceTimersByTime(10_000)
    expect(store.active).toBe(false)
  })
})
