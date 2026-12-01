import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubFetch } from '@/test-utils'
import NotesDialog from './NotesDialog.vue'
import { useNotesStore } from '@/stores/notes'

beforeEach(() => setActivePinia(createPinia()))
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = '' })

describe('NotesDialog', () => {
  it('shows titleless rows and copies the complete note body through the browser clipboard', async () => {
    const body = 'first line\nsecond line\nthird line\nfourth line'
    stubFetch((method) => method === 'GET' ? { status: 200, body: { version: 1, notes: [{ id: 'n1', body }] } } : { status: 204 })
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    const store = useNotesStore()
    await store.openList()
    const wrapper = mount(NotesDialog, { attachTo: document.body })
    await flushPromises()

    const row = document.querySelector('li')!
    expect(row.textContent).toContain('first line')
    expect(row.querySelector('h1,h2,h3')).toBeNull()
    const preview = row.querySelector('span')!
    expect(preview.classList).toContain('[-webkit-line-clamp:2]')
    expect([...preview.classList]).not.toContain('[-webkit-line-clamp:3]')
    row.querySelector<HTMLButtonElement>('button[aria-label^="Copy note"]')!.click()
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(body)
    wrapper.unmount()
  })

  it('opens a note body for editing and saves body changes automatically', async () => {
    const calls = stubFetch((method) => method === 'GET' ? { status: 200, body: { version: 1, notes: [{ id: 'n1', body: 'before' }] } } : { status: 204 })
    const store = useNotesStore()
    await store.openList()
    const wrapper = mount(NotesDialog, { attachTo: document.body })
    await flushPromises()
    document.querySelector<HTMLButtonElement>('li button[aria-label^="Edit note"]')!.click()
    await flushPromises()
    const textarea = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Note body"]')!
    textarea.value = 'after'
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.waitFor(() => expect(calls.some((call) => call.method === 'PUT' && (call.body as { notes?: { body: string }[] }).notes?.[0]?.body === 'after')).toBe(true), { timeout: 1000 })
    expect(document.querySelector('[role="status"]')?.textContent).toContain('Changes save automatically')
    wrapper.unmount()
  })
})
