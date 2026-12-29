/* Scoring: my own version isn't judged, echo isn't lateness, and Why this score. */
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
      const t = i / sr; ph = (ph + 440 * 2 ** ((w.m + (w.e || 0) + (o.tr || 0) + (o.vib == null ? 0.25 : o.vib) * Math.sin(2 * Math.PI * (o.vr || 5.5) * t) * Math.min(1, t * 4) - 69) / 12) / sr) % 1;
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
  const f = path.join(os.tmpdir(), process.pid + "x-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
const LONG = WORDS.map((w, i) => ({ ...w, d: i % 6 === 5 ? 1.4 : i % 3 === 2 ? 0.95 : 0.4 }));
const orig = wavFile("Why Song (vocals)", sing(LONG, { vib: 0.4 }).y), O = sing(LONG, { vib: 0.4 }).on, a0 = O[6] - 0.2, a1 = O[11] + LONG[11].d + 0.2;
/* the second line sung with other notes; the same take with that line sung right; and one with a late last line too */
const take = (f) => LONG.map((w, i) => ({ ...w, e: 0.12, ...(f(w, i) || {}) })), changed = wavFile("changed", sing(take((w, i) => (i >= 6 && i < 12 ? { m: w.m + (i % 2 ? 3 : -2) } : null)), { fs: 1.06, vib: 0.2 }).y), fixed = wavFile("fixed", sing(take(() => null), { fs: 1.06, vib: 0.2 }).y);
const mixed = wavFile("mixed", sing(take((w, i) => (i >= 6 && i < 12 ? { m: w.m + (i % 2 ? 3 : -2) } : i >= 12 && i < 18 ? { e: -0.4 } : i === 18 ? { gap: w.gap + 0.35 } : null)), { fs: 1.06, vib: 0.2 }).y);
const fixed2 = wavFile("mixed, line two right", sing(take((w, i) => (i >= 12 && i < 18 ? { e: -0.4 } : i === 18 ? { gap: w.gap + 0.35 } : null)), { fs: 1.06, vib: 0.2 }).y);
/* echo and quick turns, on time; and really loose timing with the same echo */
const messy = (W) => { const T = []; W.forEach((w, i) => { if (w.d >= 0.4 && i % 3 === 1) T.push({ ...w, d: w.d * 0.45 }, { ...w, m: w.m + (i % 2 ? 1 : 2), d: 0.09, gap: 0, c: "" }, { ...w, d: w.d * 0.55 - 0.09, gap: 0, c: "" }); else T.push(w); }); const y = sing(T, { fs: 1.06, vib: 0.3 }).y, d = Math.round(0.11 * sr); for (let i = d; i < y.length; i++) y[i] += 0.5 * y[i - d]; return y; };
const echo = wavFile("echo", messy(LONG)), sloppy = wavFile("sloppy", messy(LONG.map((w, i) => ({ ...w, d: w.d * (1 + E[(i * 3 + 4) % 8]) }))));
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });






const cover = async (o, f, n) => { await o.load("#cp-f2", f); await o.now("Cover " + n); await o.p.waitForSelector("#cvs-kept", { state: "attached" }); await o.p.waitForTimeout(150); }, card = (p) => p.evaluate(() => Object.values(PMTEST.vf().SGC.d)[0]);
const start = async (f, v) => { const o = await open(v); await o.load("#cp-f1", orig); await wait(o.p, "cp-msg", /Original ready/); await cover(o, f, 1); return o; };
test("a part marked as my own version doesn't lower the score, and scores from before the mark can be updated", async () => {
  const o = await start(changed), { p, errs } = o, s0 = (await card(p)).c[0].s; await cover(o, fixed, 2); const C = await card(p); assert.ok(s0 < 80 && C.c[1].s >= 90, JSON.stringify(C.c.map((x) => x.s)));
  await p.evaluate(([a, b]) => { const X = PMTEST.vf(), C = Object.values(X.SGC.d)[0]; PMTEST.ca().CO.own[C.o] = [{ a, b }]; document.getElementById("cp-key-u").click(); document.getElementById("cp-key-d").click(); }, [a0, a1]); await p.waitForFunction(() => Object.values(PMTEST.vf().SGC.d)[0].c[1].m); await p.waitForSelector("#sg-oldv", { state: "attached" });
  await p.evaluate(() => { document.getElementById("cp-f-files").open = true; document.getElementById("sg-box").open = true; }); await p.click("#rsc-go"); await p.waitForFunction(() => /Updated 1 score/.test(document.getElementById("rsc-box").textContent), null, { timeout: 30000 }); const c = (await card(p)).c; assert.ok(c[0].s >= 90, s0 + " to " + c[0].s); assert.ok(Math.abs(c[0].s - c[1].s) <= 3); assert.strictEqual(await p.$("#rsc-go"), null); assert.deepStrictEqual(errs, []);
});
test("echo and quick turns aren't late, loose timing still is", async () => {
  const o = await start(echo), { p, errs } = o, a = (await card(p)).c[0].p.timing; await cover(o, sloppy, 2); const b = (await card(p)).c[1].p.timing; console.log("a timing: echo " + a + ", loose " + b); assert.ok(a >= 92, "echo " + a); assert.ok(b <= a - 25, "loose " + b); assert.deepStrictEqual(errs, []);
});
for (const [name, v] of [["phone", {}], ["tablet", { viewport: { width: 890, height: 534 } }]]) test("why this score: the right line, in points that turn out true (" + name + ")", async () => {
  const o = await start(mixed, v), { p, errs } = o; await p.click("#cptb-results"); const s = (await card(p)).c[0].s; await p.click("#sg-now .sco"); await p.waitForSelector(".why-row"); const Y = await p.evaluate(() => { const R = PMTEST.vf().WHY.R; return { s: R.s, all: R.all, lost: R.lost, T: R.T.map((o) => [o.q.a, o.q.b, o.v, o.why]) }; });
  assert.strictEqual(Y.s, s); assert.ok(Math.abs(Y.lost.reduce((a, x) => a + x[1], 0) - (100 - s)) < 1, "the lost points add up: " + JSON.stringify(Y)); assert.ok(Y.T[0][0] > a0 - 0.3 && Y.T[0][1] < a1 + 0.3 && /different note/.test(Y.T[0][3]), JSON.stringify(Y.T)); assert.ok(Y.T.some((x) => /low/.test(x[3])), JSON.stringify(Y.T)); assert.ok(Y.all > s + 10 && Y.all <= 100);
  if (process.env.SHOT) { await (await p.$("#why-box")).screenshot({ path: process.env.SHOT + "why-" + name + ".png", style: "#cp-top, #bar, .fab, body > * { position: static !important }" }); }
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.click(".why-row"); assert.ok(await p.evaluate((a) => Math.abs(PMTEST.vf().CP.loop.a - a) < 1, Y.T[0][0]));
  /* now really sing that line right: the score goes up by what it said */
  if (name === "phone") { await p.evaluate(() => document.getElementById("cptb-results").click()); await cover(o, fixed2, 2); const s2 = (await card(p)).c[1].s, line = Y.T.filter((x) => x[0] > a0 - 0.3 && x[1] < a1 + 0.3).reduce((a, x) => a + x[2], 0); console.log("a said +" + line.toFixed(1) + ", got +" + (s2 - s)); assert.ok(Math.abs(s2 - s - line) <= 4, "said " + line + ", got " + (s2 - s)); await p.waitForFunction((n) => PMTEST.vf().WHY.R && PMTEST.vf().WHY.R.s === n, s2); }
  assert.deepStrictEqual(errs, []);
});
