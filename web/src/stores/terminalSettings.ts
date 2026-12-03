import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

export const TERMINAL_SCROLL_SENSITIVITY_KEY = 'hostbud.terminalScrollSensitivity'
export const DEFAULT_TERMINAL_SCROLL_SENSITIVITY = 1
export const MIN_TERMINAL_SCROLL_SENSITIVITY = 1
export const MAX_TERMINAL_SCROLL_SENSITIVITY = 5

function readSensitivity(): number {
  try {
    const value = Number(window.localStorage.getItem(TERMINAL_SCROLL_SENSITIVITY_KEY))
    return Number.isFinite(value) && value >= MIN_TERMINAL_SCROLL_SENSITIVITY && value <= MAX_TERMINAL_SCROLL_SENSITIVITY
      ? value
      : DEFAULT_TERMINAL_SCROLL_SENSITIVITY
  } catch {
    return DEFAULT_TERMINAL_SCROLL_SENSITIVITY
  }
}

export const useTerminalSettingsStore = defineStore('terminalSettings', () => {
  const scrollSensitivity = ref(readSensitivity())

  watch(scrollSensitivity, (value) => {
    try { window.localStorage.setItem(TERMINAL_SCROLL_SENSITIVITY_KEY, String(value)) } catch { /* storage may be disabled */ }
  })

  function setScrollSensitivity(value: number) {
    scrollSensitivity.value = Math.min(MAX_TERMINAL_SCROLL_SENSITIVITY, Math.max(MIN_TERMINAL_SCROLL_SENSITIVITY, value))
  }

  return { scrollSensitivity, setScrollSensitivity }
})
