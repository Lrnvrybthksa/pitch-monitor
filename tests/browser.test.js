/* The real app in a real browser (Chromium via Playwright): it loads without errors, hears a sung 220 Hz tone as A3,
   the screens switch, and an uploaded song is charted. Skipped if Playwright isn't installed
   (npm install, then npx playwright install chromium). */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { serve } = require("./helpers/server");
const { makeSong, wav } = require("./helpers/synth");

let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-test-"));
const toneWav = path.join(tmp, "a3.wav"), songWav = path.join(tmp, "song.wav"), coverWav = path.join(tmp, "cover.wav");
{
  const sr = 48000, n = sr * 10, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = 0.6 * (Math.sin(2 * Math.PI * 220 * i / sr) + 0.4 * Math.sin(2 * Math.PI * 440 * i / sr));
  fs.writeFileSync(toneWav, wav([x], sr));
  const s = makeSong(14, { band: 1.1 }).buf;
  fs.writeFileSync(songWav, wav([s.getChannelData(0), s.getChannelData(1)], 44100));
  fs.writeFileSync(coverWav, wav([makeSong(14, { mono: true }).buf.getChannelData(0)], 44100)); /* the same melody, voice only */
}

test("app in the browser", { skip }, async (t) => {
  const srv = await serve();
  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + toneWav, "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await browser.newContext({ permissions: ["microphone"] });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  try {
    await page.goto(srv.url); await page.waitForTimeout(800);

    await t.test("hears a sung A3 (220 Hz)", async () => {
      await page.click("#toggle"); await page.waitForTimeout(2500);
      const note = (await page.$eval("#note-name", (e) => e.textContent)).trim(), hz = parseFloat(await page.$eval("#readout", (e) => e.textContent));
      assert.strictEqual(note, "A3"); assert.ok(Math.abs(hz - 220) < 1, "readout " + hz);
      await page.click("#toggle");
    });

    await t.test("guitar, song writer and studio screens animate only while open", async () => {
      await page.evaluate(() => { window.__raf = 0; const r = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => { window.__raf++; return r(f); }; });
      const rate = async () => { const a = await page.evaluate(() => window.__raf); await page.waitForTimeout(600); return (await page.evaluate(() => window.__raf)) - a; };
      await page.$eval('[data-mode="free"]', (e) => e.click()); const base = await rate();
      for (const m of ["guitar", "songw", "studio"]) {
        await page.$eval(`[data-mode="${m}"]`, (e) => e.click()); await page.waitForTimeout(200);
        assert.ok(!(await page.$eval("#panel-" + m, (e) => e.hidden)), m + " panel should show");
        assert.ok((await rate()) > base * 1.5, m + " should draw while open");
      }
      await page.$eval('[data-mode="free"]', (e) => e.click()); await page.waitForTimeout(200);
      assert.ok((await rate()) < base * 1.5, "hidden screens should stop drawing");
    });

    await t.test("charts an uploaded song with the vocal focus setting", async () => {
      await page.$eval('[data-mode="song"]', (e) => e.click());
      assert.strictEqual(await page.$eval("#an-vox", (e) => e.value), "quick");
      /* while it works, a progress bar fills up (watch its fill amounts) */
      await page.evaluate(() => { window.__pg = []; new MutationObserver(() => { const b = document.querySelector("#song-status .pgb"); if (b) window.__pg.push(+b.getAttribute("aria-valuenow")); }).observe(document.getElementById("song-status"), { subtree: true, childList: true, attributes: true }); });
      await page.setInputFiles("#song-file", songWav);
      await page.waitForFunction(() => !document.getElementById("song-player").hidden, null, { timeout: 60000 });
      assert.match(await page.$eval("#song-status", (e) => e.textContent), /^Charted song\.wav/);
      const pg = await page.evaluate(() => window.__pg);
      assert.ok(pg.length >= 2 && Math.max(...pg) > Math.min(...pg), "a progress bar should show and fill: " + pg.join(","));
    });

    await t.test("compare: lines up a cover with the original, plays smoothly in every view", async () => {
      await page.$eval('[data-mode="compare"]', (e) => e.click());
      await page.setInputFiles("#cp-f1", songWav);
      await page.waitForFunction(() => /Now load/i.test(document.getElementById("cp-msg").textContent), null, { timeout: 60000 });
      await page.setInputFiles("#cp-f2", coverWav);
      await page.waitForFunction(() => !document.getElementById("cp-main").hidden, null, { timeout: 60000 });
      const match = parseInt((await page.$eval("#cp-stats", (e) => e.innerText)).match(/Match \(±\d+¢\)\s*(\d+)%/)[1], 10);
      assert.ok(match >= 70, "same melody should mostly match, got " + match + "%");
      await page.click("#cp-f-view > summary");
      for (const z of ["15", "0"]) {
        await page.selectOption("#cp-zoom", z); await page.click("#cp-play"); await page.waitForTimeout(300);
        const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else res(n); })(); }));
        await page.click("#cp-play");
        assert.ok(fps >= 30, `view ${z}: only ${fps} frames per second while playing`);
      }
    });

    assert.deepStrictEqual(errors, [], "page errors: " + errors.join(" | "));
  } finally { await browser.close(); srv.close(); }
});
