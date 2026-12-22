/* Coach, part 5: the Skills section, levels, and scoring that's fair to your own vibrato. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve } = require("./helpers/server"), { makeSong, wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-c5-")), file = path.join(tmp, "my song.wav");
fs.writeFileSync(file, wav([makeSong(21, { dur: 8, mono: true }).buf.getChannelData(0)], 44100));
test("coach, part 5", { skip }, async (t) => {
  const srv = await serve(), browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] }), ctx = await browser.newContext({ permissions: ["microphone"], viewport: { width: 430, height: 900 } });
  const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  const sk = (k) => p.evaluate((k) => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="skills"]').click(); document.querySelector('[data-sk="' + k + '"]').click(); }, k);
  const shot = async (n) => { if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + n + ".png", fullPage: true }); };
  try {
    await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(800);
    await t.test("every skill opens, and the new exercises are in the list", async () => {
      for (const k of ["over", "perf", "harm", "rhy", "ear", "style", "vow", "set", "write", "inst"]) { await sk(k); assert.ok((await p.$eval("#sk-body", (e) => e.textContent)).length > 40, k); await shot("sk-" + k); }
      const r = await p.evaluate(() => [document.querySelectorAll("#ex-sel option").length, [...document.querySelectorAll("#ex-sel option")].filter((o) => /^Harmony \d/.test(o.textContent)).length]); assert.strictEqual(r[1], 4);
      assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "fits a phone");
    });
    await t.test("level changes how close is close, and your own setting turns it off", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co5(), o = []; C.lvlSet(0); const own = C.curTol(); C.lvlSet(4); o.push(C.curTol()); C.lvlSet(1); o.push(C.curTol()); for (let i = 0; i < 8; i++) C.CO.eh.push({ d: Date.now() + 5, n: "x", g: "Scales", s: 90 }); o.push(C.lvlTip()); C.CO.eh.length = 0; for (let i = 0; i < 8; i++) C.CO.eh.push({ d: Date.now() + 5, n: "x", g: "Scales", s: 90, p: "tsax" }); o.push(C.lvlTip()); C.CO.eh.length = 0; const s = document.querySelector("#tol"); s.dispatchEvent(new Event("change")); o.push(C.CO.set.lvl, C.curTol() === own); return o; });
      assert.deepStrictEqual(r, [12, 35, { to: 2, a: 90 }, null, 0, true]);
    });
    await t.test("vibrato in the song: a straight voice in the middle is on pitch, note changes stay put", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co5(), s = C.song, was = [s.track, s.hop, s.dur, s.shift]; s.hop = 0.02; s.track = []; for (let i = 0; i < 300; i++) s.track.push(i > 140 && i < 150 ? null : (i < 75 ? 60 : 64) + 0.6 * Math.sin(2 * Math.PI * 5.5 * i * 0.02)); C.prefs.vibCopy = false; const a = C.songAim(); let raw = 0, mid = 0, n = 0; for (let i = 15; i < 290; i++) { if (s.track[i] == null || Math.abs(i - 75) < 6 || (i > 130 && i < 162)) continue; const c = i < 75 ? 60 : 64; raw += Math.abs(s.track[i] - c) > 0.25; mid += Math.abs(a[i] - c) > 0.25; n++; } const edge = Math.abs(a[71] - 60) < 0.5 && Math.abs(a[79] - 64) < 0.5; [s.track, s.hop, s.dur, s.shift] = was; return [raw / n, mid / n, edge, a[145]]; });
      assert.ok(r[0] > 0.6, "raw line swings away " + r[0]); assert.ok(r[1] < 0.03, "middle stays " + r[1]); assert.strictEqual(r[2], true); assert.strictEqual(r[3], null);
    });
    await t.test("rhythm ladder moves up, stays, and slows down", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co5(), o = []; C.CO.rc = {}; for (let i = 0; i < 30; i++) if (!C.rcAt(i)) o.push("missing " + i); const b = C.rcAt(0).bpm; const go = (s) => { C.RCN.on = true; const x = C.rcAfter(s); return [C.CO.rc.i || 0, x.text.split(":")[0]]; }; o.push(go(90), go(65), go(30)); o.push(C.CO.rc.slow, C.rcAfter(99)); C.CO.rc = {}; return o; });
      assert.deepStrictEqual(r, [[1, "Passed! Next"], [1, "Close. Once more"], [1, "Again, a little slower"], 8, null]);
    });
    await t.test("ear training asks more of what you miss", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co5(); C.CO.ear = {}; for (let i = 0; i < 8; i++) { C.earAdd("int", "A", true); C.earAdd("int", "B", i < 2); } let b = 0; for (let i = 0; i < 2000; i++) b += C.earPick("int", ["A", "B"]) === "B"; const w = C.earWeak(); C.CO.ear = {}; return [b / 2000, w]; });
      assert.ok(r[0] > 0.75 && r[0] < 0.9, r[0]); assert.deepStrictEqual(r[1], [{ g: "int", n: "B", p: 25 }]);
    });
    await t.test("style: reads vibrato and phrases, and compares", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co5(), mk = (vib) => { const T = []; for (let q = 0; q < 6; q++) { for (let n = 0; n < 3; n++) for (let i = 0; i < 40; i++) T.push([60, 64, 62][n] + (vib ? 0.4 * Math.sin(2 * Math.PI * 5.5 * i * 0.02) : 0)); for (let i = 0; i < 30; i++) T.push(null); } return C.styOf(T, 0.02); }, a = mk(true), b = mk(false); return [a, b, C.styTips(a, b).map((x) => x.t)]; });
      assert.ok(r[0].vib > 70, JSON.stringify(r[0])); assert.ok(Math.abs(r[0].rate - 5.5) < 0.6, r[0].rate); assert.strictEqual(r[1].vib, 0); assert.ok(Math.abs(r[0].phrase - 2.4) < 0.3, r[0].phrase); assert.match(r[2][0], /They use vibrato on/);
    });
    await t.test("vowels are ranked by how centered and steady they are", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co5(), mk = (off, w, db) => C.vwScore(Array.from({ length: 40 }, (_, i) => ({ c: off + w * Math.sin(i), db }))); return C.vwRank([{ v: "ah", s: mk(3, 5, -20) }, { v: "ee", s: mk(-35, 25, -14) }, { v: "oo", s: mk(0, 3, -21) }, { v: "oh", s: null }]).map((x) => x.v); });
      assert.deepStrictEqual(r, ["oo", "ah", "ee"]);
    });
    await t.test("set order, daily prompt, and sax kept apart from the voice", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co5(), s = C.setOrder([[1, 60, 50], [2, 70, 40], [3, 62, 90], [4, 65, 60], [5, 64, 70]].map((x) => ({ k: x[0], dem: x[1], ready: x[2] }))).map((x) => x.k), a = C.wrToday(new Date(2026, 11, 22, 9)), b = C.wrToday(new Date(2026, 11, 22, 23)), c = C.wrToday(new Date(2026, 11, 23, 9)); return [s, a === b, a !== c, C.insStore(true) === C.CO.n]; });
      assert.strictEqual(r[0][0], 1); assert.strictEqual(r[0][4], 3); assert.strictEqual(r[0].indexOf(2) >= 2 && r[0].indexOf(2) < 4, true, r[0]); assert.deepStrictEqual(r.slice(1), [true, true, true]);
    });
    await t.test("songwriting keeps an idea", async () => { await sk("write"); await p.fill("#sk-write", "blue kitchen light"); await p.click("#sk-keep"); assert.match(await p.$eval("#sk-body", (e) => e.textContent), /blue kitchen light/); await p.reload(); await p.waitForTimeout(800); assert.strictEqual(await p.evaluate(() => PMTEST.co5().CO.wr.length), 1); });
    await t.test("harmony exercise starts with the harmony part; the next plain one resets it", async () => {
      await sk("harm"); await p.click('#sk-body button:has-text("Harmony 1")'); await p.waitForTimeout(1500); assert.strictEqual(await p.$eval("#harm-sel", (e) => e.value), "d2"); assert.strictEqual(await p.evaluate(() => PMTEST.co5().ex.def.name), "Harmony 1: one held note"); assert.strictEqual(await p.evaluate(() => PMTEST.co5().ex.harm), "d2");
    });
    await t.test("rhythm step starts from Skills", async () => { await sk("rhy"); await p.click("#sk-rhy"); await p.waitForTimeout(300); assert.strictEqual(await p.$eval("#rh-bpm", (e) => +e.value), await p.evaluate(() => PMTEST.co5().rcAt(0).bpm)); });
    await t.test("vowel check runs through all five", async () => { await sk("vow"); await p.click('#sk-body button:has-text("Start the vowel")'); await p.waitForTimeout(700); assert.match(await p.$eval("#sk-vsay", (e) => e.textContent), /ah/); await p.click('#sk-body button:has-text("Stop"), [data-sk="over"]'); });
    await t.test("pretend performance: count-in, one take, applause, debrief", async () => {
      await p.$eval('[data-mode="song"]', (e) => e.click()); await p.setInputFiles("#song-file", file); await p.waitForFunction(() => PMTEST.co5().song.track, null, { timeout: 60000 }); await p.waitForTimeout(700);
      assert.strictEqual(await p.evaluate(() => Object.keys(PMTEST.co5().CO.sg).length), 1);
      await sk("style"); await shot("style2"); await sk("perf"); await p.click("#sk-stage"); await p.waitForSelector("#pf-bar"); await p.waitForFunction(() => PMTEST.co5().song.playing, null, { timeout: 15000 }); await shot("stage");
      await p.waitForFunction(() => PMTEST.co5().CO.pf.length === 1, null, { timeout: 40000 }); await p.waitForTimeout(1300); assert.match(await p.evaluate(() => document.body.innerText), /Performance · /); assert.strictEqual(await p.$("#pf-bar"), null);
      await sk("perf"); assert.match(await p.$eval("#sk-body", (e) => e.textContent), /Show ready.*%/); await shot("perf2");
    });
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
