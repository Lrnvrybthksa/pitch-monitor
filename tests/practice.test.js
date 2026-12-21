/* Screen lock, Lite mode, take history, daily practice, and the backup with recordings. Skipped without Playwright. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { serve } = require("./helpers/server");
const { makeSong, wav } = require("./helpers/synth");

let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-prac-")), file = path.join(tmp, "my song.wav");
fs.writeFileSync(file, wav([makeSong(21, { dur: 24, mono: true }).buf.getChannelData(0)], 44100));

async function open(opts, init) {
  const srv = await serve(), browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + file] });
  const ctx = await browser.newContext(Object.assign({ permissions: ["microphone"], viewport: { width: 430, height: 900 }, acceptDownloads: true }, opts)), page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (init) await page.addInitScript(init);
  await page.goto(srv.url + "?test&nosw"); await page.waitForTimeout(300);
  return { srv, browser, ctx, page, errors, close: async () => { await browser.close(); srv.close(); } };
}

test("screen stays on while something plays; Lite mode", { skip }, async (t) => {
  const A = await open({ deviceScaleFactor: 2 }, () => {
    window.__lock = { on: 0, asked: 0 };
    Object.defineProperty(navigator, "wakeLock", { value: { request: async () => { window.__lock.on++; window.__lock.asked++; const l = new EventTarget(); l.release = async () => { window.__lock.on--; l.dispatchEvent(new Event("release")); }; return l; } } });
  }), p = A.page;
  try {
    await t.test("held while listening, let go after", async () => {
      await p.waitForTimeout(1200); assert.strictEqual(await p.evaluate(() => __lock.on), 0, "not at rest");
      await p.click("#toggle"); await p.waitForFunction(() => __lock.on === 1, null, { timeout: 5000 });
      await p.click("#toggle"); await p.evaluate(() => { const U = PMTEST.up(); U.WAKE.last = -1e9; U.wakeTick(); });
      await p.waitForFunction(() => __lock.on === 0, null, { timeout: 5000 });
      assert.strictEqual(await p.evaluate(() => __lock.asked), 1);
    });
    await t.test("the watcher only trips on a device that keeps struggling", async () => {
      const r = await p.evaluate(() => {
        const U = PMTEST.up(), run = (gap, secs, active) => { U.LITE.w = null; U.LITE.bad = 0; for (let x = 0; x < secs * 1000;) { x += gap(x); if (U.liteWatch(x + 1, active)) return true; } return false; };
        return { smooth: run(() => 16.7, 60, true), thirty: run(() => 33.4, 60, true), hiccup: run((x) => x % 5000 < 300 ? 200 : 17, 60, true), oneBad: run((x) => x < 9000 ? 90 : 17, 60, true), slow: run(() => 80, 60, true), idle: run(() => 80, 60, false) };
      });
      assert.deepStrictEqual(r, { smooth: false, thirty: false, hiccup: false, oneBad: false, slow: true, idle: false });
    });
    await t.test("Lite draws a smaller chart half as often, and is remembered", async () => {
      const m = () => p.evaluate(async () => {
        const c = document.getElementById("trace"), g = c.getContext("2d"), o = g.clearRect; let n = 0; g.clearRect = function () { n++; return o.apply(g, arguments); };
        await new Promise((r) => setTimeout(r, 1500)); delete g.clearRect; return { w: c.width / c.clientWidth, fps: n / 1.5 };
      });
      await p.click("#toggle"); await p.waitForTimeout(400); const full = await m();
      await p.selectOption("#lite-sel", "on", { force: true }).catch(() => {}); await p.evaluate(() => { const s = document.getElementById("lite-sel"); s.value = "on"; s.dispatchEvent(new Event("change")); });
      await p.waitForTimeout(200); const lite = await m(); await p.click("#toggle");
      assert.ok(Math.abs(full.w - 2) < 0.02 && Math.abs(lite.w - 1.25) < 0.02, JSON.stringify([full, lite]));
      assert.ok(lite.fps <= 34 && lite.fps > 12, JSON.stringify([full, lite]));
      await p.reload(); await p.waitForTimeout(300);
      assert.ok(await p.evaluate(() => PMTEST.up().LITE.on && document.documentElement.classList.contains("lite")));
      await p.evaluate(() => { const s = document.getElementById("lite-sel"); s.value = "off"; s.dispatchEvent(new Event("change")); });
      assert.ok(!(await p.evaluate(() => PMTEST.up().LITE.on)));
    });
    await t.test("screens built on demand are there when opened", async () => {
      assert.strictEqual(await p.$eval("#learn-host", (e) => e.children.length), 0);
      await p.$eval('[data-mode="learn"]', (e) => e.click()); assert.ok(await p.$eval("#learn-host", (e) => e.children.length > 3));
      await p.click("#menu-btn"); assert.ok(await p.$eval("#theme-grid", (e) => e.querySelectorAll("button").length > 20)); await p.click("#menu-close");
      await p.$eval('[data-mode="exercise"]', (e) => e.click()); assert.ok(await p.$eval("#map", (e) => e.width > 100 && e.getContext("2d").getImageData(0, 0, e.width, e.height).data.some((v) => v)));
    });
    assert.deepStrictEqual(A.errors, []);
  } finally { await A.close(); }
});

test("take history and daily practice", { skip }, async (t) => {
  const A = await open(), p = A.page;
  const sing = (off) => p.evaluate((off) => {   /* a pretend full pass: right notes, or off by some half steps in one part */
    const T = PMTEST.sm(), w0 = Date.now(), sp = off.sp || 1; T.LR.rec = T.LR.rec || [];
    for (let x = off.from || 0; x < (off.to || T.song.dur); x += 0.033) { const g = T.trackAt(x); if (g == null) continue; const bad = x >= 8 && x < 16 && Math.floor(x * 30) % 10 < off.bad; T.LR.rec.push({ st: x, m: g + (bad ? 1 : 0), ok: !bad, w: w0 + x, sp }); }
    PMTEST.up().thRecord();
  }, off);
  try {
    await p.$eval('[data-mode="song"]', (e) => e.click()); await p.setInputFiles("#song-file", file);
    await p.waitForFunction(() => !document.getElementById("song-player").hidden, null, { timeout: 60000 }); await p.waitForTimeout(300);
    await p.evaluate(() => PMTEST.sm().smSet([{ a: 0, b: 8, name: "Verse" }, { a: 8, b: 16, name: "Chorus" }, { a: 16, b: PMTEST.sm().song.dur, name: "Verse" }], true));

    await t.test("passes are scored; slow and half-sung ones aren't", async () => {
      await sing({ bad: 6 }); await p.waitForTimeout(30); await sing({ bad: 0, sp: 0.75 }); await p.waitForTimeout(30); await sing({ bad: 0, from: 8, to: 10 }); await p.waitForTimeout(30); await sing({ bad: 3 });
      const h = await p.evaluate(() => PMTEST.up().SGM.hist.map((x) => x.s.map((y) => y[2])));
      assert.strictEqual(h.length, 2); assert.strictEqual(h[0][0], 100); assert.ok(Math.abs(h[0][1] - 40) < 8 && Math.abs(h[1][1] - 70) < 8, JSON.stringify(h));
      const txt = await p.$eval("#sgm-hist", (e) => e.textContent); assert.match(txt, /Verse 1.*solid/); assert.match(txt, /Chorus\d+% → \d+% today · 📈 getting better/);
    });
    await t.test("pausing twice doesn't count a pass twice, and it's kept after a reload", async () => {
      await p.evaluate(() => { PMTEST.up().thRecord(); PMTEST.up().thRecord(); });
      assert.strictEqual(await p.evaluate(() => PMTEST.up().SGM.hist.length), 2);
      assert.strictEqual(await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem("pm-songmap")))[0].hist.length), 2);
    });
    await t.test("trends over days", async () => {
      const r = await p.evaluate(() => { const D = 864e5, n = new Date(2026, 5, 20, 12).getTime(), T = (v) => PMTEST.up().thTrend(v.map((x, i) => ({ d: n + i * D, v: x }))); return [T([62, 70, 78]), T([60, 58, 62, 61]), T([50])].map((x) => [x.first, x.last, x.tag]); });
      assert.deepStrictEqual(r, [[62, 78, "up"], [60, 61, "stuck"], [50, 50, ""]]);
      assert.strictEqual(await p.evaluate(() => PMTEST.up().dpStreak({ "2026-06-18": 1, "2026-06-19": 1, "2026-06-16": 1 }, new Date(2026, 5, 20, 9))), 2);
    });
    await t.test("one button runs the whole practice, with the weak part of the song in it", async () => {
      await p.reload(); await p.waitForTimeout(300); await p.$eval('[data-mode="coach"]', (e) => e.click());
      await p.waitForSelector("#dp-go"); assert.match(await p.$eval("#dp-card", (e) => e.textContent), /Chorus · my song/);
      await p.click("#dp-go"); await p.waitForFunction(() => PMTEST.up().DP.live, null, { timeout: 15000 });
      const at = () => p.evaluate(() => { const D = PMTEST.up().DP, s = PMTEST.sm().song; return { k: D.steps[D.i].k, live: D.live, loop: [s.loopOn, s.loopA, s.loopB], speed: s.speed, playing: s.playing, ex: document.getElementById("ex-start").textContent }; });
      const a = await at(); assert.strictEqual(a.k, "ex"); await p.waitForFunction(() => document.getElementById("ex-start").textContent !== "Start exercise", null, { timeout: 15000 });
      const n = await p.evaluate(() => PMTEST.up().DP.steps.findIndex((x) => x.k === "song")); for (let i = 0; i < n; i++) { await p.click("#dp-next"); await p.waitForTimeout(100); }
      await p.waitForFunction(() => PMTEST.up().DP.live && PMTEST.sm().song.playing, null, { timeout: 60000 });
      let b = await at(); assert.deepStrictEqual([b.k, b.loop, b.speed], ["song", [true, 8, 16], 0.75]);
      await p.evaluate(() => { const D = PMTEST.up().DP, s = D.steps[D.i]; s.used = s.s / 2; }); await p.waitForFunction(() => PMTEST.sm().song.speed === 1 && PMTEST.sm().song.playing, null, { timeout: 20000 });
      await p.click("#dp-pause"); await p.waitForTimeout(100); assert.ok(!(await at()).playing, "pause stops the song"); await p.click("#dp-pause"); await p.waitForFunction(() => PMTEST.sm().song.playing, null, { timeout: 20000 });
      await p.evaluate(() => PMTEST.up().DP.steps.forEach((s) => { s.used = s.s; })); await p.waitForFunction(() => !PMTEST.up().DP.on, null, { timeout: 20000 });
      assert.strictEqual(await p.$("#dp-bar"), null); assert.match(await p.$eval("#pm-toast", (e) => e.textContent), /Practice done: \d+ min/);
      await p.waitForFunction(() => /✓ Done today/.test(document.getElementById("dp-card").textContent)); assert.ok(!(await at()).loop[0], "the loop is off again");
    });
    assert.deepStrictEqual(A.errors, []);
  } finally { await A.close(); }
});

