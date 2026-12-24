import { expect, type Locator, type Page } from '@playwright/test'

// The app's e2e hooks (web/src/lib/e2eHooks.ts). Without `session`, the
// focused pane of the active tab answers.
declare global {
  interface Window {
    __hostbud?: {
      termText: (session?: string) => string
      termSize: (session?: string) => { cols: number; rows: number }
      termSelection: (session?: string) => string
      termViewport: (session?: string) => string
      termTextRect: (
        needle: string,
        session?: string,
      ) => { x: number; y: number; width: number; height: number } | null
      termTheme: (session?: string) => { background: string; foreground: string }
      panes: () => { session: string; active: boolean; focused: boolean }[]
    }
  }
}

// Page helpers. They drive the UI only through roles, labels and visible text.
export class UI {
  // UI-state saves (PUT /api/ui-state/<key>) seen since this helper was made.
  private saves = new Map<string, { pending: number; done: number; waited: number }>()

  constructor(readonly page: Page) {
    const track = (url: string, method: string) => {
      const key = method === 'PUT' ? /\/api\/ui-state\/([^/?]+)$/.exec(new URL(url).pathname)?.[1] : undefined
      if (!key) return undefined
      if (!this.saves.has(key)) this.saves.set(key, { pending: 0, done: 0, waited: 0 })
      return this.saves.get(key)!
    }
    page.on('request', (r) => {
      const s = track(r.url(), r.method())
      if (s) s.pending++
    })
    const settle = (r: import('@playwright/test').Request) => {
      const s = track(r.url(), r.method())
      if (s) { s.pending--; s.done++ }
    }
    page.on('requestfinished', settle)
    page.on('requestfailed', settle)
  }

  tree() {
    return this.page.getByRole('navigation', { name: 'Project and session tree' })
  }

  treeView() {
    return this.tree().getByRole('tree', { name: 'Projects and sessions' })
  }

  treeItem(name: string) {
    return this.treeView().getByRole('treeitem', { name, exact: true })
  }

  async toggle(name: string): Promise<void> {
    await this.showList()
    const item = this.treeItem(name)
    const expanded = await item.getAttribute('aria-expanded') === 'true'
    await item.getByRole('button', { name: (expanded ? 'Collapse ' : 'Expand ') + name }).click()
  }

  /**
   * Waits until a save of `key` finished since the last call and none is in
   * flight or still due (the app debounces saves by 500 ms). A save that already
   * went out before this call counts, so a slow preceding step can't make
   * this wait for a request that never comes.
   */
  async waitForSave(key: 'tree' | 'theme'): Promise<void> {
    const since = Date.now()
    await expect.poll(() => {
      const s = this.saves.get(key)
      // Past the debounce, a change made just before this call has gone out.
      return !!s && s.done > s.waited && s.pending === 0 && Date.now() - since > 600
    }, { message: `a saved ${key} state`, intervals: [100] }).toBe(true)
    const s = this.saves.get(key)!
    s.waited = s.done
  }

