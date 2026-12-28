/* Vibrato and the marks in Compare: a singer with vibrato, and a cover that holds the notes straight, or waves too. Being in tune is what counts. */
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
const orig = wavFile("Wave Song (vocals)", sing(LONG, { vib: 0.75 }).y), flat = wavFile("held straight", sing(LONG, { fs: 1.06, vib: 0 }).y), wave = wavFile("waving too", sing(LONG, { fs: 1.06, vib: 0.6, vr: 6 }).y), spk = wavFile("with breaths", specks(sing(LONG, { fs: 1.06, vib: 0 }).y)), off = wavFile("off notes", sing(LONG.map((w, i) => ({ ...w, e: i % 2 ? 0.45 : -0.45 })), { fs: 1.06, vib: 0 }).y);
/* breaths (hiss) and tiny voiced specks between the lines: a click of the voice before a breath, a little grunt */
function specks(x) { const y = Float32Array.from(x), g = []; let q = 0; for (let i = 0; i < x.length; i++) { if (Math.abs(x[i]) < 0.002) q++; else { if (q > 0.35 * sr) g.push([i - q, i]); q = 0; } } g.forEach(([a, b], k) => { for (let i = a + 0.03 * sr | 0; i < b - 0.05 * sr; i++) y[i] += rnd() * 0.02; [0.12, 0.27].forEach((o, m) => { const f = [190, 330, 520, 260][(k + m) % 4], n = 0.07 * sr | 0, s = a + o * sr | 0; if (s + n > b - 0.05 * sr) return; for (let i = 0; i < n; i++) { const h = Math.sin(Math.PI * i / n), p = 2 * Math.PI * f * i / sr; y[s + i] += h * 0.09 * (Math.sin(p) + 0.6 * Math.sin(2 * p) + 0.4 * Math.sin(3 * p)); } }); }); return y; }
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });




const marks = async (o, f, n) => { await o.load("#cp-f2", f); await o.now("Cover " + n); await o.p.waitForTimeout(500); await o.p.evaluate(() => document.querySelector("#cp-coachgo").click()); await o.p.waitForFunction(() => PMTEST.vf().PGC.S, null, { timeout: 40000 }); return o.p.evaluate(() => { const X = PMTEST.vf(), S = X.PGC.S, C = X.CP, sg = Object.values(PMTEST.vf().SGC.d)[0].c.slice(-1)[0]; const runs = (T) => { const L = []; let a = -1; for (let i = 0; i <= T.length; i++) { if (T[i] != null && a < 0) a = i; if (T[i] == null && a >= 0) { L.push(i - a); a = -1; } } return L.filter((n) => n < 14).length; }; return { short: runs(C.tb), extra: C.pairs[7][1], score: sg.s, match: C.pairs[0][1], avg: C.pairs[1][1], rough: !!S.rough, L: S.L.map((l) => [l.sc, X.pgBase(l), l.why.map((w) => w[0]).join("+")]) }; }); };

