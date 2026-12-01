import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { stubFetch } from '@/test-utils'
import { useNotesStore } from './notes'

beforeEach(() => setActivePinia(createPinia()))
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('account notes', () => {
  it('loads saved titleless notes, creates from text, and auto-saves edits', async () => {
    vi.useFakeTimers()
    const saved = { version: 1, notes: [{ id: 'old', body: 'persisted body' }] }
    const calls = stubFetch((method) => method === 'GET'
      ? { status: 200, body: saved }
      : { status: 204 })
    const notes = useNotesStore()
    await notes.load()
    expect(notes.items).toEqual(saved.notes)
    expect(calls[0]).toMatchObject({ method: 'GET', path: '/api/ui-state/notes' })

    await notes.create('selected terminal text')
    expect(notes.dialog).toBe('edit')
    expect(notes.editing?.body).toBe('selected terminal text')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(calls.at(-1)).toMatchObject({ method: 'PUT', path: '/api/ui-state/notes' })

    const id = notes.editing!.id
    notes.update(id, 'updated body\nsecond line')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(calls.at(-1)?.body).toEqual({ version: 1, notes: [
      { id, body: 'updated body\nsecond line' },
      { id: 'old', body: 'persisted body' },
    ] })
  })

  it('keeps a new note locally and never persists it when the initial load fails', async () => {
    stubFetch(() => ({ status: 503, body: { error: 'unavailable' } }))
    const notes = useNotesStore()
    await notes.load()
    await notes.create('selection')
    expect(notes.items.map((note) => note.body)).toEqual(['selection'])
    expect(notes.loaded).toBe(false)
    expect(notes.error).toMatch(/isn't saved yet/i)
    expect(notes.unsavedIds).toEqual([notes.items[0].id])
  })

  it('does not replace a saved but invalid notes document', async () => {
    const calls = stubFetch((method) => method === 'GET'
      ? { status: 200, body: { version: 9, notes: [{ id: 'old', body: 'private data' }] } }
      : { status: 204 })
    const notes = useNotesStore()
    await notes.load()
    await notes.create('new')
    expect(notes.loaded).toBe(false)
    expect(notes.items.map((note) => note.body)).toEqual(['new'])
    expect(calls.some((call) => call.method === 'PUT')).toBe(false)
  })

  it('keeps a selected-text draft and saves it with existing notes after retrying a failed load', async () => {
    let reads = 0
    const calls = stubFetch((method) => {
      if (method === 'GET' && ++reads === 1) return { status: 503, body: { error: 'unavailable' } }
      if (method === 'GET') return { status: 200, body: { version: 1, notes: [{ id: 'saved', body: 'existing note' }] } }
      return { status: 204 }
    })
    const notes = useNotesStore()
    await notes.create('selected terminal text')
    expect(notes.dialog).toBe('edit')
    expect(notes.editing?.body).toBe('selected terminal text')
    expect(notes.error).toMatch(/saved yet/i)

    await notes.retry()
    await flushPromises()
    expect(notes.loaded).toBe(true)
    expect(notes.items.map((note) => note.body)).toEqual(['selected terminal text', 'existing note'])
    expect(calls.at(-1)).toMatchObject({ method: 'PUT', path: '/api/ui-state/notes', body: { version: 1, notes: [
      { id: expect.any(String), body: 'selected terminal text' },
      { id: 'saved', body: 'existing note' },
    ] } })
    expect(notes.unsavedIds).toEqual([])
  })

  it('clears account notes when the user signs out', async () => {
    stubFetch((method) => method === 'GET' ? { status: 200, body: { version: 1, notes: [{ id: 'a', body: 'private' }] } } : { status: 204 })
    const notes = useNotesStore()
    await notes.load()
    notes.signOut()
    expect(notes.items).toEqual([])
    expect(notes.loaded).toBe(false)
    expect(notes.dialog).toBeNull()
  })
})