test("backup with recordings comes back exactly on another device", { skip }, async (t) => {
  const A = await open(), p = A.page, zip = path.join(tmp, "backup.zip");
  const recs = (pg) => pg.evaluate(async () => {
    const all = (n, s) => new Promise((r) => { const q = indexedDB.open(n, 1); q.onsuccess = () => { const o = {}, c = q.result.transaction(s).objectStore(s).openCursor(); c.onsuccess = () => { if (!c.result) { q.result.close(); r(o); } else { o[c.result.key] = c.result.value; c.result.continue(); } }; }; });
    const nb = await all("pitchy-notebook", "rec"), lp = await all("pitchy-looper", "kv"), out = [];
    for (const k in nb) for (const x of nb[k]) out.push([k, x.name, x.blob.type, Array.from(new Uint8Array(await x.blob.arrayBuffer())).join()]);
    return { nb: out, lp: lp.loop && lp.loop.layers.map((L) => [L.sr, L.mute, Array.from(L.pcm).join()]) };
  });
  let B = null;
  try {
    await p.evaluate(() => {
      localStorage.setItem("pm.testkey", '"hello"'); document.getElementById("nb-new").click();
      const U = PMTEST.up(); U.nbRecAdd(new Blob([new Uint8Array([1, 2, 3, 250])], { type: "audio/mp4" }), "Idea: ñ/1"); U.LPR.layers = [{ raw: new Float32Array([0.1, -0.7, 1.5]), sr: 48000, mute: true }]; U.lpPersist();
    });
    await p.waitForTimeout(400); await p.evaluate(() => PMTEST.up().nbRecAdd(new Blob([new Uint8Array(70000).fill(7)], { type: "audio/webm" }), "Take 2")); await p.waitForTimeout(400);
    const before = await recs(p); assert.strictEqual(before.nb.length, 2); assert.strictEqual(before.lp.length, 1);
    await p.click("#menu-btn"); await p.$eval("#ds-backup", (e) => { e.open = true; }); await p.waitForFunction(() => /\(3, /.test(document.getElementById("bk-rectxt").textContent));
    const [d] = await Promise.all([p.waitForEvent("download"), p.click("#bk-save")]); await d.saveAs(zip);
    assert.match(d.suggestedFilename(), /\.zip$/);

    await t.test("it's a normal zip anyone can open", () => {
      const out = execFileSync("python3", ["-I", "-c", "import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps(z.namelist()))", zip]).toString();
      const n = JSON.parse(out); assert.strictEqual(n.length, 4); assert.strictEqual(n[0], "backup.json"); assert.ok(n.some((x) => /Idea ñ1\.m4a$/.test(x)), out);
    });
    await t.test("loads on a clean device; loading twice adds nothing twice", async () => {
      B = await open(); B.page.on("dialog", (x) => x.accept());
      for (let i = 0; i < 2; i++) { await Promise.all([B.page.waitForNavigation({ timeout: 15000 }), B.page.setInputFiles("#bk-file", zip)]); await B.page.waitForTimeout(400); }
      assert.deepStrictEqual(await recs(B.page), before); assert.strictEqual(await B.page.evaluate(() => localStorage.getItem("pm.testkey")), '"hello"');
    });
    await t.test("a zip packed again by another app loads too; a wrong file changes nothing", async () => {
      const z2 = path.join(tmp, "again.zip"), bad = path.join(tmp, "bad.zip");
      execFileSync("python3", ["-I", "-c", "import zipfile,sys\na=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)\nfor n in a.namelist(): b.writestr('my backup/'+n,a.read(n))\nb.close()", zip, z2]);
      await B.close(); B = await open(); B.page.on("dialog", (x) => x.accept());
      fs.writeFileSync(bad, fs.readFileSync(zip).subarray(0, 3000)); await B.page.setInputFiles("#bk-file", bad); await B.page.waitForFunction(() => /isn't a Pitchy backup/.test(document.getElementById("bk-msg").textContent));
      await Promise.all([B.page.waitForNavigation({ timeout: 15000 }), B.page.setInputFiles("#bk-file", z2)]); await B.page.waitForTimeout(400);
      assert.deepStrictEqual(await recs(B.page), before);
      assert.deepStrictEqual(B.errors, []);
    });
    await t.test("without recordings it stays a small .json", async () => {
      await p.uncheck("#bk-rec"); const [j] = await Promise.all([p.waitForEvent("download"), p.click("#bk-save")]); assert.match(j.suggestedFilename(), /\.json$/);
    });
    assert.deepStrictEqual(A.errors, []);
  } finally { await A.close(); if (B) await B.close(); }
});