  async openAccountMenu(): Promise<void> {
    const account = this.page.locator('button[aria-label="Account"], summary[aria-label="Account"]')
    // Right after sign-in the header may still be rendering.
    await account.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => {})
    if (await account.isVisible()) {
      const isOpen = await account.evaluate((el) => el.parentElement instanceof HTMLDetailsElement && el.parentElement.open)
      if (!isOpen) await account.click()
    }
  }

  /** Shows the sign-in form by dropping this context's cookie. Unlike
   * signOut(), it leaves the shared saved session valid for later tests. */
  async dropSession(): Promise<void> {
    await this.page.context().clearCookies()
    await this.page.goto('/')
  }

  async signOut(): Promise<void> {
    await this.openAccountMenu()
    await this.page.getByRole('button', { name: 'Sign out' }).click()
  }

  async expectAccountEmail(email: string | RegExp): Promise<void> {
    await this.openAccountMenu()
    await expect(this.page.getByText(email, typeof email === 'string' ? { exact: true } : {})).toBeVisible()
  }

  /** Opens the app and waits for the signed-in shell. */
  async open(): Promise<void> {
    await this.page.goto('/')
    // A compact screen with a restored terminal shows it instead of the tree.
    await expect(this.tree().or(this.page.getByRole('region', { name: /^Terminal: / })).first()).toBeVisible()
  }

  /** The list item of a session in the tree (exact name). Call showList()
   * first if a terminal may be open on a compact screen. */
  session(name: string) {
    return this.treeItem(name)
  }

  /** Picks Rename or Kill… from a session row's ⋯ actions menu. */
  async sessionAction(name: string, action: 'Rename' | 'Kill…', tap = false): Promise<void> {
    const trigger = this.session(name).getByRole('button', { name: `More actions for ${name}` })
    await (tap ? trigger.tap() : trigger.click())
    const item = this.page.getByRole('menu').getByRole('menuitem', { name: action, exact: true })
    await (tap ? item.tap() : item.click())
  }

  /** Session names shown in the project tree. */
  async sessionNames(): Promise<string[]> {
    return this.treeView().locator('[role="treeitem"][data-tree-kind="session"]')
      .evaluateAll((items) => items.map((item) => item.getAttribute('aria-label') ?? ''))
  }

  /** The host problem banner (unreachable / tmux missing). */
  banner() {
    return this.page.getByRole('alert', { name: /Host unreachable|tmux not found on the host/ })
  }

  /** On compact screens, open the project-tree drawer over the terminal. */
  async showList(): Promise<void> {
    const trigger = this.page.locator('header button[aria-controls="sessions-sidebar"]')
    const terminal = this.page.getByRole('region', { name: /^Terminal: / }).first()
    const treeVisible = await this.tree().isVisible()
    if ((await terminal.isVisible() || !treeVisible) && (await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click()
    await expect(this.tree()).toBeVisible()
  }

  /** Closes the compact tree drawer if it is open: it is modal and hides the
   * app bar (no-op on desktop). */
  async closeList(): Promise<void> {
    const drawer = this.page.getByRole('dialog', { name: 'Project tree' })
    if (await drawer.isVisible()) {
      await this.page.keyboard.press('Escape')
      await expect(drawer).toBeHidden()
    }
  }

  /** Clicks an app-bar action (M8 T1), closing the compact tree drawer first. */
  async headerAction(name: 'New session' | 'Browse files'): Promise<void> {
    const drawer = this.page.getByRole('dialog', { name: 'Project tree' })
    if (await drawer.isVisible()) {
      await this.page.keyboard.press('Escape')
      await expect(drawer).toBeHidden()
    }
    await this.page.getByRole('banner').getByRole('button', { name, exact: true }).click()
  }

  /** Opens the shared file browser from the app bar. */
  async openFileBrowser() {
    await this.headerAction('Browse files')
    const dialog = this.page.getByRole('dialog', { name: 'Browse files' })
    await expect(dialog).toBeVisible()
    return dialog
  }

  /** Clicks a session and waits for its terminal (e2e build hook ready). */
  async openTerminal(name: string): Promise<void> {
    await this.showList()
    await this.treeItem(name).getByRole('button', { name, exact: true }).click()
    await this.waitForTerminal(name)
  }

  /** Picks an item from a terminal's consolidated three-dot menu. */
  async terminalAction(session: string, action: string, tap = false): Promise<void> {
    const trigger = this.pane(session).getByRole('button', { name: 'Terminal actions' })
    await (tap ? trigger.tap() : trigger.click())
    const item = this.page.getByRole('menu').getByRole('menuitem', { name: action, exact: true })
    await (tap ? item.tap() : item.click())
  }

  /** Waits until the session's terminal is shown and is the focused pane. */
  async waitForTerminal(name: string): Promise<void> {
    await expect(this.page.getByRole('region', { name: `Terminal: ${name}` })).toBeVisible()
    await this.page.waitForFunction(
      (n) => window.__hostbud?.panes().some((p) => p.session === n && p.focused) ?? false,
      name,
    )
  }

  /** What the browser terminal shows (xterm buffer, via the e2e hook): the
   * focused pane's, or the named session's. */
  termText(session?: string): Promise<string> {
    return this.page.evaluate((s) => window.__hostbud?.termText(s) ?? '', session)
  }

  /** The focused xterm shows `needle` at a real size, and WebGL canvases
   * have no CSS fill (that hid cells as a solid theme background). */
  async assertVisibleTerminal(name: string, needle: string | RegExp): Promise<void> {
    await this.waitForTerminal(name)
    await expect.poll(() => this.termText(name)).toMatch(needle)
    const size = await this.page.evaluate((n) => window.__hostbud?.termSize(n), name)
    expect(size?.rows ?? 0).toBeGreaterThanOrEqual(2)
    expect(size?.cols ?? 0).toBeGreaterThanOrEqual(2)
    const backgrounds = await this.page.locator('[data-focused="true"] .xterm-screen canvas').evaluateAll(
      (canvases) => canvases.map((canvas) => getComputedStyle(canvas).backgroundColor),
    )
    for (const background of backgrounds) {
      expect(
        background === 'transparent' || background === 'rgba(0, 0, 0, 0)',
        `xterm canvas CSS background ${background} hides cells`,
      ).toBe(true)
    }
  }

  /** The mounted terminals: session, in the active tab, focused. */
  panes(): Promise<{ session: string; active: boolean; focused: boolean }[]> {
    return this.page.evaluate(() => window.__hostbud?.panes() ?? [])
  }

  /** A terminal pane, by session. */
  pane(name: string) {
    return this.page.getByRole('region', { name: `Terminal: ${name}`, exact: true })
  }

  /** Splits a pane through its terminal action menu. */
  async split(from: string, dir: 'right' | 'down', to: string): Promise<void> {
    await this.pane(from).getByRole('button', { name: 'Terminal actions' }).click()
    await this.page.getByRole('menuitem', { name: 'Split pane…', exact: true }).click()
    await this.page.getByRole('menuitem', { name: `Split ${dir}`, exact: true }).click()
    await this.page.getByRole('menuitem', { name: to, exact: true }).click()
    await this.waitForTerminal(to)
  }

  /** The left-tree row for a session, used to activate its open view. */
  tab(name: string) {
    return this.treeItem(name)
  }

  /** Open terminal views in their saved layout order (test diagnostics). */
  async tabNames(): Promise<string[]> {
    const response = await this.page.request.get('/api/ui-state/layout')
    if (!response.ok()) return []
    const layout = await response.json() as { tabs: { root: unknown; focusedPane: string }[] }
    const session = (node: unknown, paneId?: string): string[] => {
      if (!node || typeof node !== 'object') return []
      const value = node as { type?: string; id?: string; session?: string; children?: unknown[] }
      if (value.type === 'pane') return value.id === paneId && value.session ? [value.session] : []
      return (value.children ?? []).flatMap((child) => session(child, paneId))
    }
    return layout.tabs.map((tab) => session(tab.root, tab.focusedPane)[0] ?? '')
  }

  /** The session in the active focused pane. */
  async activeTabName(): Promise<string> {
    return (await this.panes()).find((pane) => pane.active && pane.focused)?.session ?? ''
  }

  /** Focuses the focused pane's input, as a click on the terminal does.
   * Opening a terminal doesn't focus it (M8 T8). */
  async focusTerminal(): Promise<void> {
    await this.page.locator('section[data-focused="true"]').getByRole('textbox', { name: 'Terminal input' }).focus()
  }

  /** Types into the terminal (focusing its input, without clicking: a
   * click would reach mouse-aware programs like vim), then Enter if asked. */
  async type(text: string, enter = false): Promise<void> {
    // The focused pane's input (splits show several terminals at once).
    await this.focusTerminal()
    await this.page.keyboard.type(text)
    if (enter) await this.page.keyboard.press('Enter')
  }

  /** The terminal's exit/disconnect state. */
  termStatus() {
    return this.page.getByRole('region', { name: /^Terminal: / }).getByRole('status')
  }

  /** An error toast, by its title. */
  toast(title: string) {
    return this.page.getByRole('region', { name: 'Notifications' }).getByRole('alert', { name: title })
  }

  /** Opens the create dialog, fills the given fields and submits. */
  async createSession(fields: { directory?: string; name?: string; startCommand?: string }): Promise<void> {
    const p = this.page
    await this.headerAction('New session')
    const dialog = p.getByRole('dialog', { name: 'New session' })
    if (fields.directory !== undefined) await dialog.getByLabel('Directory').fill(fields.directory)
    if (fields.name !== undefined) await dialog.getByLabel('Name').fill(fields.name)
    if (fields.startCommand !== undefined) await dialog.getByLabel('Start command').fill(fields.startCommand)
    await dialog.getByRole('button', { name: 'Create' }).click()
  }

  /** The sign-in / registration screen. */
  authForm() {
    const p = this.page
    return {
      tab: (name: 'Sign in' | 'Create account') => p.getByRole('tab', { name }),
      email: p.getByLabel('Email'),
      password: p.getByLabel('Password'),
      submit: (name: 'Sign in' | 'Create account') => p.getByRole('button', { name, exact: true }),
      alert: p.getByRole('alert'),
    }
  }

  async signIn(email: string, password: string): Promise<void> {
    const f = this.authForm()
    await f.email.fill(email)
    await f.password.fill(password)
    await f.submit('Sign in').click()
  }

  async createAccount(account: { email: string; password: string }): Promise<void> {
    // Drops only this context's cookie: signing out would revoke the shared
    // session in .auth.json and sign out every later test. The UI form is
    // covered by auth.spec.ts.
    const origin = new URL((await this.page.request.get('/')).url()).origin
    await this.page.context().clearCookies()
    const headers = { Origin: origin }
    const reg = await this.page.request.post(origin + '/api/auth/register', { data: account, headers })
    expect(reg.status(), await reg.text()).toBe(201)
    const login = await this.page.request.post(origin + '/api/auth/login', { data: account, headers })
    expect(login.ok(), await login.text()).toBe(true)
    await this.open()
  }
}

/**
 * Drags a Sortable handle onto `position` inside `target`. The lists use
 * Sortable's fallback (pointer) dragging, which needs a series of moves:
 * Playwright's dragTo sends too few. Touch WebKit gets a touch hold past
 * the lists' 250 ms touch delay, then touch moves (Playwright's touchscreen
 * only taps).
 */
export async function dragSortable(handle: Locator, target: Locator, position = { x: 20, y: 1 }): Promise<void> {
  const page = handle.page()
  // Like dragTo: a press outside the viewport would land elsewhere (in a
  // dialog, on its overlay).
  await target.scrollIntoViewIfNeeded()
  await handle.scrollIntoViewIfNeeded()
  const start = await handle.boundingBox()
  const finish = await target.boundingBox()
  if (!start || !finish) throw new Error('drag handle or target is not visible')
  const from = { x: start.x + start.width / 2, y: start.y + start.height / 2 }
  const to = { x: finish.x + position.x, y: finish.y + position.y }
  const steps = 12
  // Sortable drags by pointer events except on Safari, where it listens to
  // touch events.
  const safariTouch = page.context().browser()?.browserType().name() === 'webkit' && await page.evaluate(() => navigator.maxTouchPoints > 0)
  if (!safariTouch) {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)
      await page.waitForTimeout(60) // Sortable samples the pointer every 50 ms
    }
    // Sortable ignores a target that is still animating a swap (150 ms):
    // hold still, then move again so a pending swap lands before the drop.
    await page.waitForTimeout(250)
    await page.mouse.move(to.x, to.y + 1)
    await page.waitForTimeout(100)
    await page.mouse.up()
    return
  }
  const points = (x: number, y: number) => [{ identifier: 1, clientX: x, clientY: y, pageX: x, pageY: y }]
  await handle.dispatchEvent('touchstart', { bubbles: true, cancelable: true, touches: points(from.x, from.y), targetTouches: points(from.x, from.y), changedTouches: points(from.x, from.y) })
  await page.waitForTimeout(400)
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps
    const y = from.y + ((to.y - from.y) * i) / steps
    await handle.dispatchEvent('touchmove', { bubbles: true, cancelable: true, touches: points(x, y), targetTouches: points(x, y), changedTouches: points(x, y) })
    await page.waitForTimeout(60)
  }
  await page.waitForTimeout(250) // past a swap animation, as above
  await handle.dispatchEvent('touchmove', { bubbles: true, cancelable: true, touches: points(to.x, to.y + 1), targetTouches: points(to.x, to.y + 1), changedTouches: points(to.x, to.y + 1) })
  await page.waitForTimeout(100)
  await handle.dispatchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: points(to.x, to.y) })
}

/**
 * A touch long press (the row menus open after 500 ms). It dispatches on an
 * element handle: the menu that opens is modal and hides the rest of the page
 * from role-based locators before pointerup.
 */
export async function longPress(target: Locator, point: { clientX: number; clientY: number; pointerId?: number }): Promise<void> {
  const element = await target.elementHandle()
  if (!element) throw new Error('long-press target not found')
  const init = { pointerType: 'touch', bubbles: true, ...point }
  await element.dispatchEvent('pointerdown', init)
  await target.page().waitForTimeout(550)
  await element.dispatchEvent('pointerup', init)
  await element.dispose()
}
