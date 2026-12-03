import { expect, test } from '../helpers/fixtures.ts'
import { uniqueName } from '../helpers/target.ts'

type ScrollHookWindow = Window & { __hostbud?: { termScrollSensitivity: (session?: string) => number } }

test('(M8 T46) Touchpad scroll speed updates open terminals and persists', async ({ page, ui, target }) => {
  const name = uniqueName('scroll-speed')
  await target.tmux('new-session', '-d', '-s', name, '-c', '/home/dev')
  await ui.open()
  await ui.openTerminal(name)

  await expect(page.getByRole('region', { name: `Terminal: ${name}`, exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as ScrollHookWindow).__hostbud?.termScrollSensitivity())).toBe(1)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  const slider = settings.getByRole('slider', { name: 'Touchpad scroll speed' })
  await expect(settings.getByText('Touchpad scroll speed (1×)')).toBeVisible()
  await slider.evaluate((element) => {
    const input = element as HTMLInputElement
    input.value = '2.5'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect(settings.getByText('Touchpad scroll speed (2.5×)')).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as ScrollHookWindow).__hostbud?.termScrollSensitivity())).toBe(2.5)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('hostbud.terminalScrollSensitivity'))).toBe('2.5')

  await page.reload()
  await ui.openTerminal(name)
  await expect.poll(() => page.evaluate(() => (window as ScrollHookWindow).__hostbud?.termScrollSensitivity())).toBe(2.5)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Settings' }).getByText('Touchpad scroll speed (2.5×)')).toBeVisible()
})
