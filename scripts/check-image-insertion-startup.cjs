/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

(async () => {
  const base = process.env.BASE_URL || "http://localhost:3107";
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const errors = [];
  try {
    async function guest(raw, authReady = Promise.resolve()) {
      const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/api/auth/get-session**", async route => { await authReady; await route.fulfill({ json: null }); });
      await page.addInitScript(data => {
        localStorage.setItem("wordpad-files", data);
        localStorage.setItem("wordpad-active", "fixture");
      }, raw);
      await page.goto(base + "/pad", { waitUntil: "domcontentloaded" });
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

    const unusable = { id: "legacy", html: { raw: "preserve this record" } };
    const mixed = JSON.stringify([unusable, { id: "fixture", name: "Keep me", html: "<p>Original local text</p>" }]);
    const recovered = await guest(mixed);
    const original = recovered.locator(".ProseMirror").getByText("Original local text", { exact: true });
    await original.click();
    await recovered.keyboard.press("End");
    await recovered.keyboard.type(" retained");
    await recovered.waitForFunction(() => localStorage.getItem("wordpad-files")?.includes("Original local text retained"));
    assert.ok((await recovered.evaluate(() => JSON.parse(localStorage.getItem("wordpad-files"))))
      .some(doc => JSON.stringify(doc) === JSON.stringify(unusable)));

    const broken = '[{"id":"fixture"';
    const corrupt = await guest(broken);
    await corrupt.locator("[data-editor-startup-issue]").waitFor();
    await corrupt.getByRole("button", { name: "Reload editor", exact: true }).waitFor();
    assert.equal(await corrupt.evaluate(() => localStorage.getItem("wordpad-files")), broken);

    let finishAuth;
    const pending = await guest(valid, new Promise(resolve => { finishAuth = resolve; }));
    const skeleton = pending.locator(".edtr-editor-loading");
    try {
      await skeleton.waitFor();
      await pending.locator(".pm-page").waitFor();
      for (const dark of [false, true]) {
        const colors = await pending.evaluate(dark => {
          document.documentElement.classList.toggle("dark", dark);
          return Object.fromEntries([".editor-shell", ".edtr-editor-loading", ".edtr-editor-loading-paper", ".pm-page"].map(selector => {
            const el = document.querySelector(selector), style = getComputedStyle(el), rect = el.getBoundingClientRect();
            return [selector, { fill: style.backgroundColor, left: rect.left, top: rect.top, width: rect.width }];
          }));
        }, dark);
        assert.equal(colors[".edtr-editor-loading"].fill, colors[".editor-shell"].fill, "loading canvas matches the current theme");
        assert.deepEqual(colors[".edtr-editor-loading-paper"], colors[".pm-page"], "loading and editor sheets align exactly");
      }
      assert.equal(await pending.locator("[data-tab-ruler-track]").count(), 0, "no placeholder ruler numbers");
    } finally { finishAuth(); }
    await skeleton.waitFor({ state: "detached" });
    await pending.locator("[data-tab-ruler-track]").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS image insertion caret, startup recovery, loading theme and page/ruler alignment.");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
