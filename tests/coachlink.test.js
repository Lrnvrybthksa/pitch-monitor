/* Talk to my coach in Claude: the button copies the report and opens the saved link; only claude.ai links are accepted;
   the setup survives a reload; lyrics go along only when asked. Skipped without Playwright. */
const test = require("node:test");
const assert = require("node:assert");
const { serve } = require("./helpers/server");

let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) {}

test("coach link", { skip: chromium ? false : "Playwright not installed" }, async (t) => {
  const srv = await serve(), browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
  await ctx.route("https://claude.ai/**", (r) => r.fulfill({ contentType: "text/html", body: "coach" }));
  const page = await ctx.newPage(), errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const open = async () => { await page.goto(srv.url + "?test&nosw"); await page.waitForTimeout(500); await page.$eval('[data-mode="coach"]', (e) => e.click()); await page.click('[data-cot="chat"]'); };
  const clip = () => page.evaluate(() => navigator.clipboard.readText());
  const go = async () => { const [pop] = await Promise.all([ctx.waitForEvent("page"), page.click("#cl-go")]); await pop.waitForLoadState(); const u = pop.url(); await pop.close(); await page.bringToFront(); return u; };
  try {
    await page.goto(srv.url + "?test&nosw");
    await page.evaluate(() => { const d = new Date(), k = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); localStorage.setItem("pm.days", JSON.stringify({ [k]: { sing: 600000, good: 420000, ex: [] } })); });
    await open();

    await t.test("only claude.ai links are kept", async () => {
      for (const bad of ["http://claude.ai/project/1", "https://claude.ai.evil.com/x", "https://x@claude.ai/project/1", "javascript:alert(1)", "hello"]) {
        await page.fill("#cl-url", bad); assert.strictEqual(await page.getAttribute("#cl-go", "href"), "https://claude.ai/new", bad);
      }
      await page.fill("#cl-url", "https://claude.ai/project/abc-123");
      assert.strictEqual(await page.getAttribute("#cl-go", "href"), "https://claude.ai/project/abc-123");
    });

    await t.test("a setup link connects it in one tap; other sites are refused", async () => {
      const at = async (h) => { await page.goto("about:blank"); await page.goto(srv.url + "?test&nosw#coach=" + encodeURIComponent(h)); await page.waitForTimeout(900); return [await page.getAttribute("#cl-go", "href"), await page.evaluate(() => location.hash)]; };
      await page.fill("#cl-url", ""); assert.deepStrictEqual(await at("https://evil.com/x"), ["https://claude.ai/new", ""]);
      assert.deepStrictEqual(await at("https://claude.ai/code/project/chan_Test1"), ["https://claude.ai/code/project/chan_Test1", ""]); assert.ok(await page.isVisible("#cl-go"));
      await page.fill("#cl-url", "https://claude.ai/project/abc-123");
    });

    await t.test("the button copies the report and opens the link, also after a reload", async () => {
      await open();
      assert.strictEqual(await go(), "https://claude.ai/project/abc-123");
      const r = await clip();
      assert.match(r, /^Coach check-in from my singing app/); assert.match(r, /Today: 10 min singing, 70% on pitch/); assert.match(r, /My singing report/);
    });

    await t.test("no dead chat box on the website", async () => { assert.ok(!(await page.isVisible("#co-chat-in"))); });

    await t.test("lyrics only when ticked", async () => {
      await page.evaluate(() => { document.getElementById("ly-text").value = "la la test line"; });
      await go(); assert.doesNotMatch(await clip(), /la la test line/);
      await page.check("#cl-ly"); await go(); assert.match(await clip(), /la la test line/);
    });

    await t.test("instructions use the coach's name and real exercise names", async () => {
      await page.click("#cl-ins"); const r = await clip();
      assert.match(r, /You are Coach Nova, my singing coach/); assert.match(r, /Siren through the break/); assert.match(r, /Hiss timer/);
    });

    await t.test("if copying is blocked, the text is shown", async () => {
      await page.evaluate(() => { document.execCommand = () => false; navigator.clipboard.writeText = () => Promise.reject(new Error("no")); });
      await page.click("#cl-ins"); await page.waitForTimeout(100);
      assert.ok(await page.isVisible("#cl-man")); assert.match(await page.inputValue("#cl-man"), /Coach Nova/);
    });
    if (process.env.SHOT) { await open(); await page.$eval("#co-link", (e) => e.scrollIntoView({ block: "start" })); await page.screenshot({ path: process.env.SHOT }); await page.click("#cl-ins"); require("fs").writeFileSync(process.env.SHOT + ".txt", await clip()); }
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
