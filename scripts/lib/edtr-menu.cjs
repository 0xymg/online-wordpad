// wordpad.info's menus (File, Edit, View, Insert, Format, Table, Help) sit under one menu button
// at the start of the ribbon's tab row, as in Mornin Docs. edtrMenu(page, name) is the menu `name`
// as a locator to click: it opens the menu button first when that entry is not showing (an entry
// of an open menu with the same name is taken as it is).
async function edtrMenu(page, name) {
  const item = page.getByRole('menuitem', { name, exact: true })
  const showing = await item.evaluateAll((els) => els.some((el) => el.getClientRects().length > 0))
  if (!showing) {
    await page.locator('[data-edtr-menu]').click()
    await item.first().waitFor()
  }
  return item
}

module.exports = { edtrMenu }
