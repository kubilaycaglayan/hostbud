import { flushPromises, mount } from '@vue/test-utils'
import type { Terminal } from '@xterm/xterm'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubFetch } from '@/test-utils'
import TerminalMenu from './TerminalMenu.vue'

beforeEach(() => setActivePinia(createPinia()))
afterEach(async () => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  await flushPromises()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
  await flushPromises()
})

const mounted: ReturnType<typeof mount>[] = []

function fakeTerm(selection = '', mouseTrackingMode = 'none', readSelection?: () => string) {
  return {
    hasSelection: () => (readSelection?.() ?? selection) !== '',
    getSelection: () => readSelection?.() ?? selection,
    modes: { mouseTrackingMode },
    paste: vi.fn(),
    selectAll: vi.fn(),
    focus: vi.fn(),
  }
}

async function mountMenu(term: ReturnType<typeof fakeTerm>) {
  const wrapper = mount(TerminalMenu, {
    props: { term: term as unknown as Terminal },
    slots: { default: '<div data-testid="terminal">term</div>' },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

async function rightClick(init: MouseEventInit = {}) {
  const el = document.querySelector('[data-testid=terminal]')!
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5, ...init }))
  await flushPromises()
}

const item = (name: string) =>
  [...document.querySelectorAll('[role=menuitem]')].find((x) => x.textContent?.trim() === name) as HTMLElement
const menu = () => document.querySelector('[role=menu]')

async function choose(name: string) {
  item(name).click()
  await flushPromises()
}

describe('TerminalMenu', () => {
  it('Copy is disabled without a selection', async () => {
    await mountMenu(fakeTerm(''))
    await rightClick()
    expect(menu()?.getAttribute('aria-label')).toBe('Terminal menu')
    expect(item('Copy').hasAttribute('data-disabled')).toBe(true)
    expect(item('Paste').hasAttribute('data-disabled')).toBe(false)
  })

  it('Copy writes the selection', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const t = fakeTerm('selected')
    await mountMenu(t)
    await rightClick()
    expect(item('Copy').hasAttribute('data-disabled')).toBe(false)
    await choose('Copy')
    expect(writeText).toHaveBeenCalledWith('selected')
  })

  it('saves selected terminal text as a new note and opens it for editing', async () => {
    stubFetch((method) => method === 'GET' ? { status: 404, body: { error: 'nothing saved yet' } } : { status: 204 })
    const t = fakeTerm('selected note body')
    await mountMenu(t)
    await rightClick()
    expect(item('Save as a note').hasAttribute('data-disabled')).toBe(false)
    await choose('Save as a note')
    await flushPromises()
    const { useNotesStore } = await import('@/stores/notes')
    const notes = useNotesStore()
    expect(notes.dialog).toBe('edit')
    expect(notes.editing?.body).toBe('selected note body')
  })

  it('uses the text selected when the context menu opened, even if terminal focus clears it', async () => {
    stubFetch((method) => method === 'GET' ? { status: 404, body: { error: 'nothing saved yet' } } : { status: 204 })
    let selection = 'selection before menu focus'
    await mountMenu(fakeTerm('', 'none', () => selection))
    await rightClick()
    selection = ''
    await choose('Save as a note')
    const { useNotesStore } = await import('@/stores/notes')
    const notes = useNotesStore()
    expect(notes.editing?.body).toBe('selection before menu focus')
  })

  it('preserves the full sentence selection before a right-click changes xterm selection', async () => {
    stubFetch((method) => method === 'GET' ? { status: 404, body: { error: 'nothing saved yet' } } : { status: 204 })
    let selection = 'A sentence with several selected words.'
    await mountMenu(fakeTerm('', 'none', () => selection))
    document.querySelector('[data-testid=terminal]')!.addEventListener('contextmenu', () => { selection = 'A' }, { once: true })
    await rightClick()
    await choose('Save as a note')
    const { useNotesStore } = await import('@/stores/notes')
    expect(useNotesStore().editing?.body).toBe('A sentence with several selected words.')
  })

  it('keeps selected text visible and reports a retry when saved notes cannot load', async () => {
    stubFetch(() => ({ status: 503, body: { error: 'unavailable' } }))
    await mountMenu(fakeTerm('offline selected text'))
    await rightClick()
    await choose('Save as a note')
    const { useNotesStore } = await import('@/stores/notes')
    const notes = useNotesStore()
    expect(notes.dialog).toBe('edit')
    expect(notes.editing?.body).toBe('offline selected text')
    expect(notes.error).toMatch(/not saved|retry/i)
  })

  it('Paste calls term.paste with the clipboard text, then refocuses the terminal', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { readText: async () => 'line 1\nline 2' } })
    const t = fakeTerm()
    await mountMenu(t)
    await rightClick()
    await choose('Paste')
    expect(t.paste).toHaveBeenCalledWith('line 1\nline 2')
    expect(t.focus).toHaveBeenCalled()
  })

  it('Select all', async () => {
    const t = fakeTerm()
    await mountMenu(t)
    await rightClick()
    await choose('Select all')
    expect(t.selectAll).toHaveBeenCalled()
  })

  it('a program capturing the mouse gets plain right-clicks; Shift or Option opens the menu', async () => {
    await mountMenu(fakeTerm('', 'vt200'))
    await rightClick()
    expect(menu()).toBeNull()
    await rightClick({ shiftKey: true })
    expect(menu()).not.toBeNull()
  })

  it('Option+right-click (macOS) also opens it over a mouse-capturing program', async () => {
    await mountMenu(fakeTerm('', 'any'))
    await rightClick({ altKey: true })
    expect(menu()).not.toBeNull()
  })
})
