/* Compare: Fix it now (hear a missed note, sing it back) and Your patterns (which kinds of notes go wrong, over all songs). */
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
  const f = path.join(os.tmpdir(), "pmfix-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
/* everything a little loose and out of tune like a real take; notes 13 and 15 are wrong, 8 is left out, and the last six are flat */
const orig = wavFile("vocals", sing(WORDS).y), T0 = sing(WORDS).on, cover = (bad) => sing(loose(0.05, 1).map((w, i) => ({ ...w, e: (bad && i >= 18 ? -0.42 : 0) + w.e * 0.3, m: w.m + (bad && (i === 13 || i === 15) ? 2 : 0), ...(bad && i === 8 ? { gap: w.gap + w.d, d: 0.001 } : {}) })), { fs: 1.1 }).y;
const mine = wavFile("cover", cover(true)), clean = wavFile("clean", cover(false));
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(b) {
  const srv = await serve(), br = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); });
  const p = await (await br.newContext({ permissions: ["microphone"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { if (window.__nomic) throw new DOMException("no", "NotAllowedError"); const c = window.__mic = window.__mic || new AudioContext({ sampleRate: 44100 }); await c.resume(); window.__out = c.createMediaStreamDestination(); return window.__out.stream; }; window.__sing = (a) => { const b = __mic.createBuffer(1, a.length, 44100); b.getChannelData(0).set(a); const s = __mic.createBufferSource(); s.buffer = b; s.connect(__out); s.start(); }; });
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw"); await p.evaluate(() => document.querySelector('button[data-mode="compare"]').click());
  await p.setInputFiles("#cp-f1", orig); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent), null, { timeout: 30000 }); await p.setInputFiles("#cp-f2", b); await p.waitForSelector("#cp-tabs", { state: "visible", timeout: 30000 }); 
  const heard = (ms) => p.evaluate((ms) => new Promise((ok) => { const L = [], t0 = performance.now(); (function f() { const n = PMTEST.pp().ppNow(), w = n ? n[0] : ""; if (!L.length || L[L.length - 1][0] !== w) L.push([w, performance.now() - t0]); if (performance.now() - t0 < ms) setTimeout(f, 10); else ok(L); })(); }), ms);
  return { p, errs, heard, shot: async (n) => { if (process.env.SHOT) { await p.evaluate(() => document.querySelector("#pp-cv").scrollIntoView({ block: "center" })); await p.waitForTimeout(150); await p.screenshot({ path: process.env.SHOT + n + ".png" }); } } };
}
const FXs = (p, st) => p.waitForFunction((st) => PMTEST.ca().FX.st === st && PMTEST.ca().FX.on, st, { timeout: 15000 }), voice = (p, m, d = 1.4, tr = 0) => p.evaluate((a) => __sing(a), Array.from(sing([{ v: "a", m: m + tr, d }]).y, (v) => +v.toFixed(4)));
const start = async (o) => { const A = await open(mine), p = A.p; await p.waitForFunction(() => PMTEST.ca().CA.ph); await p.evaluate((a) => { PMTEST.pp().CP.loop = { a: a - 1, b: a + 2.2 }; }, T0[13]); await p.click("#cptb-fix"); if (o) await o(p); await p.click("#pp-go"); await p.waitForFunction(() => PMTEST.pp().PP.P); return A; };
test("hear it, sing it back, on to the next one, and it lands in the daily log", async () => {
  const { p, errs } = await start(); assert.strictEqual(await p.evaluate(() => PMTEST.pp().PP.L.length), 2); await p.click("#fx-go"); assert.strictEqual(await p.evaluate(() => PMTEST.pp().PP.P), null, "the loop stops"); await FXs(p, "sing"); assert.match(await p.textContent("#fx-say"), /Your turn: sing F4 and hold it/); assert.ok(!(await p.isVisible("#card")), "the page doesn't jump");
  const q = await p.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect(); return [y("#fx-box").top - y("#cp-top").bottom, y("#toggle").top - y("#fx-box").bottom]; }); assert.ok(q[0] >= -1 && q[1] >= -1, "the whole box can be seen: " + q);
  /* the wrong note first: it says which way, and doesn't count */
  await voice(p, 67, 1.5); await p.waitForFunction(() => /^Lower ⬇ \(you're on G4\)/.test(document.getElementById("fx-say").textContent)); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "fix.png" }); await p.waitForFunction(() => PMTEST.ca().FX.tr === 1); assert.match(await p.textContent("#fx-say"), /You were high\. Listen again/); assert.strictEqual(await p.evaluate(() => !!PMTEST.pp().PP.L[0].fx), false);
  await FXs(p, "sing"); await voice(p, 65); await p.waitForFunction(() => PMTEST.pp().PP.L[0].fx); assert.match(await p.textContent("#fx-say"), /Got it! F4/); await p.waitForFunction(() => PMTEST.pp().PP.k === 1); await FXs(p, "sing"); await voice(p, 53); await p.waitForFunction(() => PMTEST.pp().PP.L[1].fx, null, { timeout: 8000 }); assert.match(await p.textContent("#fx-say"), /your own octave/);
  await p.waitForFunction(() => !PMTEST.ca().FX.on); assert.match(await p.textContent("#pp-say"), /You sang back 2 of 2\. All of them!/); assert.ok((await p.textContent("#pp-d0")).startsWith("✓")); const D = await p.evaluate(() => PMTEST.ca().CO.db.slice(-1)[0]); assert.match(D.title, /Fix it now/); assert.strictEqual(D.good, "Sang back in tune: F4."); await p.waitForFunction(() => document.getElementById("toggle").textContent === "Start listening"); assert.deepStrictEqual(errs, []);
});
test("three misses give a tip instead of going on forever; skip, stop, no mic, and leaving the page", async () => {
  const { p, errs } = await start(); await p.click("#fx-go"); for (let i = 0; i < 3; i++) { await p.waitForFunction((i) => PMTEST.ca().FX.st === "sing" && PMTEST.ca().FX.tr === i, i, { timeout: 15000 }); await voice(p, 70, 0.7); } await FXs(p, "wait"); assert.match(await p.textContent("#fx-say"), /You were high\. This one's tricky\. /); await p.waitForTimeout(600); assert.strictEqual(await p.evaluate(() => PMTEST.ca().FX.st), "wait");
  await p.click("#fx-skip"); await p.waitForFunction(() => PMTEST.pp().PP.k === 1); await FXs(p, "sing"); await p.click("#fx-skip"); await p.waitForFunction(() => !PMTEST.ca().FX.on); assert.match(await p.textContent("#pp-say"), /0 of 2\. Come back to F4/);
  await p.click("#fx-go"); await FXs(p, "sing"); await p.click("#cp-play"); await p.waitForFunction(() => PMTEST.pp().CP.playing && !PMTEST.ca().FX.on); await p.click("#cp-play"); await p.click("#fx-go"); await FXs(p, "sing"); await p.evaluate(() => document.querySelector('button[data-mode="key"]').click()); assert.strictEqual(await p.evaluate(() => PMTEST.ca().FX.on), false); assert.strictEqual(await p.textContent("#toggle"), "Start listening");
  await p.evaluate(() => { document.querySelector('button[data-mode="compare"]').click(); window.__nomic = 1; }); await p.click("#fx-go"); await p.waitForFunction(() => /can't hear your mic/.test(document.getElementById("pp-say").textContent)); assert.deepStrictEqual(errs, []);
});
test("patterns: finds the kind of note that goes wrong, over all songs, and gives the coach something to practice", async () => {
  const { p, errs } = await open(mine); await p.waitForFunction(() => /Cover 1/.test(document.getElementById("sg-now").textContent) && PMTEST.ca().CA.ph); await p.click("#cptb-results"); assert.match(await p.textContent("#ca-pat"), /need a bit more singing/); assert.ok(await p.evaluate(() => { const S = PMTEST.ca().SGC, C = Object.values(S.d)[0]; return C.c[0].pt.all[0] === 23 && C.c[0].pt.all[1] === 9 && !!JSON.parse(localStorage.getItem("pm.cards") || "null"); }), "saved with the cover");
  const R = await p.evaluate(() => { const A = PMTEST.ca(), S = A.SGC, C = Object.values(S.d)[0], mk = (o) => ({ id: "x", s: 80, d: 1, ...o }); C.c[0].pt = { all: [40, 9], up: [12, 7], quick: [10, 2] };
    S.d.old = { id: "old", n: "Other", o: "o", b: "", at: 5, c: [mk({ d: 1, pt: { all: [500, 400], quick: [400, 390] } }), mk({ id: "y", d: 9, pt: { all: [30, 3], up: [6, 2], quick: [8, 0] } })] }; const P = A.patFind(); A.caUI(); return { P, f: A.coFindings().pats.filter((x) => /^cv_/.test(x.id)), plan: A.coPlan().map((x) => x.why) }; });
  assert.strictEqual(R.P.n, 2); assert.deepStrictEqual(R.P.all, [70, 12], "only the newest cover of each song"); assert.deepStrictEqual(R.P.L.map((x) => [x.k, x.n, x.bad]), [["up", 18, 9]]); const t = await p.textContent("#ca-pat"); assert.match(t, /from 2 songs/); assert.match(t, /9 of your 12 misses are big jumps up\./); assert.match(t, /50%.*Everything else6%/); assert.match(t, /▶ Practice: Interval ladder/); assert.strictEqual(R.f.length, 1); assert.match(R.f[0].text, /big jumps up go wrong most: off 9 of 18 times/);
  if (process.env.SHOT) { await p.evaluate(() => document.querySelector("#cp-top").classList.remove("stick")); await (await p.$("#ca-pat")).screenshot({ path: process.env.SHOT + "pat.png" }); }
  /* sorting the notes */
  const T = await p.evaluate(() => { const x = (want, pv, kind, o) => ({ want, pv, kind, len: 0.4, last: false, ...o }), L = [x(60, null, "note"), x(67, 60, "flat"), x(60, 67, "ok"), x(62, 60, "ok", { len: 0.15 }), x(64, 62, "miss", { last: true, len: 0.9 })]; return PMTEST.ca().patTally([{ X: L }, { X: L }, { X: L }]); }); assert.deepStrictEqual(T, { all: [15, 9], first: [3, 3], low: [9, 3], up: [3, 3], high: [3, 3], down: [3, 0], quick: [3, 0], last: [3, 3], lng: [3, 3] });
  await p.evaluate(() => [...document.querySelectorAll("#ca-pat button")].find((b) => /Practice/.test(b.textContent)).click()); assert.strictEqual(await p.evaluate(() => document.getElementById("panel-ex").hidden), false); assert.deepStrictEqual(errs, []);
});
