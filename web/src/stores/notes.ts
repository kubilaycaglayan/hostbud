import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { getUIState, putUIState } from '@/api/client'

export type Note = { id: string; body: string }
type NotesDocument = { version: 1; notes: Note[] }

function parseNotes(value: unknown): Note[] {
  if (value === null) return []
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || !('notes' in value) || !Array.isArray(value.notes)) throw new Error('invalid notes document')
  const parsed: Note[] = []
  for (const item of value.notes) {
    if (!item || typeof item !== 'object' || !('id' in item) || !('body' in item) || typeof item.id !== 'string' || typeof item.body !== 'string') throw new Error('invalid note')
    parsed.push({ id: item.id, body: item.body })
  }
  return parsed
}

export const useNotesStore = defineStore('notes', () => {
  const items = ref<Note[]>([])
  const loaded = ref(false)
  const loading = ref(false)
  const saving = ref(false)
  const error = ref('')
  const unsavedIds = ref<string[]>([])
  const dialog = ref<'list' | 'edit' | null>(null)
  const editingId = ref('')
  const editing = computed(() => items.value.find((item) => item.id === editingId.value) ?? null)
  let timer: ReturnType<typeof setTimeout> | undefined
  let saveChain = Promise.resolve()
  let pendingSaves = 0
  let loadPromise: Promise<void> | undefined

  async function load() {
    if (loaded.value) return
    if (loadPromise) return loadPromise
    loading.value = true
    error.value = ''
    loadPromise = (async () => {
      try {
        const saved = parseNotes(await getUIState<NotesDocument>('notes'))
        const drafts = items.value.filter((note) => unsavedIds.value.includes(note.id))
        const draftIds = new Set(drafts.map((note) => note.id))
        items.value = [...drafts, ...saved.filter((note) => !draftIds.has(note.id))]
        loaded.value = true
      } catch {
        error.value = "Couldn't load your notes. Try again."
      } finally {
        loading.value = false
        loadPromise = undefined
      }
    })()
    return loadPromise
  }

  function persist(keepalive = false) {
    if (!loaded.value) return Promise.resolve()
    if (timer) clearTimeout(timer)
    timer = undefined
    const snapshot: NotesDocument = { version: 1, notes: items.value.map(({ id, body }) => ({ id, body })) }
    pendingSaves++
    saving.value = true
    error.value = ''
    const operation = saveChain.then(() => putUIState('notes', snapshot, { keepalive }))
    saveChain = operation.catch(() => {})
    return operation.then(() => { error.value = '' }).catch(() => {
      error.value = "Couldn't save your note. Check your connection and edit it again to retry."
    }).then((result) => {
      if (!error.value) unsavedIds.value = []
      return result
    }).finally(() => { pendingSaves--; saving.value = pendingSaves > 0 })
  }

  function scheduleSave() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { void persist() }, 300)
  }

  async function openList() {
    await load()
    dialog.value = 'list'
  }

  async function create(body = '') {
    const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
    items.value.unshift({ id, body })
    unsavedIds.value.push(id)
    editingId.value = id
    dialog.value = 'edit'
    if (!loaded.value) await load()
    if (loaded.value) scheduleSave()
    else error.value = "Couldn't load saved notes. This note isn't saved yet; check your connection and retry."
  }

  function edit(id: string) {
    editingId.value = id
    dialog.value = 'edit'
  }

  function update(id: string, body: string) {
    const note = items.value.find((item) => item.id === id)
    if (!note || note.body === body) return
    note.body = body
    if (!unsavedIds.value.includes(id)) unsavedIds.value.push(id)
    scheduleSave()
  }

  function remove(id: string) {
    if (!items.value.some((item) => item.id === id)) return
    items.value = items.value.filter((item) => item.id !== id)
    unsavedIds.value = unsavedIds.value.filter((unsavedId) => unsavedId !== id)
    if (editingId.value === id) {
      editingId.value = ''
      dialog.value = 'list'
    }
    if (loaded.value) scheduleSave()
  }

  async function retry() {
    if (!loaded.value) await load()
    if (!loaded.value) {
      error.value = "Couldn't load saved notes. Check your connection and retry."
      return
    }
    await persist()
  }

  function backToList() {
    void persist()
    dialog.value = 'list'
    editingId.value = ''
  }

  function close() {
    void persist()
    dialog.value = null
    editingId.value = ''
  }

  function signOut() {
    if (timer) clearTimeout(timer)
    timer = undefined
    items.value = []
    loaded.value = false
    loading.value = false
    loadPromise = undefined
    saving.value = false
    pendingSaves = 0
    error.value = ''
    unsavedIds.value = []
    dialog.value = null
    editingId.value = ''
  }

  return { items, loaded, loading, saving, error, unsavedIds, dialog, editingId, editing, load, openList, create, edit, update, remove, retry, backToList, close, persist, signOut }
})
