<script setup lang="ts">
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { Clipboard, Plus, Trash2, X } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useNotesStore } from '@/stores/notes'
import { useToastsStore } from '@/stores/toasts'
import ConfirmDialog from './ConfirmDialog.vue'

const notes = useNotesStore()
const toasts = useToastsStore()
const copiedId = ref('')
const confirmRemoveOpen = ref(false)
const activeNote = computed(() => notes.editing)

async function copyNote(id: string, body: string) {
  try {
    await navigator.clipboard.writeText(body)
    copiedId.value = id
    window.setTimeout(() => { if (copiedId.value === id) copiedId.value = '' }, 1200)
  } catch {
    toasts.push({ title: "Couldn't copy note", message: 'The browser blocked clipboard access. Try again from the HTTPS app or localhost.', tone: 'error' })
  }
}

function updateBody(event: Event) {
  if (!activeNote.value) return
  notes.update(activeNote.value.id, (event.target as HTMLTextAreaElement).value)
}

function removeNote() {
  if (!activeNote.value) return
  notes.remove(activeNote.value.id)
  confirmRemoveOpen.value = false
}
</script>

<template>
  <DialogRoot :open="notes.dialog !== null" @update:open="(open) => !open && notes.close()">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-overlay" />
      <DialogContent class="fixed left-1/2 top-1/2 z-50 flex max-h-[85dvh] w-[min(92vw,38rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-border bg-surface text-fg shadow-xl">
        <header class="flex min-h-12 items-center gap-2 border-b border-border px-3">
          <button v-if="notes.dialog === 'edit'" type="button" aria-label="Back to notes" class="touch-target min-h-10 min-w-10 rounded hover:bg-tree-header" @click="notes.backToList">←</button>
          <DialogTitle class="min-w-0 flex-1 truncate font-semibold">{{ notes.dialog === 'edit' ? 'Edit note' : 'Notes' }}</DialogTitle>
          <button v-if="notes.dialog === 'list'" type="button" aria-label="Add note" title="Add note" class="touch-target min-h-10 min-w-10 rounded hover:bg-tree-header" @click="notes.create()"><Plus :size="18" aria-hidden="true" /></button>
          <DialogClose aria-label="Close notes" class="touch-target min-h-10 min-w-10 rounded hover:bg-tree-header"><X :size="18" aria-hidden="true" /></DialogClose>
        </header>
        <DialogDescription class="sr-only">{{ notes.dialog === 'edit' ? 'Edit the note body. Changes save automatically.' : 'Saved notes for your account.' }}</DialogDescription>
        <section v-if="notes.dialog === 'list'" class="min-h-0 flex-1 overflow-y-auto p-3">
          <p v-if="notes.loading" role="status" class="p-4 text-center text-sm text-muted">Loading notes…</p>
          <p v-else-if="!notes.items.length && !notes.error" class="p-6 text-center text-sm text-muted">No notes yet. Add a note or save selected terminal text.</p>
          <ul v-else class="space-y-2">
            <li v-for="note in notes.items" :key="note.id" class="flex min-w-0 items-stretch gap-2 rounded border border-border">
              <button type="button" class="min-h-12 min-w-0 flex-1 overflow-hidden px-3 py-2 text-left hover:bg-tree-header focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent" :aria-label="`Edit note: ${note.body.slice(0, 80) || 'empty note'}`" @click="notes.edit(note.id)">
                <span class="line-clamp-2 overflow-hidden whitespace-pre-wrap break-words text-sm">{{ note.body || 'Empty note' }}</span>
                <span v-if="notes.unsavedIds.includes(note.id)" class="mt-1 block text-xs text-danger">Not saved yet</span>
              </button>
              <button type="button" class="touch-target min-h-11 min-w-11 self-center rounded hover:bg-tree-header" :aria-label="`Copy note: ${note.body.slice(0, 80) || 'empty note'}`" :title="copiedId === note.id ? 'Copied' : 'Copy note'" @click="copyNote(note.id, note.body)">
                <Clipboard v-if="copiedId !== note.id" :size="17" aria-hidden="true" />
                <span v-else class="text-xs" aria-hidden="true">✓</span>
              </button>
            </li>
          </ul>
        </section>
        <section v-else-if="activeNote" class="flex min-h-0 flex-1 flex-col p-3">
          <textarea
            :value="activeNote.body"
            aria-label="Note body"
            autocomplete="off"
            autofocus
            placeholder="Write a note…"
            class="min-h-40 flex-1 resize-y rounded border border-border bg-bg p-3 text-base text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent"
            @input="updateBody"
          />
          <p class="mt-2 min-h-5 text-xs text-muted" role="status" aria-live="polite">{{ notes.error || (notes.saving ? 'Saving…' : 'Changes save automatically') }}</p>
          <button v-if="notes.error" type="button" class="touch-target mt-1 min-h-11 self-start rounded border border-border px-3 text-sm hover:bg-tree-header" :disabled="notes.loading || notes.saving" @click="notes.retry">Retry save</button>
          <button type="button" aria-label="Remove note" class="touch-target mt-2 flex min-h-11 items-center gap-2 self-start rounded border border-danger px-3 text-sm text-danger hover:bg-tree-header" @click="confirmRemoveOpen = true">
            <Trash2 :size="16" aria-hidden="true" />
            Remove note
          </button>
        </section>
        <p v-if="notes.error && notes.dialog === 'list'" class="border-t border-border p-3 text-sm text-danger" role="alert">{{ notes.error }}</p>
        <button v-if="notes.error && notes.dialog === 'list'" type="button" class="touch-target mx-3 mb-3 min-h-11 rounded border border-border px-3 text-sm hover:bg-tree-header" :disabled="notes.loading" @click="notes.retry">Retry notes</button>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
  <ConfirmDialog
    v-model:open="confirmRemoveOpen"
    title="Remove this note?"
    body="This permanently removes the note from your account."
    action="Remove note"
    :danger="true"
    @confirm="removeNote"
  />
</template>
