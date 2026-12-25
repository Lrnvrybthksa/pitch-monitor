/* Pinpoint in Compare: finds the notes that differ, says which, and plays only those moments, right after each other. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");

const sr = 44100;
let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
const VOW = { a: [750, 1200, 2600], i: [300, 2300, 3000], u: [320, 800, 2300], e: [500, 1850, 2500], o: [480, 900, 2400] };
/* a made-up singer: words with a vowel, a note, a length and maybe an "s" or "t"; o.fs: another person's voice, o.tr: another key */
function sing(W, o = {}) {
  const y = new Float32Array(Math.round((W.reduce((s, w) => s + w.d + (w.gap || 0), 0) + 0.5) * sr)), z = [[0, 0], [0, 0], [0, 0]], on = []; let ph = 0, p = 0, g0 = 0;
  for (const w of W) {
    p += Math.round((w.gap || 0) * sr); on.push(p / sr); const L = Math.round(w.d * sr), F = VOW[w.v].map((f) => f * (o.fs || 1)), nc = Math.round(0.07 * sr);
    for (let i = 0; i < L; i++, p++) {
      const t = i / sr; ph = (ph + 440 * 2 ** ((w.m + (w.e || 0) + (o.tr || 0) + 0.25 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t * 4) - 69) / 12) / sr) % 1;
      const g = ph < 0.6 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.6)) : Math.cos(Math.PI * (ph - 0.6) / 0.8); let v = (g - g0) * 8 + 0.02 * rnd(), s = 0; g0 = g;
      if (w.c && i < nc) v = w.c === "s" ? rnd() * 1.2 : rnd() * (i > nc * 0.7 ? 1.5 : 0.02);
      F.forEach((f, k) => { const r = Math.exp(-Math.PI * (80 + k * 40) / sr), q = v + 2 * r * Math.cos(2 * Math.PI * f / sr) * z[k][0] - r * r * z[k][1]; z[k][1] = z[k][0]; z[k][0] = q; s += q * (1 - r) * (1 - k * 0.25); });
      y[p] = s * 0.45 * Math.min(1, t / 0.015, (w.d - t) / 0.03) + rnd() * 0.0004;
    }
  }
  return { y, on };
}
const NOTES = [60, 62, 64, 64, 62, 60, 67, 65, 64, 62, 60, 69, 67, 65, 64, 65, 67, 72, 71, 69, 67, 64, 62, 60], E = [0.3, -0.35, 0.2, 0.4, -0.25, 0.1, -0.4, 0.3];
const WORDS = NOTES.map((m, i) => ({ v: "aieouaeiouaieoaiueoaieou"[i], m, d: 0.3 + ((i * 7) % 5) * 0.09, c: ["s", "", "t", "", "s", "t", "", ""][i % 8], gap: i % 6 ? 0 : 0.7 }));
const loose = (f, k) => WORDS.map((w, i) => ({ ...w, e: E[i % 8], d: w.d * (1 + f * E[(i * 3 + k) % 8]), gap: w.gap ? w.gap + f * 1.2 * E[(i + k) % 8] : 0 }));
function wavFile(name, x) {
  const f = path.join(os.tmpdir(), "pmpin-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
/* everything a little loose and out of tune like a real take; notes 13 and 15 are wrong, 8 is left out, and the last six are flat */
const orig = wavFile("vocals", sing(WORDS).y), T0 = sing(WORDS).on, cover = (bad) => sing(loose(0.05, 1).map((w, i) => ({ ...w, e: (bad && i >= 18 ? -0.42 : 0) + w.e * 0.3, m: w.m + (bad && (i === 13 || i === 15) ? 2 : 0), ...(bad && i === 8 ? { gap: w.gap + w.d, d: 0.001 } : {}) })), { fs: 1.1 }).y;
const mine = wavFile("cover", cover(true)), clean = wavFile("clean", cover(false));
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(b) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); });
  const p = await (await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw"); await p.evaluate(() => document.querySelector('button[data-mode="compare"]').click());
  await p.setInputFiles("#cp-f1", orig); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent), null, { timeout: 30000 }); await p.setInputFiles("#cp-f2", b); await p.waitForSelector("#cp-tabs", { state: "visible", timeout: 30000 }); await p.click("#cptb-fix");
  const heard = (ms) => p.evaluate((ms) => new Promise((ok) => { const L = [], t0 = performance.now(); (function f() { const n = PMTEST.pp().ppNow(), w = n ? n[0] : ""; if (!L.length || L[L.length - 1][0] !== w) L.push([w, performance.now() - t0]); if (performance.now() - t0 < ms) setTimeout(f, 10); else ok(L); })(); }), ms);
  return { p, errs, heard, shot: async (n) => { if (process.env.SHOT) { await p.evaluate(() => document.querySelector("#pp-cv").scrollIntoView({ block: "center" })); await p.waitForTimeout(150); await p.screenshot({ path: process.env.SHOT + n + ".png" }); } } };
}
test("finds the wrong, missing and flat notes and nothing else", async () => {
  const { p, errs } = await open(mine), D = await p.evaluate(() => PMTEST.pp().ppFind(0, PMTEST.pp().CP.ta.length * PMTEST.pp().CP.hop)); if (process.env.DBG) console.log(JSON.stringify(D), T0.map((x) => x.toFixed(2)).join(" "));
  const at = (x) => T0.reduce((b, t, i) => (Math.abs(t - x.a) < Math.abs(T0[b] - x.a) ? i : b), 0), N = D.filter((x) => x.kind === "note"), miss = D.filter((x) => x.kind === "miss");
  assert.deepStrictEqual(N.map((x) => [at(x), x.want, x.got]), [[13, 65, 67], [15, 65, 67]]); assert.deepStrictEqual(miss.map((x) => [at(x), x.want]), [[8, 64]]); const R = D.filter((x) => x.kind === "flat" || x.kind === "sharp"); assert.ok(R.length >= 4 && R.every((x) => x.kind === "flat" && at(x) >= 18), JSON.stringify(R)); assert.deepStrictEqual(errs, []);
});
test("a cover with every note right has nothing to pinpoint", async () => {
  const { p, errs } = await open(clean); await p.evaluate(() => { document.getElementById("cp-zoom").value = "0"; }); await p.click("#pp-go"); assert.match(await p.textContent("#pp-box"), /Every note I could hear matches/); assert.strictEqual(await p.evaluate(() => PMTEST.pp().PP.P), null); assert.deepStrictEqual(errs, []);
});
test("plays only that moment, the original then me, and steps, slows down, adds the piano and stops", async () => {
  const { p, errs, heard, shot } = await open(mine); await p.evaluate((a) => { PMTEST.pp().CP.loop = { a: a - 1, b: a + 2.2 }; }, T0[13]); await p.click("#pp-go"); await p.waitForFunction(() => PMTEST.pp().PP.P); assert.match(await p.textContent("#pp-say"), /You sing G4\. It should be F4, lower/);
  const L = (await heard(3500)).filter((x) => x[0]), s = L.map((x) => x[0]).join(""); assert.ok(/^(om){2,}o?$/.test(s) || /^m(om){2,}o?$/.test(s), s); const O = L.filter((x) => x[0] === "o"); assert.ok(O[1][1] - O[0][1] < 2200, "it comes around again quickly: " + (O[1][1] - O[0][1])); await shot("pin");
  const span = await p.evaluate(() => { const q = PMTEST.pp().PP.P; return q.Q[0].e - q.Q[0].t; }); await p.click("#pp-slow"); await p.waitForFunction((s) => { const q = PMTEST.pp().PP.P; return q && q.Q.length && Math.abs((q.Q[0].e - q.Q[0].t) / s - 1 / 0.6) < 0.05; }, span, { timeout: 8000 }); await p.click("#pp-slow");
  await p.selectOption("#pp-what", "omn"); await p.waitForFunction(() => PMTEST.pp().PP.P); assert.match((await heard(4500)).map((x) => x[0]).join(""), /omn/);
  await p.click("#pp-next"); await p.waitForFunction(() => PMTEST.pp().PP.k === 1 && PMTEST.pp().PP.P); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await p.click("#pp-play"); assert.strictEqual(await p.evaluate(() => PMTEST.pp().PP.P), null);
  await p.selectOption("#pp-what", "om"); await p.click("#pp-all"); await p.waitForFunction(() => /That's all of them/.test(document.getElementById("pp-say").textContent), null, { timeout: 15000 });
  await p.click("#pp-play"); await p.waitForFunction(() => PMTEST.pp().PP.P); await p.click("#cp-play"); await p.waitForFunction(() => PMTEST.pp().CP.playing); assert.strictEqual(await p.evaluate(() => PMTEST.pp().PP.P), null, "Play both takes over"); await p.click("#cp-play"); await p.evaluate(() => document.getElementById("cp-key-u").click()); assert.strictEqual(await p.evaluate(() => PMTEST.pp().PP.L), null, "another key: old answers go away"); assert.deepStrictEqual(errs, []);
});
test("the coach's line has it too, and going to another line closes it", async () => {
  const { p, errs, shot } = await open(mine); await p.click("#cp-coachgo"); await p.waitForSelector("#pg-pin", { timeout: 40000 }); const k = await p.evaluate((a) => PMTEST.pp().PGC.S.L.findIndex((l) => l.ra <= a && l.rb > a), T0[13]); await p.click("#pg-l" + k); await p.click("#pg-pin"); await p.waitForSelector("#pg-pp #pp-cv"); await p.waitForFunction(() => PMTEST.pp().PP.P);
  assert.ok((await p.$$eval("#pg-pp button[id^=pp-d]", (b) => b.map((x) => x.textContent))).some((x) => x.endsWith("G4 → F4"))); await shot("pinline"); await p.click("#pg-raw"); await p.waitForFunction(() => PMTEST.pp().PGC.P); assert.strictEqual(await p.evaluate(() => PMTEST.pp().PP.P), null); await p.click("#pg-stop"); await p.click("#pg-pin"); await p.waitForFunction(() => PMTEST.pp().PP.P); await p.click("#pg-next"); assert.strictEqual(await p.$("#pp-cv"), null); assert.strictEqual(await p.evaluate(() => PMTEST.pp().PP.P), null); assert.deepStrictEqual(errs, []);
});
