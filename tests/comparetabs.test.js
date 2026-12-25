/* Compare: the four tabs, the song map, and the charts of what was found, checked against a made-up singer whose mistakes are known. */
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
  const f = path.join(os.tmpdir(), "pmtabs-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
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
  await p.setInputFiles("#cp-f1", orig); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent), null, { timeout: 30000 }); await p.setInputFiles("#cp-f2", b); await p.waitForSelector("#cp-tabs", { state: "visible", timeout: 30000 }); 
  const heard = (ms) => p.evaluate((ms) => new Promise((ok) => { const L = [], t0 = performance.now(); (function f() { const n = PMTEST.pp().ppNow(), w = n ? n[0] : ""; if (!L.length || L[L.length - 1][0] !== w) L.push([w, performance.now() - t0]); if (performance.now() - t0 < ms) setTimeout(f, 10); else ok(L); })(); }), ms);
  return { p, errs, heard, shot: async (n) => { if (process.env.SHOT) { await p.evaluate(() => document.querySelector("#pp-cv").scrollIntoView({ block: "center" })); await p.waitForTimeout(150); await p.screenshot({ path: process.env.SHOT + n + ".png" }); } } };
}
const ready = (p, n = 1) => p.waitForFunction((n) => new RegExp("Cover " + n).test(document.getElementById("sg-now").textContent) && PMTEST.ca().CA.ph && document.querySelector("#ca-sum"), n, { timeout: 20000 });
test("the chart comes first, one tab at a time, and nothing got lost", async () => {
  const { p, errs } = await open(mine); await ready(p); const vis = () => p.$$eval(".cp-tab", (T) => T.filter((t) => t.offsetHeight).map((t) => t.id)), see = (s) => p.isVisible(s);
  assert.deepStrictEqual(await vis(), ["cpt-listen"]); assert.ok(!(await see("#card")) && !(await see("#rc-cp1")) && !(await see("#trace-card")), "files and the live tuner are out of the way"); for (const s of ["#cp-canvas", "#cp-play", "#ca-map", "#cp-speed", "#cp-v1", "#cp-v2", "#cn-box [data-cn-v]"]) assert.ok(await see(s), s);
  const top = async (s) => (await p.$eval(s, (e) => e.getBoundingClientRect().top)); assert.ok((await top("#cp-canvas")) < 300, "right at the top after loading"); await p.click("#cptb-setup"); await p.evaluate(() => scrollBy(0, 700)); await p.waitForTimeout(200); assert.ok((await top("#cp-top")) >= 0 && (await top("#cp-top")) < 5, "stays while scrolling");
  for (const [t, L] of [["fix", ["#pp-go", "#cp-coachgo", "#cp-bad", "#cp-f-marks", "#cp-match"]], ["results", ["#sg-now", "#ca-sum", "#ca-notes", "#ca-drift", "#ca-takes", "#cp-f-stats2", "#cp-pw"]], ["setup", ["#cp-tol", "#cp-oct", "#cp-warp", "#cp-off", "#cp-auto", "#cpg-gw", "#cp-shot", "#vr-cmp"]]]) { await p.click("#cptb-" + t); assert.deepStrictEqual(await vis(), ["cpt-" + t]); for (const s of L) assert.ok(await see(s), s); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), t); }
  await p.press("#cptb-setup", "ArrowRight"); assert.deepStrictEqual(await vis(), ["cpt-listen"]); await p.click("#cp-f-files > summary"); assert.ok(await see("#rc-cp1")); await p.evaluate(() => document.querySelector('button[data-mode="key"]').click()); assert.ok((await see("#card")) && (await see("#trace-card")), "the tuner is back on other pages"); assert.deepStrictEqual(errs, []);
});
test("the numbers are right, and tapping a note plays the ones that were off", async () => {
  const { p, errs, shot } = await open(mine); await ready(p); await p.click("#cptb-results"); assert.match(await p.textContent("#ca-sum"), /Out of 23 notes, 14 were in tune, 6 were the right note but a little off, 2 were a different note, and 1 was left out/); assert.match(await p.textContent("#ca-sum"), /trickiest note is F4: in tune 1 of 3/);
  const F = await p.$("#ca-notes .ca-row:has(b:text-is('F4'))"); assert.match(await F.textContent(), /1 of 3/); await F.click(); await p.waitForFunction(() => PMTEST.pp().PP.P); assert.ok(await p.isVisible("#pp-cv")); assert.match(await p.textContent("#pp-box"), /2 differences on F4/); assert.match(await p.textContent("#pp-why"), /Probably why: .+Try this: /);
  assert.match(await p.textContent("#ca-takes"), /load it as your cover/); await p.setInputFiles("#cp-f2", clean); await ready(p, 2); await p.waitForFunction(() => /22 were in tune|23 were in tune|24 were in tune/.test(document.getElementById("ca-sum").textContent)); assert.match(await p.textContent("#ca-takes"), /Pitch.*▲ \+/); assert.strictEqual(await p.evaluate(() => PMTEST.pp().PP.L), null, "the last cover's list is gone"); assert.deepStrictEqual(errs, []);
});
test("the song map: a tap loops that line and says how it went", async () => {
  const { p, errs } = await open(mine); await ready(p); const Q = await p.evaluate(() => PMTEST.ca().CA.ph.map((q) => [q.a, q.b, q.r])); assert.strictEqual(Q.length, 4); assert.ok(Q[0][2] > 0.95 && Q[3][2] < 0.6, JSON.stringify(Q)); const B = await (await p.$("#ca-map")).boundingBox(), D = await p.evaluate(() => PMTEST.ca().CP.ta.length * PMTEST.ca().CP.hop);
  await p.mouse.click(B.x + B.width * (Q[2][0] + 1) / D, B.y + 20); await p.waitForFunction(() => PMTEST.ca().CP.playing); assert.match(await p.textContent("#ca-mapt"), /^Line 3 of 4, 0:07: \d of 6 notes in tune.*2 wrong or left out/); const l = await p.evaluate(() => PMTEST.ca().CP.loop); assert.ok(l.a < Q[2][0] && l.b > Q[2][1] && l.b < Q[3][0]); await p.focus("#ca-map"); await p.keyboard.press("ArrowRight"); assert.match(await p.textContent("#ca-mapt"), /^Line 4 of 4/); await p.click("#cp-play"); assert.deepStrictEqual(errs, []);
});
test("where in the note, and why: slides, sinking ends, jumps and staying put", async () => {
  const { p, errs } = await open(mine); await ready(p); const R = await p.evaluate(() => {
    const { CA, CP, ppWhy, caRun } = PMTEST.ca(), out = [], mk = (f) => { CP.ta = []; CP.tb = []; CP.warp = null; CP.lag = 0; CP.key = 0; for (let i = 0; i < 1200; i++) { const n = Math.floor(i / 60), k = (i % 60) / 60, on = i % 60 < 50, m = 60 + [0, 2, 4, 5, 7][n % 5]; CP.ta.push(on ? m : null); CP.tb.push(on ? m + f(k) : null); } CP.hop = 0.01; PMTEST.pp().PP.W = null; caRun(); return document.getElementById("ca-drift").textContent; };
    out.push(mk((k) => (k < 0.25 ? -0.4 : 0)), mk((k) => (k > 0.6 ? -0.4 : 0)), mk(() => 0)); const b = { len: 0.4, md: 0, last: false }; CA.hi = 90;
    out.push(ppWhy({ ...b, kind: "note", want: 65, got: 60, pv: 60, nx: 64 })[0], ppWhy({ ...b, kind: "note", want: 72, got: 70, pv: 60, nx: 64 })[0], ppWhy({ ...b, kind: "note", want: 60, got: 59, pv: 67, nx: 64 })[0], ppWhy({ ...b, kind: "note", want: 60, got: 62, pv: null, nx: 64 })[0], ppWhy({ ...b, kind: "flat", want: 60, pv: 62, nx: null, last: true })[0], ppWhy({ ...b, kind: "miss", want: 60, pv: 62, nx: 64, len: 0.12 })[0]); return out; });
  [/slide up into notes/, /sink at the end/, /steady from start to end/, /stayed on the note before it \(C4\) instead of moving up 5 half steps/, /big jump up \(12 half steps\), and you landed 2 half steps short/, /big jump down \(7 half steps\), and you went 1 half step too far/, /first note of the line/, /air runs low/, /goes by fast/].forEach((x, i) => assert.match(R[i], x)); assert.deepStrictEqual(errs, []);
});
