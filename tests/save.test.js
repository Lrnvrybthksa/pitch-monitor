/* Saving files on a phone: an MP3 goes straight to Downloads (with an extra Share link), a picture opens the share sheet.
   Runs as an Android phone with the share sheet faked. Skipped without Playwright. */
const test = require("node:test");
const assert = require("node:assert");
const { serve } = require("./helpers/server");

let chromium = null, devices = null;
try { ({ chromium, devices } = require("playwright")); } catch (e) {}

test("saving on a phone", { skip: chromium ? false : "Playwright not installed" }, async (t) => {
  const srv = await serve(), browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices["Pixel 7"], acceptDownloads: true });
  await ctx.addInitScript(() => {
    window.__shared = [];
    navigator.canShare = () => true;
    navigator.share = (d) => { window.__shared.push(d.files[0].name); return Promise.resolve(); };
  });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(srv.url + "?test&nosw"); await page.waitForTimeout(500);

    await t.test("an MP3 saves straight to Downloads", async () => {
      const [dl] = await Promise.all([
        page.waitForEvent("download", { timeout: 5000 }),
        page.evaluate(() => { const m = document.createElement("p"); m.id = "t-msg"; document.body.appendChild(m);
          PMTEST.fileOut(new Blob([new Uint8Array(4000)], { type: "audio/mpeg" }), "take.mp3", "t-msg", "audio"); })
      ]);
      assert.match(dl.suggestedFilename(), /take.*\.mp3$/);
      assert.deepStrictEqual(await page.evaluate(() => window.__shared), [], "no share sheet popping up");
      const msg = await page.$eval("#t-msg", (e) => e.textContent);
      assert.match(msg, /Saved .*Downloads/);
      await page.click("#t-msg >> text=/^Share /");
      assert.strictEqual((await page.evaluate(() => window.__shared)).length, 1, "the Share link still opens the share sheet");
    });

    await t.test("a picture still opens the share sheet", async () => {
      await page.evaluate(() => { window.__shared = []; return PMTEST.fileOut(new Blob([new Uint8Array(100)], { type: "image/png" }), "map.png", "t-msg", ""); });
      await page.waitForTimeout(200);
      assert.strictEqual((await page.evaluate(() => window.__shared)).length, 1);
    });
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
