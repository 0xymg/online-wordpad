/* eslint-disable @typescript-eslint/no-require-imports */
/** Real-pointer smoke test for the page rulers and image center indicators. */
const assert = require("node:assert/strict");
const { mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const {edtrMenu}=require('./lib/edtr-menu.cjs');

(async () => {
  const dir = await mkdtemp(join(tmpdir(), "edtr-ruler-guides-"));
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1250 } });
    page.setDefaultTimeout(15000);
    page.on("pageerror", error => errors.push(error.message));
    await page.goto((process.env.BASE_URL || "http://localhost:3107") + "/pad");
    const editor = page.locator(".ProseMirror[contenteditable=true]");
    await editor.waitFor();
    await page.locator('.editor-shell > div[aria-hidden="true"]').waitFor({ state: "hidden" });
    await editor.fill("Import pending");
    const src = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 120;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#bf6c46";
      ctx.fillRect(0, 0, 160, 120);
      return canvas.toDataURL();
    });
    const file = join(dir, "fixture.html");
    await writeFile(file, `<p>First line with a ruler.</p><p><img src="${src}" alt="Guide test" data-position="page" data-x="140" data-y="220" data-width="160px" data-aspect-ratio="1.3333333333">Image anchor</p><hr data-page-break="true"><p>Second page</p>`);
    await page.locator('input[type=file][accept*=".docx"]').setInputFiles(file);
    await page.getByRole("button", { name: "Replace document", exact: true }).click();
    const paragraph = editor.getByText("First line with a ruler.");
    await paragraph.click();
    const track = page.locator("[data-tab-ruler-track]");
    const workspace = page.locator(".edtr-editor-workspace");
    const verticalRail = page.locator(".edtr-vertical-rulers");
    const hideRuler = page.getByRole("button", { name: "Hide ruler", exact: true });
    const firstIndent = track.locator('[data-ruler-indent="firstLine"]');
    await firstIndent.waitFor();
    await page.locator('[data-vertical-ruler="0"]').waitFor();
    const originalIndent = await firstIndent.boundingBox();
    await page.mouse.move(originalIndent.x + originalIndent.width / 2, originalIndent.y + originalIndent.height / 2);
    await page.mouse.down();
    await page.mouse.move(originalIndent.x + originalIndent.width / 2 + 38, originalIndent.y + originalIndent.height / 2);
    await page.mouse.up();
    await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector(".ProseMirror p")).textIndent) > 30);

    const image = editor.getByAltText("Guide test");
    const xLine = page.locator('[data-image-center-guide="x"]');
    const yLine = page.locator('[data-image-center-guide="y"]');
    const guides = page.locator(".pm-image-alignment-guides");
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1.5, `${a} does not match ${b}`);
    const undo = process.platform === "darwin" ? "Meta+z" : "Control+z";
    for (const zoom of [100, 50]) {
      await page.getByRole("combobox", { name: "Zoom", exact: true }).click();
      await page.getByRole("option", { name: zoom + "%", exact: true }).click();
      // Word's zoom keeps the middle of the view, and the scroll settles again once the pages
      // have their new size: measure after both
      await page.evaluate(async () => {
        const shell = document.querySelector(".editor-shell"), sheet = document.querySelector(".pm-page");
        let last = "";
        for (let i = 0; i < 40; i++) {
          await new Promise(resolve => setTimeout(resolve, 100));
          const now = `${shell.scrollTop}:${shell.scrollHeight}:${sheet.getBoundingClientRect().top}`;
          if (now === last) return;
          last = now;
        }
      });
      const rail = await verticalRail.boundingBox();
      near(rail.x, (await workspace.boundingBox()).x);
      near(rail.x + rail.width, (await page.locator(".editor-shell").boundingBox()).x);
      const corner = await hideRuler.boundingBox(), horizontal = await track.boundingBox();
      near(corner.x, rail.x);
      near(corner.x + corner.width, horizontal.x);
      near(corner.y + corner.height, rail.y);
      near(horizontal.y + horizontal.height, rail.y);
      assert.deepEqual(await page.locator(".editor-shell").evaluate(el => {
        const style = getComputedStyle(el);
        return [style.paddingTop, style.paddingBottom];
      }), ["12px", "0px"]);
      const bounds = await image.evaluate(img => {
        const host = img.closest(".pm-page");
        const sheet = host.getBoundingClientRect();
        const scale = sheet.width / host.offsetWidth;
        const height = parseFloat(getComputedStyle(host).getPropertyValue("--page-h")) * scale;
        return { centerX: sheet.left + sheet.width / 2, centerY: sheet.top + height / 2 };
      });
      const photo = await image.boundingBox();
      const x = photo.x + photo.width / 2, y = photo.y + photo.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(bounds.centerX + 4, bounds.centerY - 30, { steps: 6 });
      await xLine.waitFor({ state: "visible" });
      assert.equal(await yLine.isVisible(), false);
      near((await xLine.boundingBox()).x, bounds.centerX);
      await page.mouse.move(bounds.centerX + 30, bounds.centerY + 4, { steps: 4 });
      await yLine.waitFor({ state: "visible" });
      assert.equal(await xLine.isVisible(), false);
      near((await yLine.boundingBox()).y, bounds.centerY);
      await page.mouse.move(bounds.centerX + 4, bounds.centerY - 4, { steps: 4 });
      await xLine.waitFor({ state: "visible" });
      await yLine.waitFor({ state: "visible" });
      if (zoom === 50) await page.keyboard.press("Escape");
      await page.mouse.up();
      await guides.waitFor({ state: "detached" });
      const result = await image.boundingBox();
      if (zoom === 100) {
        near(result.x + result.width / 2, bounds.centerX);
        near(result.y + result.height / 2, bounds.centerY);
        await page.keyboard.press(undo);
        await page.waitForFunction(() => document.querySelector('.ProseMirror img[alt="Guide test"]')?.getAttribute("data-x") === "140");
      } else {
        near(result.x, photo.x);
        near(result.y, photo.y);
      }
    }

    await editor.getByText("Second page", { exact: true }).scrollIntoViewIfNeeded();
    await page.locator('[data-vertical-ruler="1"]').waitFor();
    await hideRuler.click();
    await track.waitFor({ state: "detached" });
    await verticalRail.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => localStorage.getItem("wordpad-ruler")), "false");
    await (await edtrMenu(page,'View')).click();
    await page.getByRole("menuitemcheckbox", { name: "Ruler", exact: true }).click();
    await track.waitFor();
    await (await edtrMenu(page,'View')).click();
    await page.getByRole("menuitemcheckbox", { name: "Ruler", exact: true }).click();
    await track.waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    console.log("PASS page rulers, first-line indent, independent center guides, snap, Escape, undo and 50% zoom.");
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
