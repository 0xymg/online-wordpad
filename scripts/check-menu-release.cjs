/** Menus pick by a click, never by the release of the button that opened them. Radix's menu items take a
 * pointerup they never saw pressed as a pick (a dropdown's press on its trigger, dragged to an item and let
 * go). The table's context menu opens on the right press (or a Control-click) and, near the window's
 * bottom, is placed over the pointer, so the release picked the item under it. In Chromium and WebKit, with
 * real mouse events on a table cell near the bottom: the release picks nothing and the menu stays open; a
 * click on an item still picks. The menu bar's and the toolbar's dropdown items: another button's release
 * (or a Control-click's) picks nothing; the main button's press-drag-release still picks. */
const assert = require('node:assert/strict'), fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { edtrMenu } = require('./lib/edtr-menu.cjs');
const BASE = process.env.BASE_URL || 'http://localhost:3107';
const W = 1280, H = 720;

const engines = [
  ['chromium', () => pw.chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) })],
  ['webkit', () => pw.webkit.launch({ headless: true })],
];

async function run(name, launch, dir) {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } }), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + '/pad');
    await page.locator('.ProseMirror').waitFor();
    await page.waitForTimeout(1100);
    const rows = Array.from({ length: 8 }, (_, i) => `<tr><td><p>A${i}</p></td><td><p>B${i}</p></td></tr>`).join('');
    const source = path.join(dir, 'table.html');
    await fs.writeFile(source, `<p>OUTSIDE TABLE</p><table><tbody>${rows}</tbody></table><p>TAIL</p>`);
    await page.locator('.ProseMirror').fill('Import pending');
    await page.locator('input[type=file][accept*=".docx"]').setInputFiles(source);
    await page.getByRole('button', { name: 'Replace document', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.ProseMirror')?.textContent.includes('B7'));
    await page.waitForTimeout(300);

    // What the release lands on, and what the document looks like: a pick changes one or the other
    await page.evaluate(() => {
      window.__released = [];
      addEventListener('pointerup', (e) => {
        const item = e.target instanceof Element ? e.target.closest('[role^=menuitem]') : null;
        window.__released.push(item ? item.textContent.trim() : null);
      }, true);
    });
    const state = () => page.evaluate(() => ({
      doc: document.querySelector('.ProseMirror').innerHTML.replace(/\s(class|style)="[^"]*"/g, ''),
      dialog: document.querySelectorAll('[role=dialog],[role=alertdialog]').length,
      menu: document.querySelectorAll('[role=menu][data-state=open]').length,
    }));
    const closeMenus = async () => {
      for (let i = 0; i < 3 && (await page.locator('[role=menu]').count()); i++) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
    };

    // A cell of the last row, at the window's bottom: the menu cannot open downwards, so it covers the pointer
    const cell = page.locator('.ProseMirror td').filter({ hasText: 'B7' });
    const target = async () => {
      await cell.evaluate((td) => td.scrollIntoView({ block: 'end' }));
      await page.waitForTimeout(200);
      const box = await cell.boundingBox();
      assert.ok(box.y + box.height > H - 120, `cell not near the bottom: ${JSON.stringify(box)}`);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    const results = [];
    async function gesture(label, press) {
      await closeMenus();
      const at = await target();
      const before = await state();
      await page.evaluate(() => { window.__released = []; });
      await page.mouse.move(at.x, at.y);
      await press();
      await page.waitForTimeout(400);
      const after = await state();
      const released = await page.evaluate(() => window.__released);
      const opened = after.menu > 0 || before.doc !== after.doc || after.dialog > before.dialog;
      const picked = before.doc !== after.doc || after.dialog > before.dialog || (released.some(Boolean) && after.menu === 0);
      results.push({ engine: name, gesture: label, at, opened, releasedOver: released.find(Boolean) || null, picked, menuOpen: after.menu > 0, docChanged: before.doc !== after.doc, dialog: after.dialog > before.dialog });
      await page.screenshot({ path: path.join(dir, `${name}-${label}.png`) });
      if (after.dialog > before.dialog) await page.keyboard.press('Escape');
      if (before.doc !== after.doc) { await closeMenus(); await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z'); }
    }
    // The right button's quick press and release, and a Control-click's (macOS: the main button): the menu,
    // still sliding in, is under the pointer. A release held until the menu settles lands beside the items
    // here, so it passes either way; it is kept for the menu staying open.
    await gesture('right-quick', async () => { await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' }); });
    await gesture('right-held', async () => { await page.mouse.down({ button: 'right' }); await page.waitForTimeout(300); await page.mouse.up({ button: 'right' }); });
    await gesture('control-click', async () => {
      await page.keyboard.down('Control');
      await page.mouse.down({ button: 'left' }); await page.mouse.up({ button: 'left' });
      await page.keyboard.up('Control');
    });

    // The same releases on an open item, whatever the menu's timing and place: the right button's, a
    // Control-click's, and the main button's own (a release the item never saw pressed)
    const top = page.locator('.ProseMirror td').filter({ hasText: 'A0' });
    for (const [label, init] of [['release-right', { button: 2 }], ['release-control', { button: 0, ctrlKey: true }], ['release-main', { button: 0 }]]) {
      await closeMenus();
      await top.evaluate((td) => td.scrollIntoView({ block: 'center' }));
      await top.click({ button: 'right' });
      const item = page.getByRole('menuitem', { name: 'Toggle header column', exact: true });
      await item.waitFor();
      await page.waitForTimeout(250);
      const before = await state();
      await item.evaluate((el, init) => el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, composed: true, pointerType: 'mouse', pointerId: 1, buttons: 0, ...init })), init);
      await page.waitForTimeout(400);
      const after = await state();
      const picked = before.doc !== after.doc || after.menu === 0;
      results.push({ engine: name, gesture: label, opened: true, releasedOver: 'Toggle header column', picked, menuOpen: after.menu > 0, docChanged: before.doc !== after.doc });
      if (before.doc !== after.doc) { await closeMenus(); await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z'); }
    }
    for (const r of results.filter((r) => r.engine === name)) console.log(JSON.stringify(r));

    // A click on an item still picks it (the menu opened away from the bottom, so the release is not on it)
    await closeMenus();
    await top.evaluate((td) => td.scrollIntoView({ block: 'center' }));
    await top.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Table properties', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Table properties', exact: true });
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });

    // The menu bar (under ☰ or in the row): another button's release or a Control-click's picks nothing
    await closeMenus();
    // View → Toolbar: a pick toggles the toolbar and closes the menu
    const toolbarShown = () => page.evaluate(() => !!document.querySelector('button[aria-label="Symbol"]')?.getClientRects().length);
    async function barRelease(init) {
      await closeMenus();
      const shown = await toolbarShown();
      await (await edtrMenu(page, 'View')).click();
      const item = page.getByRole('menuitemcheckbox', { name: 'Toolbar', exact: true });
      await item.waitFor();
      await page.waitForTimeout(250);
      await item.evaluate((el, init) => el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, composed: true, pointerType: 'mouse', pointerId: 1, ...init })), init);
      await page.waitForTimeout(400);
      const picked = (await page.locator('[role=menu][data-state=open]').count()) === 0 || (await toolbarShown()) !== shown;
      if ((await toolbarShown()) !== shown) {
        await closeMenus();
        await (await edtrMenu(page, 'View')).click();
        await page.getByRole('menuitemcheckbox', { name: 'Toolbar', exact: true }).click();
      }
      await closeMenus();
      return picked;
    }
    const menuBar = {
      engine: name,
      rightReleasePicks: await barRelease({ button: 2, buttons: 0 }),
      controlReleasePicks: await barRelease({ button: 0, buttons: 0, ctrlKey: true }),
      // the main button's release over it (Radix's press-drag-release) does pick
      mainReleasePicks: await barRelease({ button: 0, buttons: 0 }),
    };
    console.log(JSON.stringify({ menuBar }));

    // The toolbar's Symbol dropdown: the same for its items (a pick inserts the symbol at the caret)
    await page.locator('.ProseMirror p').filter({ hasText: 'TAIL' }).click();
    const text = () => page.evaluate(() => document.querySelector('.ProseMirror').textContent);
    const symbolButton = page.getByRole('button', { name: 'Symbol', exact: true });
    const symbolItem = page.locator('[data-slot=dropdown-menu-item]').first();
    async function symbolRelease(init) {
      await closeMenus();
      const before = await text();
      await symbolButton.click();
      await symbolItem.waitFor();
      await page.waitForTimeout(250);
      await symbolItem.evaluate((el, init) => el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, composed: true, pointerType: 'mouse', pointerId: 1, ...init })), init);
      await page.waitForTimeout(400);
      const picked = (await text()) !== before || (await page.locator('[role=menu][data-state=open]').count()) === 0;
      if ((await text()) !== before) { await closeMenus(); await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z'); }
      await closeMenus();
      return picked;
    }
    const dropdown = {
      engine: name,
      rightReleasePicks: await symbolRelease({ button: 2, buttons: 0 }),
      controlReleasePicks: await symbolRelease({ button: 0, buttons: 0, ctrlKey: true }),
    };
    // a real press on the trigger, dragged to an item and let go, picks it
    await closeMenus();
    await page.locator('.ProseMirror p').filter({ hasText: 'TAIL' }).click();
    const before = await text();
    const trigger = await symbolButton.boundingBox();
    await page.mouse.move(trigger.x + trigger.width / 2, trigger.y + trigger.height / 2);
    await page.mouse.down();
    await symbolItem.waitFor();
    await page.waitForTimeout(250);
    const item = await symbolItem.boundingBox();
    const symbol = (await symbolItem.textContent()).trim();
    await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    dropdown.dragReleasePicks = (await text()) === before.replace('TAIL', 'TAIL' + symbol) || ((await text()).length === before.length + symbol.length && (await text()).includes(symbol));
    console.log(JSON.stringify({ dropdown }));

    assert.deepEqual(errors, []);
    return { results: results.filter((r) => r.engine === name), menuBar, dropdown };
  } finally {
    await browser.close();
  }
}

