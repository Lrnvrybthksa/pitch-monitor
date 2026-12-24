/* Power map (how hard the singer pushes, and how your build-up compares), Replay, and Someone else is singing. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path"), { serve } = require("./helpers/server"), { wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", SR = 44100, dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-pow-"));
/* a voice: every 2 s a note; push 0..1 makes it louder and its upper overtones stronger */
function voice(push) {
  const out = []; let ph = 0; push.forEach((v, k) => { const m = 57 + [0, 2, 4, 5][k % 4], N = SR * 2; for (let i = 0; i < N; i++) { const t = i / SR, f = 440 * Math.pow(2, (m - 69) / 12) * (1 + 0.004 * Math.sin(35 * t)); ph += 2 * Math.PI * f / SR; let y = 0; for (let h = 1; h <= 14; h++) y += Math.pow(h, -2.6 + 1.6 * v) * Math.sin(h * ph); const e = Math.max(0, Math.min(1, i / 2000, (N * 0.85 - i) / 2000)); out.push(0.35 * Math.pow(10, (v - 1) * 0.9) * e * y); } });
  const x = Float32Array.from(out); let p = 0; for (const s of x) p = Math.max(p, Math.abs(s)); return x.map((s) => s / p * 0.9);
}
const PUSH = [0.1, 0.2, 0.2, 0.3, 0.4, 0.5, 0.7, 0.8, 1, 0.3, 0.2, 0.1], song = path.join(dir, "Uno.wav"), mic = path.join(dir, "mic.wav"); fs.writeFileSync(song, wav([voice(PUSH)], SR)); fs.writeFileSync(mic, wav([voice(PUSH.slice().reverse())], SR));
test("power, replay and people", { skip }, async (t) => {
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + mic] }), p = await b.newPage({ viewport: { width: 390, height: 850 } }), errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  const tab = (m) => p.evaluate((m) => document.querySelector('[data-mode="' + m + '"]').click(), m), txt = (s) => p.$eval(s, (e) => e.textContent), open = async () => { await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(700); };
  try {
    await open();
    await t.test("finds the big moment and the build-up to it", async () => {
      await tab("song"); await p.setInputFiles("#song-file", song); await p.waitForFunction(() => PMTEST.pw().PW.S, null, { timeout: 60000 });
      const r = await p.evaluate(() => { const P = PMTEST.pw().PW, at = (s) => P.S.p[Math.round(s / 0.05)]; return { pk: P.pk[0].t, m: P.pk[0].m, v: [1, 9, 13, 17, 21].map(at) }; }); assert.ok(r.pk > 15.5 && r.pk < 18.2, "peak at " + r.pk); assert.ok(Math.abs(r.m - 57) < 0.6);
      assert.ok(r.v[0] < 0.2 && r.v[1] > r.v[0] && r.v[2] > r.v[1] && r.v[3] > r.v[2] && r.v[3] > 0.85 && r.v[4] < 0.45, r.v.map((x) => x.toFixed(2)).join()); assert.match(await txt("#pw-say"), /big moment is 0:1[67].*builds up/); assert.ok(await p.$("#pw-loop"));
    });
    await t.test("comparing two voices: volume doesn't matter, shape does", async () => {
      const r = await p.evaluate(() => { const Q = PMTEST.pw(), R = Q.PW.raw, up = { db: R.db.map((x) => x == null ? null : x - 25), ring: R.ring.map((x) => x == null ? null : x - 3) }, fl = { db: R.db.map((x, i) => x == null ? null : 10 + Math.sin(i)), ring: R.ring.map((x) => x == null ? null : -15) }, ph = [[0, 6], [6, 12], [14, 18], [18, 24]].map((x) => ({ a: x[0], b: x[1] })); const A = Q.pwDiff(R, up, ph), B = Q.pwDiff(R, fl, ph); return { a: A.s, am: A.more, al: A.less, b: B.s, bm: B.more, none: Q.pwDiff(R, { db: R.db.map(() => null), ring: R.ring }, ph) }; });
      assert.ok(r.a >= 98, "same shape " + r.a); assert.strictEqual(r.am, null); assert.strictEqual(r.al, null); assert.ok(r.b < 50, "flat voice " + r.b); assert.ok(r.bm && r.bm.a === 14, JSON.stringify(r.bm)); assert.strictEqual(r.none, null);
    });
    await t.test("singing along draws my power and keeps the number for the coach", async () => {
      await p.click("#toggle"); await p.waitForTimeout(300); await p.evaluate(() => document.getElementById("song-play").click()); await p.waitForTimeout(19500); await p.evaluate(() => document.getElementById("song-play").click()); await p.waitForTimeout(500); assert.match(await txt("#pw-res"), /Your build-up follows the singer's \d+%/); assert.strictEqual(await p.$eval("#pw-you", (e) => e.hidden), false);
      const r = await p.evaluate(() => { const C = PMTEST.pw().CO; return [Object.values(C.pw).map((x) => x.length), PMTEST.pw().clText()]; }); assert.deepStrictEqual(r[0], [1]); assert.match(r[1], /Power shape on “Uno”/); if (process.env.SHOT) await (await p.$("#pw-box")).screenshot({ path: process.env.SHOT + "pw.png" });
      const w = await p.evaluate(() => { const Q = PMTEST.pw(), o = Q.CO.pw; Q.CO.pw = { k: [{ d: 5, s: 40, n: "X" }, { d: 15, s: 60, n: "X" }] }; const r = [Q.pwWeek(0, 10, 20), Q.pwWeek(10, 20, 30)]; Q.CO.pw = o; return r; }); assert.match(w[0], /“X”.*40% → 60%/); assert.strictEqual(w[1], "");
    });
    await t.test("replay: slide back while listening, hear it, and go back to live", async () => {
      await tab("free"); await p.waitForTimeout(5000); assert.strictEqual(await p.$eval("#rp-row", (e) => e.hidden), false); const n = () => p.evaluate(() => PMTEST.pw().hist().length); await p.$eval("#rp-at", (e) => { e.value = -3; e.dispatchEvent(new Event("input")); }); const a = await n(); await p.waitForTimeout(700); assert.strictEqual(await n(), a, "nothing is graded while looking back"); assert.match(await txt("#rp-lbl"), /3\.0 s ago/);
      const lv = await p.evaluate(() => { const R = PMTEST.pw().RP; let s = 0; for (const v of R.b) s += v * v; return [R.n > 0, s > 0]; }); assert.deepStrictEqual(lv, [true, true]); await p.click("#rp-play"); await p.waitForTimeout(1200); const at = parseFloat(await txt("#rp-lbl")); assert.ok(at > 1.4 && at < 2.4, "moved to " + at); await p.click("#rp-live"); await p.waitForTimeout(2500); assert.strictEqual(await p.evaluate(() => PMTEST.pw().RP.on), false); assert.ok(await n() !== a); await p.click("#toggle"); await p.waitForTimeout(400); assert.strictEqual(await p.$eval("#rp-row", (e) => e.hidden), true);
    });
    await t.test("someone else: own progress, mine untouched, and back", async () => {
      await p.evaluate(() => { PMTEST.pw().CO.p.name = "Coach Mine"; PMTEST.pw().CO.me.about = "private"; PMTEST.pw().CO.fin.push({ id: "f1", n: "My song", by: "", d: "", u: "", at: 1, up: 1 }); PMTEST.pw().coSave && 0; }); await p.evaluate(() => localStorage.setItem("pm-lyrics", '{"a":1}'));
      const load = () => p.waitForLoadState("domcontentloaded").then(() => p.waitForTimeout(900)); await Promise.all([p.waitForNavigation(), p.evaluate(() => PMTEST.pw().whoAdd("Ana"))]); await load();
      const own = await p.evaluate(() => localStorage.getItem("pm.coach")); assert.match(own, /My song/); assert.match(await txt("#who-name"), /Ana is singing/); const g = await p.evaluate(() => { const C = PMTEST.pw().CO; return [C.fin.length, C.me.about || "", Object.keys(C.pw || {}).length]; }); assert.deepStrictEqual(g, [0, "", 0]); assert.strictEqual(await p.$eval("#ds-backup", (e) => e.hidden), true); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "who.png" });
      await p.click("#toggle"); await p.waitForTimeout(5000); await p.click("#toggle"); await p.waitForTimeout(300); await Promise.all([p.waitForNavigation(), p.click("#who-done")]); await load();
      const r = await p.evaluate(() => ({ own: localStorage.getItem("pm.coach"), keys: Object.keys(localStorage).filter((k) => /^pm\.who\./.test(k)).map((k) => k.split("|")[1]), fin: PMTEST.pw().CO.fin.length, bar: document.getElementById("who-bar").hidden, row: document.querySelector(".who-row").textContent })); assert.strictEqual(JSON.parse(r.own).fin[0].n, "My song"); assert.strictEqual(r.fin, 1); assert.ok(r.keys.includes("pm.coach") && r.keys.includes("pm.days"), r.keys.join()); assert.strictEqual(r.bar, true); assert.match(r.row, /Ana/);
      const m = await p.evaluate(() => { const M = PMTEST.pw().bkMix; return [M("pm.people", '[{"id":"a","n":"A"}]', '[{"id":"a","n":"A"},{"id":"b","n":"B"}]'), M("pm.who.a|pm.days", '{"d1":{"sing":1}}', '{"d1":{"sing":9},"d2":{"sing":2}}')]; }); assert.strictEqual(JSON.parse(m[0]).length, 2); assert.deepStrictEqual(JSON.parse(m[1]), { d1: { sing: 1 }, d2: { sing: 2 } });
      await p.evaluate(() => { document.getElementById("menu-btn").click(); document.getElementById("ds-who").open = true; }); await p.waitForTimeout(300); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "who2.png" }); await p.click('.who-row button:has-text("Remove")'); assert.strictEqual(await p.evaluate(() => Object.keys(localStorage).filter((k) => /^pm\.who\./.test(k)).length), 0);
    });
    assert.deepStrictEqual(errors, []);
  } finally { await b.close(); srv.close(); }
});
