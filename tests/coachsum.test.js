/* Compare: backing voices that pull the pitch line away, one score everywhere, and the coach's summary of a cover (kept in its notes). */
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
/* the lead with a louder backing singer who pops up for a moment on every long note; and a line with real quick notes up and back */
function backed(W, o) { const L = sing(W, o), y = Float32Array.from(L.y); W.forEach((w, i) => { if (w.d < 0.9) return; const b = sing([{ v: "o", m: w.m + (i % 2 ? 4 : -5), d: 0.26 }], { fs: 0.9, vib: 0 }).y, a = Math.round((L.on[i] + 0.35) * sr); for (let k = 0; k < 0.26 * sr; k++) y[a + k] = y[a + k] * 0.8 + b[k] * 2.2; }); return y; }
const QUICK = []; [60, 64, 62, 65, 60, 67].forEach((m, i) => QUICK.push({ v: "a", m, d: 0.6, gap: i % 2 ? 0 : 0.6 }, { v: "e", m: m + (i % 2 ? 4 : 5), d: 0.2 }, { v: "a", m, d: 0.6 }));
const orig = wavFile("Backed Song (vocals)", backed(LONG, { vib: 0.4 })), plain = wavFile("Backed Song no backing", sing(LONG, { vib: 0.4 }).y), quick = wavFile("Quick Song (vocals)", sing(QUICK, { vib: 0.2 }).y);
const mine = wavFile("my take", sing(LONG.map((w, i) => ({ ...w, e: i % 5 === 1 ? -0.45 : 0.05, m: w.m + (i % 9 === 4 ? 2 : 0) })), { fs: 1.06, vib: 0 }).y), better = wavFile("my next take", sing(LONG.map((w, i) => ({ ...w, e: i % 9 === 4 ? -0.4 : 0.05 })), { fs: 1.06, vib: 0 }).y);
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });





const line = (p, k) => p.evaluate((q) => { const C = PMTEST.vf().CP, R = C["r" + q], T = C["t" + q]; return { h: C["d" + q].h, n: R.length, raw: R.map((v) => v == null ? null : +v.toFixed(2)), fix: T.map((v) => v == null ? null : +v.toFixed(2)), hop: C.hop }; }, k);

test("a backing voice that pops up doesn't pull the line away, and real quick notes stay", async () => {
  const o = await open(), { p, errs } = o, at = LONG.reduce((a, w) => { a.t += w.gap || 0; if (w.d >= 0.9) a.L.push([a.t + 0.48, w.m]); a.t += w.d; return a; }, { t: 0, L: [] }).L, far = (r, k) => at.filter(([t, m]) => { const v = r[k][Math.round(t / r.hop)]; return v == null || Math.abs(v - m) > 1; }).length;
  await o.load("#cp-f1", orig); await wait(p, "cp-msg", /Original ready/); const r = await line(p, "a"); assert.ok(far(r, "raw") >= 5, "the backing voice does pull the raw line: " + far(r, "raw")); assert.ok(far(r, "fix") <= 1 && r.h >= 5, "put back on the lead: " + far(r, "fix") + " " + r.h);
  await o.load("#cp-f2", mine); await o.now("Cover 1"); assert.match(await p.textContent("#cp-bits-n"), /\d+ jumps to a backing voice put back on the lead/); await p.click("#cp-bits-b"); assert.match(await p.textContent("#cp-bits-n"), /backing voice shown and counted/); await p.click("#cp-bits-b");
  await p.evaluate(() => { document.getElementById("cp-msg").textContent = ""; }); await o.load("#cp-f1", quick); await p.waitForFunction(() => /quick/i.test(PMTEST.vf().CP.a.name) && PMTEST.vf().CP.da.of === PMTEST.vf().CP.ra, null, { timeout: 40000 }); const q = await line(p, "a"); assert.strictEqual(q.h, 0); assert.ok(q.raw.some((v) => v > 70.5) && q.fix.filter((v) => v > 70.5).length === q.raw.filter((v) => v > 70.5).length, "quick notes kept"); assert.deepStrictEqual(errs, []);
});
test("one score everywhere, a summary with charts and tips, and the coach remembers it", async () => {
  const o = await open(), { p, shot, errs } = o; await o.load("#cp-f1", plain); await wait(p, "cp-msg", /Original ready/); await o.load("#cp-f2", mine); await o.now("Cover 1"); await p.click("#cptb-fix"); await p.waitForSelector("#cvs-kept");
  const see = () => p.evaluate(() => { const X = PMTEST.vf(), C = Object.values(X.SGC.d)[0], x = C.c[C.c.length - 1]; return { s: x.s, cs: x.cs, box: +document.querySelector("#cvs-box .sco-n b").textContent, card: +document.querySelector("#sg-now .sco-n b").textContent, tips: document.querySelectorAll("#cvs-tips button").length, bars: document.querySelectorAll("#cvs-miss .lvb").length, flow: document.querySelectorAll("#cvs-flow button").length, tell: X.cvsTell(), wide: document.documentElement.scrollWidth - innerWidth }; });
  let v = await see(); const S = JSON.stringify(v); assert.strictEqual(v.box, v.s, S); assert.strictEqual(v.card, v.s, S); assert.ok(v.cs && v.cs.say.length >= 2 && v.cs.tips.length >= 1 && v.bars === 4 && v.flow >= 3 && v.tips >= 1 && v.wide <= 0, S); assert.strictEqual(v.cs.w.reduce((a, b) => a + b, 0) + v.cs.ok, v.cs.n, S); await shot("#cvs-box", "sum");
  await p.click("#cp-coachgo"); await p.waitForFunction(() => PMTEST.vf().PGC.S, null, { timeout: 40000 }); assert.strictEqual(+(await p.textContent("#cp-coach .sco-n b")), v.s, "the coach box shows the cover's score");
  await o.load("#cp-f2", better); await o.now("Cover 2"); await p.waitForSelector("#cvs-takes"); const w = await see(); assert.ok(w.s > v.s, w.s + " " + v.s); assert.strictEqual(w.box, w.s); assert.match(w.cs.say.join(" "), /up from Cover 1/); assert.match(w.tell[0], new RegExp(v.s + " → " + w.s + " out of 100.*My tips:")); await shot("#cvs-box", "sum2");
  /* in the report the coach reads, and still there after opening the app again */
  assert.match(await p.evaluate(() => PMTEST.vf().coReport()), /My covers[^\n]*\n.*out of 100.*My tips/); await p.reload(); assert.match((await p.evaluate(() => PMTEST.vf().cvsTell()))[0], /My tips/); assert.deepStrictEqual(errs, []);
});