const wrong = wavFile("wrong notes", sing(LONG.map((w, i) => ({ ...w, m: w.m + (i % 3 === 0 ? 2 : 0) })), { fs: 1.06, vib: 0 }).y);
test("a straight note isn't marked wrong for the singer's vibrato", async () => {
  const o = await open(), { p, shot, errs } = o; await o.load("#cp-f1", orig); await wait(p, "cp-msg", /Original ready/); const M = {}; let n = 0; for (const [k, f] of [["flat", flat], ["wave", wave], ["wrong", wrong], ["spk", spk]]) { M[k] = await marks(o, f, ++n); if (k === "flat") { M.vib = await p.evaluate(() => PMTEST.vf().PGC.S.L.map(PMTEST.vf().pgVib)); assert.match(await p.textContent("#pg-vib"), /doesn't change your score/); await p.evaluate(() => document.querySelector("#pg-vib").scrollIntoView({ block: "center" })); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "vibline.png" }); } if (k === "wave") M.vib2 = await p.evaluate(() => PMTEST.vf().PGC.S.L.map(PMTEST.vf().pgVib)); }
  const pc = (x) => parseInt(x.match), S = JSON.stringify(M); assert.ok(pc(M.flat) >= 88 && pc(M.wave) >= 88, S); assert.ok(M.flat.L.every((l) => l[1] >= 85) && M.wave.L.every((l) => l[1] >= 85), S); assert.ok(pc(M.wrong) < 80 && M.wrong.score <= M.flat.score - 6 && M.wrong.L.every((l) => /note/.test(l[2]) && l[1] < 82), "wrong notes still count: " + S);
  /* vibrato on its own: counted, straight against waving */
  const add = (L, k) => L.reduce((a, x) => a + x[k], 0); assert.ok(add(M.vib, "n") >= 5 && add(M.vib, "ok") === 0, S); assert.ok(add(M.vib2, "ok") >= add(M.vib2, "n") - 1 && add(M.vib2, "ok") >= 4, S);
  /* breaths and specks: gone, the score as without them, and they can be shown again */
  assert.strictEqual(M.spk.short, M.flat.short, S); assert.ok(Math.abs(M.spk.score - M.flat.score) <= 1 && Math.abs(pc(M.spk) - pc(M.flat)) <= 2, S); assert.match(await p.textContent("#cp-bits-n"), /breaths and tiny bits left out/); await shot("#cp-main", "bits"); await p.click("#cp-bits-b"); assert.match(await p.textContent("#cp-bits-n"), /shown and counted/); assert.ok(await p.evaluate(() => { const C = PMTEST.vf().CP; return C.tb === C.rb && !document.getElementById("cp-bits").checked; })); await p.click("#cp-bits-b"); assert.ok(await p.evaluate(() => PMTEST.vf().CP.tb !== PMTEST.vf().CP.rb)); assert.deepStrictEqual(errs, []);
});
test("the two helpers: what's averaged, what's left out, and what stays", async () => {
  const { p } = await open(); const r = await p.evaluate(() => {
    const { cpMid, cpTidy, pgVibTry, CP } = PMTEST.vf(), h = CP.hop = 0.01, seg = (d, f) => Array.from({ length: Math.round(d / h) }, (_, i) => f(i * h)), gap = (d) => seg(d, () => null), hold = (m) => () => m, mx = (L) => Math.max(...L.map(Math.abs));
    const w = cpMid([].concat(gap(0.3), seg(1.5, (t) => 60 + 0.8 * Math.sin(2 * Math.PI * 5.5 * t)), gap(0.3))).slice(30, 180), slow = cpMid([].concat(gap(0.3), seg(1.5, (t) => 60 + 0.4 * Math.sin(2 * Math.PI * 1.2 * t)), gap(0.3))).slice(30, 180), run = [60, 62, 64, 65, 67].flatMap((m) => seg(0.12, hold(m))), same = cpMid(run);
    const L = [].concat(seg(1, hold(60)), gap(0.4), seg(0.08, hold(70)), gap(0.4), seg(0.8, hold(62)), gap(0.04), seg(0.09, hold(64)), gap(0.05), seg(0.6, hold(62)), gap(0.3), seg(0.25, (t) => 60 + 3 * Math.sin(t * 90)), gap(0.3), seg(0.2, hold(65)), gap(0.3)), T = cpTidy(L, h);
    return { wave: mx(w.map((x) => x - 60)), slow: mx(slow.map((x) => x - 60)), run: mx(same.map((x, i) => x - run[i])), n: T.n, speck: T.t[144], quick: T.t[276], breath: T.t.slice(378, 398).some((x) => x != null), short: T.t[440], raw: L.length === T.t.length, tr: pgVibTry(seg(1.2, (t) => [t, 60 + 0.5 * Math.sin(2 * Math.PI * 5.5 * t)])) };
  }); const S = JSON.stringify(r); assert.ok(r.wave < 0.2, S); assert.ok(r.slow > 0.3, "a note that really wanders still shows: " + S); assert.ok(r.run < 0.35, S); assert.strictEqual(r.speck, null, S); assert.strictEqual(r.quick, 64, S); assert.strictEqual(r.breath, false, S); assert.strictEqual(r.short, 65, S); assert.strictEqual(r.n, 2, S); assert.deepStrictEqual(r.tr, { n: 1, ok: 1 }, S);
});
