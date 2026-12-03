import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_TERMINAL_SCROLL_SENSITIVITY,
  TERMINAL_SCROLL_SENSITIVITY_KEY,
  useTerminalSettingsStore,
} from './terminalSettings'

describe('terminal settings', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('defaults to xterm sensitivity and persists the updated value', async () => {
    const settings = useTerminalSettingsStore()
    expect(settings.scrollSensitivity).toBe(DEFAULT_TERMINAL_SCROLL_SENSITIVITY)
    settings.setScrollSensitivity(2.5)
    await Promise.resolve()
    expect(localStorage.getItem(TERMINAL_SCROLL_SENSITIVITY_KEY)).toBe('2.5')
    setActivePinia(createPinia())
    expect(useTerminalSettingsStore().scrollSensitivity).toBe(2.5)
  })

  it('clamps changes and ignores invalid stored values', () => {
    const settings = useTerminalSettingsStore()
    settings.setScrollSensitivity(10)
    expect(settings.scrollSensitivity).toBe(5)
    localStorage.setItem(TERMINAL_SCROLL_SENSITIVITY_KEY, '99')
    setActivePinia(createPinia())
    expect(useTerminalSettingsStore().scrollSensitivity).toBe(DEFAULT_TERMINAL_SCROLL_SENSITIVITY)
  })
})
