/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

(async () => {
  const base = process.env.BASE_URL || "http://localhost:3107";
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const errors = [];
  try {
    async function guest(raw) {
      const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/api/auth/get-session**", route => route.fulfill({ json: null }));
      await page.addInitScript(data => {
        localStorage.setItem("wordpad-files", data);
        localStorage.setItem("wordpad-active", "fixture");
      }, raw);
      await page.goto(base + "/pad");
      return page;
    }
    const valid = JSON.stringify([{ id: "fixture", name: "Fixture", html: "<p>First line</p><p>Second line</p>" }]);
    const page = await guest(valid);
    const editor = page.locator(".editor-shell .ProseMirror[contenteditable=true]");
    await editor.getByText("Second line").click();
    await page.keyboard.press("End");
    const png = Buffer.from(await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 100;
      canvas.height = 60;
      canvas.getContext("2d").fillRect(0, 0, 100, 60);
      return canvas.toDataURL().split(",")[1];
    }), "base64");
    await page.locator('input[type=file][accept="image/*"]').setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: png });
    const image = editor.getByAltText("sample.png");
    await image.waitFor();
    await page.keyboard.type("After file");
    assert.deepEqual(await editor.locator("p").allTextContents(), ["First line", "Second line", "After file"]);

    await image.click();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.type("Still ");
    assert.equal(await editor.locator("p").last().textContent(), "Still After file");
    assert.equal(await editor.locator("p").first().textContent(), "First line");

    // A clipboard image inserted into a line must leave the caret before its original suffix.
    await editor.getByText("First line", { exact: true }).click();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await editor.evaluate((element, payload) => {
      const files = new DataTransfer();
      files.items.add(new File([new Uint8Array(payload)], "pasted.png", { type: "image/png" }));
      element.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: files }));
    }, [...png]);
    await editor.getByAltText("pasted.png").waitFor();
    await page.keyboard.type("HERE");
    assert.equal(await editor.locator("p").first().textContent(), "FiHERErst line");

    const broken = JSON.stringify([null, { id: "fixture", name: "Keep me", html: "<p>Original local text</p>" }]);
    const corrupt = await guest(broken);
    await corrupt.locator("[data-editor-startup-issue]").waitFor();
    await corrupt.getByRole("button", { name: "Reload editor", exact: true }).waitFor();
    assert.equal(await corrupt.evaluate(() => localStorage.getItem("wordpad-files")), broken);
    assert.deepEqual(errors, []);
    console.log("PASS image insertion caret, selected image navigation, clipboard insertion and non-destructive startup failure.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
