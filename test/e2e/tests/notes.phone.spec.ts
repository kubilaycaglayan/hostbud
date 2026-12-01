import { expect, test } from '../helpers/fixtures.ts'

test('(T45) Notes are usable from the phone header and persist edits', { tag: '@phone' }, async ({ page, ui }) => {
  await ui.open()
  await page.getByRole('banner').getByRole('button', { name: 'Notes' }).tap()
  const dialog = page.getByRole('dialog', { name: 'Notes' })
  await dialog.getByRole('button', { name: 'Add note' }).tap()
  const editor = page.getByRole('dialog', { name: 'Edit note' })
  const body = 'phone note body'
  await editor.getByRole('textbox', { name: 'Note body' }).fill(body)
  await editor.getByRole('button', { name: 'Back to notes' }).tap()
  await expect(dialog.getByRole('button', { name: `Edit note: ${body}` })).toBeVisible()
  await dialog.getByRole('button', { name: `Edit note: ${body}` }).tap()
  await expect(editor.getByRole('textbox', { name: 'Note body' })).toHaveValue(body)
})