test("timing doesn't depend on where the files start, and really late lines still count", async () => {
  const o = await open(), { p, errs } = o, late = wavFile("late lines", sing(LONG.map((w, i) => { const e = w.gap ? [0.3, -0.25, 0.35, -0.3][(i / 6) | 0] : 0; return { ...w, gap: w.gap ? w.gap + e : 0, d: i % 6 === 5 ? w.d - [0.3, -0.25, 0.35, 0][(i / 6) | 0] : w.d }; }), { fs: 1.06, vib: 0.2 }).y);
  await o.load("#cp-f1", plain); await wait(p, "cp-msg", /Original ready/); await o.load("#cp-f2", better); await o.now("Cover 1");
  const at = () => p.evaluate(() => { const X = PMTEST.vf(), C = X.CP, l = C.lag, R = [-0.4, -0.2, 0, 0.2, 0.4].map((d) => { C.lag = l + d; const r = X.sgcScore(); return [r.parts.timing, r.score]; }); C.lag = l; const A = C.ta, B = C.tb, big = (T) => [].concat(...Array(12).fill(T)); C.ta = big(A); C.tb = big(B); const t0 = performance.now(); X.sgcScore(); const ms = performance.now() - t0, sec = C.ta.length * C.hop; C.ta = A; C.tb = B; return { R, ms: Math.round(ms), sec: Math.round(sec) }; });
  const a = await at(); console.log("a " + a.sec + " s song scored in " + a.ms + " ms"); assert.ok(a.R.every((r) => r[0] >= 95 && Math.abs(r[1] - a.R[2][1]) <= 2), JSON.stringify(a)); assert.ok(a.ms < 2500, a.ms + " ms");
  await o.load("#cp-f2", late); await o.now("Cover 2"); const b = await at(); assert.ok(b.R[2][0] <= a.R[2][0] - 12, JSON.stringify(b)); assert.deepStrictEqual(errs, []);
  /* a take from before is flagged, not compared as if it were the same */
  assert.strictEqual(await p.$("#sg-oldv"), null); await p.evaluate(() => { delete Object.values(PMTEST.vf().SGC.d)[0].c[0].v; }); await p.evaluate(() => { document.getElementById("cp-key-u").click(); document.getElementById("cp-key-d").click(); }); await p.waitForSelector("#sg-oldv", { state: "attached" });
});