(async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'edtr-menu-release-'));
  const failures = [];
  for (const [name, launch] of engines) {
    const { results, menuBar, dropdown } = await run(name, launch, dir);
    for (const r of results) {
      if (r.picked) failures.push(`${name}: ${r.gesture} picked "${r.releasedOver}"`);
      else if (r.opened && !r.menuOpen) failures.push(`${name}: ${r.gesture} closed the menu`);
    }
    if (!results.find((r) => r.gesture === 'right-quick').opened) failures.push(`${name}: the right press opened no menu`);
    if (menuBar.rightReleasePicks) failures.push(`${name}: menu bar picked on the right button's release`);
    if (menuBar.controlReleasePicks) failures.push(`${name}: menu bar picked on a Control-click's release`);
    if (dropdown.rightReleasePicks) failures.push(`${name}: Symbol dropdown picked on the right button's release`);
    if (dropdown.controlReleasePicks) failures.push(`${name}: Symbol dropdown picked on a Control-click's release`);
    if (!dropdown.dragReleasePicks) failures.push(`${name}: Symbol dropdown's press-drag-release no longer picks`);
    if (!menuBar.mainReleasePicks) failures.push(`${name}: menu bar's main-button release no longer picks`);
  }
  if (failures.length) throw new Error('FAIL\n' + failures.join('\n') + '\nArtifacts: ' + dir);
  console.log('PASS right press/release, held right release and Control-click on a table cell at the bottom, and a right, Control or main-button release on an open item, pick nothing (Chromium, WebKit); a click picks; the menu bar and the Symbol dropdown ignore another button\'s release and keep the main button\'s press-drag-release. Artifacts: ' + dir);
})().catch((e) => { console.error(e); process.exitCode = 1; });
