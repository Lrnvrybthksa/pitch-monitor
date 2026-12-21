/* Installable / offline app: the page offers a home-screen icon, keeps working with no internet after one visit,
   opens at once from its saved copy, and offers a refresh when a new version is out. Skipped without Playwright. */
const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const fs = require("fs");
const path = require("path");

let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed";
const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".png": "image/png", ".webmanifest": "application/manifest+json" };

/* like helpers/server, but it can be switched off (no internet) and can stamp the page (a new version) */
function server() {
  const st = { up: true, stamp: "v1" };
  const s = http.createServer(async (q, r) => {
    if (!st.up) { q.socket.destroy(); return; }
    if (st.slow) await new Promise((f) => setTimeout(f, st.slow));
    let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
    if (p.endsWith("index.html")) r.end(fs.readFileSync(f, "utf8").replace("</body>", `<i id="stamp" hidden>${st.stamp}</i></body>`));
    else fs.createReadStream(f).pipe(r);
  });
  return new Promise((res) => s.listen(0, "127.0.0.1", () => res(Object.assign(st, { url: "http://127.0.0.1:" + s.address().port + "/", close: () => s.close() }))));
}

test("installable and works offline", { skip }, async (t) => {
  const srv = await server();
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(srv.url);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });

    await t.test("has a home-screen icon and app info", async () => {
      const m = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
      assert.strictEqual(m.display, "standalone");
      assert.ok(m.icons.some((i) => i.sizes === "512x512") && m.icons.some((i) => i.sizes === "192x192"));
      for (const i of m.icons) assert.strictEqual((await page.request.get(srv.url + i.src)).status(), 200, i.src);
    });

    await t.test("opens with no internet", async () => {
      await page.evaluate(() => fetch("samples/piano.json").then((r) => r.json())); /* a sound used once is kept too */
      srv.up = false;
      await page.reload();
      assert.strictEqual(await page.$eval("#stamp", (e) => e.textContent), "v1");
      assert.ok(await page.$eval("#toggle", (e) => e.offsetWidth > 0), "the start button shows");
      const ok = await page.evaluate(async () => {
        const w = await fetch("lib/mp3.wasm"), p = await fetch("samples/piano.json");
        return w.ok && (await w.arrayBuffer()).byteLength > 1000 && p.ok;
      });
      assert.ok(ok, "MP3 encoder and the used sound load offline");
      await page.$eval('[data-mode="song"]', (e) => e.click());
      assert.ok(!(await page.$eval("#panel-song", (e) => e.hidden)), "screens still switch");
    });

    await t.test("back online with a new version: opens at once from the saved copy, then offers a refresh", async () => {
      srv.up = true; srv.stamp = "v2";
      await page.reload();
      assert.strictEqual(await page.$eval("#stamp", (e) => e.textContent), "v1");
      await page.waitForSelector("#pm-newver", { timeout: 10000 });
      await Promise.all([page.waitForNavigation(), page.click("#pm-newver button")]);
      assert.strictEqual(await page.$eval("#stamp", (e) => e.textContent), "v2");
      await page.waitForTimeout(800);
      assert.strictEqual(await page.$("#pm-newver"), null, "no notice when nothing is new");
    });

    await t.test("opens straight away when the internet is very slow", async () => {
      srv.slow = 5000; const t0 = Date.now();
      await page.reload({ waitUntil: "domcontentloaded" });
      const ms = Date.now() - t0; srv.slow = 0;
      assert.ok(ms < 3000, "took " + ms + " ms");
    });

    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
