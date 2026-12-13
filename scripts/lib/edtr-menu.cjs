// wordpad.info's menus (File, Edit, View, Insert, Format, Table, Help): a menu row over the
// toolbar, or on a phone one menu button holding them. edtrMenu(page, name) is the menu `name` as
// a locator to click: the row's own entry when the row shows; otherwise it opens the menu button
// first when that entry is not showing (an entry of an open menu with the same name is taken as
// it is).
async function edtrMenu(page, name) {
  // a viewport just changed (a check going to phone width) folds the row under the ☰ on the next
  // render: let it land before choosing between the row and the ☰
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  const item = page.getByRole('menuitem', { name, exact: true })
  // the menu row: its triggers are menu items of the menu bar itself
  const top = page.locator('[data-edtr-menu-row] [role=menubar] > [role=menuitem]').filter({ hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })
  if (await top.evaluateAll((els) => els.some((el) => el.getClientRects().length > 0))) {
    // an entry of an open menu with this name (a submenu) wins over the row's trigger
    const open = await item.evaluateAll((els) => els.some((el) => el.getClientRects().length > 0 && el.closest('[role=menu]')?.getAttribute('data-state') === 'open'))
    if (!open) {
      // another menu (a context menu, one closing) gone first, or its dismissal takes this click
      await page.waitForFunction(() => !document.querySelector('[role=menu]'), null, { timeout: 5000 }).catch(() => {})
      return top.filter({ visible: true })
    }
  }
  // A menu that is closing still shows its entries for its exit animation: only an open one counts
  const open = (els) => els.some((el) => el.getClientRects().length > 0 && el.closest('[role=menu]')?.getAttribute('data-state') === 'open')
  if (!(await item.evaluateAll(open))) {
    // another menu (a context menu, one closing) gone first, or its dismissal takes this click
    await page.waitForFunction(() => !document.querySelector('[role=menu]'), null, { timeout: 5000 }).catch(() => {})
    await page.locator('[data-edtr-menu][data-state=closed]').waitFor()
    await page.locator('[data-edtr-menu]').click()
    for (const deadline = Date.now() + 10000; !(await item.evaluateAll(open));) {
      if (Date.now() > deadline) throw new Error(`menu entry ${name} did not show under the menu button`)
      await page.waitForTimeout(50)
    }
  }
  return item.filter({ visible: true })
}

module.exports = { edtrMenu }
