import { expect, test } from '../helpers/fixtures.ts'
import { ctl } from '../helpers/ctl.ts'
import { clipboard, dragAcross, openShell, termSelection } from '../helpers/shell.ts'
import { uniqueName } from '../helpers/target.ts'

test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

test('(T45) Notes save edits automatically, copy the whole body, and preserve selected terminal text', { tag: '@desktop' }, async ({ page, ui, target }) => {
  await target.resetTmux()
  const session = await openShell(ui, target, 'e2e-notes')
  const selected = `${uniqueName('note-selection')} has several selected words`
  await ui.type(`echo ${selected}`, true)
  await expect.poll(() => target.capture(session)).toContain(selected)
  await dragAcross(page, selected)
  await expect.poll(() => termSelection(page)).toBe(selected)

  const rect = (await page.evaluate((text) => window.__hostbud!.termTextRect(text), selected))!
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2, { button: 'right' })
  await page.getByRole('menu', { name: 'Terminal menu' }).getByRole('menuitem', { name: 'Save as a note' }).click()
  const editor = page.getByRole('dialog', { name: 'Edit note' })
  await expect(editor).toBeVisible()
  const textarea = editor.getByRole('textbox', { name: 'Note body' })
  await expect(textarea).toHaveValue(selected)
  const fullBody = `${selected}\nsecond line\nthird line\nfourth line`
  await textarea.fill(fullBody)
  await expect(editor.getByRole('status')).toContainText('Changes save automatically')
  await editor.getByRole('button', { name: 'Back to notes' }).click()

  const notesDialog = page.getByRole('dialog', { name: 'Notes' })
  await expect(notesDialog.getByRole('button', { name: `Edit note: ${selected}` })).toBeVisible()
  await notesDialog.getByRole('button', { name: `Copy note: ${selected}` }).click()
  await expect.poll(() => clipboard.read(page)).toBe(fullBody)

  await ctl.restartApp()
  await page.reload()
  await ui.open()
  await page.getByRole('banner').getByRole('button', { name: 'Notes' }).click()
  const restoredNotesDialog = page.getByRole('dialog', { name: 'Notes' })
  await expect(restoredNotesDialog).toContainText(selected)
  const preview = restoredNotesDialog.locator('li button[aria-label^="Edit note"] span').first()
  await expect.poll(() => preview.evaluate((element) => getComputedStyle(element).webkitLineClamp)).toBe('2')
  await page.getByRole('dialog', { name: 'Notes' }).getByRole('button', { name: `Edit note: ${selected}` }).click()
  await expect(page.getByRole('textbox', { name: 'Note body' })).toHaveValue(fullBody)
})

test('(T45) Notes can be created from the Notes button and copied from a row', { tag: '@desktop' }, async ({ page, ui }) => {
  await ui.open()
  await page.getByRole('banner').getByRole('button', { name: 'Notes' }).click()
  const dialog = page.getByRole('dialog', { name: 'Notes' })
  await dialog.getByRole('button', { name: 'Add note' }).click()
  await page.getByRole('textbox', { name: 'Note body' }).fill('manual note body')
  await expect(page.getByRole('dialog', { name: 'Edit note' }).getByRole('status')).toContainText('Changes save automatically')
  await page.getByRole('dialog', { name: 'Edit note' }).getByRole('button', { name: 'Back to notes' }).click()
  await expect(dialog.getByRole('button', { name: 'Edit note: manual note body' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Copy note: manual note body' }).click()
  await expect.poll(() => clipboard.read(page)).toBe('manual note body')
})

test('(T45) Saving selected text stays editable and can be retried after a notes load failure', { tag: '@desktop' }, async ({ page, ui, target }) => {
  await target.resetTmux()
  let online = false
  await page.route('**/api/ui-state/notes', async (route) => {
    if (!online) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'unavailable' }) })
    } else if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ version: 1, notes: [] }) })
    } else {
      await route.fulfill({ status: 204, body: '' })
    }
  })
  const session = await openShell(ui, target, 'e2e-notes-offline')
  const selected = `${uniqueName('offline-note-selection')} has several selected words`
  await ui.type(`echo ${selected}`, true)
  await expect.poll(() => target.capture(session)).toContain(selected)
  await dragAcross(page, selected)
  await expect.poll(() => termSelection(page)).toBe(selected)

  const rect = (await page.evaluate((text) => window.__hostbud!.termTextRect(text), selected))!
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2, { button: 'right' })
  await page.getByRole('menu', { name: 'Terminal menu' }).getByRole('menuitem', { name: 'Save as a note' }).click()
  const editor = page.getByRole('dialog', { name: 'Edit note' })
  await expect(editor.getByRole('textbox', { name: 'Note body' })).toHaveValue(selected)
  await expect(editor.getByRole('status')).toContainText("isn't saved yet")

  online = true
  await editor.getByRole('button', { name: 'Retry save' }).click()
  await expect(editor.getByRole('status')).toContainText('Changes save automatically')
  await editor.getByRole('button', { name: 'Back to notes' }).click()
  await expect(page.getByRole('dialog', { name: 'Notes' }).getByRole('button', { name: `Edit note: ${selected}` })).toBeVisible()
})

test('(T45) Removing a note requires confirmation and persists', { tag: '@desktop' }, async ({ page, ui }) => {
  await ui.open()
  await page.getByRole('banner').getByRole('button', { name: 'Notes' }).click()
  const notesDialog = page.getByRole('dialog', { name: 'Notes' })
  await notesDialog.getByRole('button', { name: 'Add note' }).click()
  await page.getByRole('textbox', { name: 'Note body' }).fill('confirmed removal')
  await page.getByRole('dialog', { name: 'Edit note' }).getByRole('button', { name: 'Back to notes' }).click()
  await notesDialog.getByRole('button', { name: 'Edit note: confirmed removal' }).click()
  await page.getByRole('button', { name: 'Remove note' }).click()
  const confirmation = page.getByRole('alertdialog')
  await expect(confirmation).toContainText('Remove this note?')
  await confirmation.getByRole('button', { name: 'Cancel' }).click()
  await expect(notesDialog.getByRole('button', { name: 'Edit note: confirmed removal' })).toBeVisible()

  await page.getByRole('button', { name: 'Remove note' }).click()
  const removalSaved = page.waitForResponse((response) => response.url().includes('/api/ui-state/notes') && response.request().method() === 'PUT')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove note' }).click()
  await removalSaved
  await expect(notesDialog).toContainText('No notes yet')
  await page.reload()
  await ui.open()
  await page.getByRole('banner').getByRole('button', { name: 'Notes' }).click()
  await expect(page.getByRole('dialog', { name: 'Notes' })).toContainText('No notes yet')
})
