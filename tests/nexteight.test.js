/* Talked lines, sliding off key, misheard notes, slowing down bit by bit, habits across songs, redoing a line while recording, clear words, and progress clips. */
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
      const t = i / sr; ph = (ph + 440 * 2 ** ((w.m + (w.e || 0) + (w.sl || 0) * (t / w.d - 0.5) + (o.tr || 0) + (o.vib == null ? 0.25 : o.vib) * Math.sin(2 * Math.PI * (o.vr || 5.5) * t) * Math.min(1, t * 4) - 69) / 12) / sr) % 1;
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
const O = sing(LONG, { vib: 0.4 }), orig = wavFile("Nine Song (vocals)", O.y), a0 = O.on[6], a1 = O.on[11] + LONG[11].d;
const take = (f) => LONG.map((w, i) => ({ ...w, e: 0.12, ...(f(w, i) || {}) })), V = { fs: 1.06, vib: 0.2 };
const good = sing(take(() => null), V).y, bad = sing(take((w, i) => (i >= 6 && i < 12 ? { m: w.m + (i % 2 ? 3 : -2) } : null)), V).y, changed = wavFile("changed", bad), fixed = wavFile("fixed", good);
const two = LONG.concat(LONG.map((w) => ({ ...w }))), three = two.concat(LONG.map((w) => ({ ...w }))), song2 = wavFile("Two Song (vocals)", sing(two, { vib: 0.4 }).y), O3 = sing(three, { vib: 0.4 }), song3 = wavFile("Three Song (vocals)", O3.y);
const own = (L, f) => L.map((w, i) => ({ ...w, e: 0.05, ...(f ? f(w, i) : {}) }));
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
const start = async (a, f, v) => { const o = await open(v); await o.load("#cp-f1", a); await wait(o.p, "cp-msg", /Original ready/); await cover(o, f, 1); return o; };
/* a pretend microphone, on the app's own clock */
const mic = (p) => p.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { const ac = PMTEST.cn().ac(); window.MICD = window.MICD || ac.createMediaStreamDestination(); return MICD.stream.clone(); }; });
const go = (o, sel) => o.p.evaluate((s) => { const e = document.querySelector(s); e.closest("details") && (e.closest("details").open = true); }, sel), idle = (o) => o.p.waitForFunction(() => { const c = PMTEST.nw().CA; return c.ph && c.tb === PMTEST.vf().CP.tb; }), x0 = async (o, i) => (await card(o.p)).c[i || 0];


const long = [0, 1, 2].flatMap((k) => LONG.map((w) => ({ ...w, m: w.m + [0, 2, -1][k] }))), box = (p, id) => p.evaluate((i) => { const d = document.querySelector(i); d.open = true; d.scrollIntoView(); }, id);
const SIZE = [["phone", {}], ["tablet", { viewport: { width: 890, height: 534 }, deviceScaleFactor: 1.5 }]], wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("pm.coach") || "{}"));

/* the app's own scoring, run on made-up pitch lines */
const { HTML } = require("./helpers/app"), src = fs.readFileSync(HTML, "utf8"), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b)), h = 0.02;
const X = new Function("var CP={};function clamp(x,a,b){return Math.max(a,Math.min(b,x));}function median(a){a=a.slice().sort((x,y)=>x-y);return a[a.length>>1];}" + cut("  function scoCurve(", "  /* runs vcCore, or ptCore") + cut("  function sgcFit(", "  function sgcHow(") + cut("  function tlkFind(", "  function tlkOn(") + ";return {sgcCalc,tlkFind};")();
const rng = (q) => { const r = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 4294967296; }; r.g = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r()); return r; };
function tune(R, lo, hi) { const S = [0, 2, 4, 5, 7, 9, 11, 12], N = []; let t = 0.8, k = 3, p = 0; while (t < 80) { for (let i = 0; i < Math.max(4, Math.round(6 / (lo + hi))); i++) { let st; do st = Math.floor(R() * 5) - 2; while (!st); k = Math.max(0, Math.min(7, k + st)); const d = lo + (hi - lo) * R(); N.push({ m: 57 + S[k], a: t, b: t + d, p }); t += d; } p++; t += 0.45; } return N; }
function voice(N, R, on, cents) { const O = new Array(Math.ceil((N[N.length - 1].b + 1) / h)).fill(null), M = N.map((n) => ({ m: n.m + R.g() * cents / 100, a: n.a + R.g() * on, b: n.b, p: n.p })); M.forEach((n, i) => { const w = M[i + 1]; if (w && w.p === n.p) n.b = w.a; }); let y = null, last = -1; for (let i = 0; i < O.length; i++) { const n = M.find((q) => i * h >= q.a && i * h < q.b); if (!n) { y = null; continue; } if (y == null || last !== n.p) y = n.m; last = n.p; y += (n.m - y) * 0.45; O[i] = y + R.g() * 0.02; } return O; }
const KINDS = { quick: [0.12, 0.22], medium: [0.22, 0.4], long: [0.4, 0.9] }, pair = (k, q) => { const N = tune(rng(q * 31 + 7), ...KINDS[k]); return [voice(N, rng(q + 90), 0, 5), voice(N, rng(q + 500), 0.03, 15), N]; }, calc = (A, B) => X.sgcCalc(A, B, h, 0, 0);

test("moments the app misheard don't cost points, real wrong notes still do", () => {
  for (const k of Object.keys(KINDS)) for (const d of [7, -12, 19]) { const [A, B, N] = pair(k, 1), good = calc(A, B).score, R = rng(5), O = B.slice(); for (let i = 20; i < O.length - 20; i++) if (R() < 0.006) { for (let j = i; j < i + 8; j++) if (O[j] != null) O[j] += d; i += 30; } const v = calc(A, O).score; assert.ok(v >= good - 3, k + " " + d + ": " + v + ", was " + good); const W = voice(N.map((n) => (R() < 0.15 ? { ...n, m: n.m + 5 } : n)), rng(501), 0.03, 15); assert.ok(calc(A, W).score < good - 5, k + " wrong notes " + calc(A, W).score + ", was " + good); }
});
test("slowing down little by little keeps its timing, loose lines still cost some", () => {
  for (const k of Object.keys(KINDS)) { const [A, B, N] = pair(k, 1), d = B.length * h, good = calc(A, B), S = Array.from({ length: Math.round(B.length * 1.03) }, (_, i) => { const t = i * h; return B[Math.round((t - 0.02 * t * t / d) / h)] ?? null; }), R = calc(A, S); assert.ok(R.bend && !R.brk && R.parts.timing >= 95 && R.score >= good.score - 2, k + " " + JSON.stringify([R.score, R.parts, R.bend, good.score])); assert.ok(!good.bend);
    const r = rng(9), L = Array(B.length + 100).fill(null), P = []; N.forEach((n) => { (P[n.p] = P[n.p] || { a: n.a }).b = n.b; }); P.forEach((q) => { const z = Math.round((r() * 2 - 1) * 0.4 / h); for (let i = Math.round(q.a / h) - 3; i < q.b / h + 3; i++) if (B[i] != null && i + z >= 0) L[i + z] = B[i]; }); assert.ok(calc(A, L).parts.timing < 80, k + " loose " + calc(A, L).parts.timing); }
});
test("talked lines are told from sung ones, vibrato included", () => {
  let hit = 0, all = 0; for (const k of ["medium", "long"]) for (const q of [1, 2, 3]) { const [A, , N] = pair(k, q), vib = A.map((v, i) => (v == null ? v : v + 0.5 * Math.sin(i * h * 34))); assert.deepStrictEqual([X.tlkFind(A, h).length, X.tlkFind(vib, h).length], [0, 0], k); const R = rng(q), P = []; N.forEach((n) => { (P[n.p] = P[n.p] || { a: n.a }).b = n.b; }); const T = A.slice(), K = P.filter((_, i) => i % 5 === 2); K.forEach((z) => { let i = Math.round(z.a / h); const e = Math.round(z.b / h); while (i < e) { const n = Math.round((0.12 + R() * 0.14) / h), a = 54 + R.g() * 1.5, b = a + (R() < 0.5 ? -1 : 1) * (1.5 + R() * 2); for (let j = 0; j < n && i < e; j++, i++) T[i] = a + (b - a) * j / n; } }); const F = X.tlkFind(T, h); all += K.length; hit += K.filter((z) => F.some((f) => f[0] < (z.a + z.b) / 2 && f[1] > (z.a + z.b) / 2)).length; assert.ok(F.length <= K.length); } assert.ok(hit >= all * 0.8, hit + " of " + all);
});

/* a talked line: short words that slide all the way through */
const talked = (L, n, k) => L.flatMap((w, i) => { if (Math.floor(i / 6) % 4 !== n) return [w]; const c = Math.round(w.d / 0.2); return Array.from({ length: c }, (_, j) => ({ ...w, m: 57 + ((i * 7 + j * 5 + k * 4) % 7) * 0.8, d: w.d / c, sl: (i + j) % 3 ? -4.5 : 4, c: j % 2 ? "t" : "", gap: j ? 0 : w.gap })); });
const songT = wavFile("Talk Song (vocals)", sing(talked(long, 2, 0), { vib: 0.4 }).y), songL = wavFile("Long Song (vocals)", sing(long, { vib: 0.4 }).y);
for (const [name, v] of SIZE) test("talked lines: asked, left out of the score, listed, and undone (" + name + ")", async () => {
  const o = await start(songT, wavFile("rap " + name, sing(talked(own(long), 2, 1), V).y), v), { p, errs } = o, s0 = (await x0(o)).s; await p.click("#cptb-results"); await p.waitForSelector("#tlk-ask"); assert.match(await p.textContent("#tlk-ask"), /talked or rapped\?/); await o.shot("#tlk-ask", "tlk-" + name);
  await p.click("#tlk-ask button >> nth=0"); await p.waitForSelector("#tlk-on"); await p.waitForFunction((s) => Object.values(PMTEST.vf().SGC.d)[0].c[0].s >= s + 3, s0); console.log("talked " + s0 + " to " + (await x0(o)).s); assert.ok((await x0(o)).s >= 85); assert.ok(Object.values((await stored(p)).own)[0].every((z) => z.t === 1)); await o.shot("#sg-now", "tlkon-" + name); assert.ok(await wide(p));
  await p.click("#tlk-on button"); await p.waitForFunction((s) => Math.abs(Object.values(PMTEST.vf().SGC.d)[0].c[0].s - s) <= 1, s0); assert.strictEqual(await p.$("#tlk-ask"), null); assert.deepStrictEqual(errs, []);
});
for (const [name, v] of SIZE) test("sliding flat little by little: told where and how much, the score stays; and the words check (" + name + ")", async () => {
  const n = long.length, mum = (i) => i >= 24 && i < 30, o = await start(songL, wavFile("slide " + name, sing(own(long, (w, i) => ({ e: -0.9 * i / n, ...(mum(i) ? { v: "u", c: "" } : {}) })), V).y), v), { p, errs } = o, s0 = (await x0(o)).s; await p.click("#cptb-results"); await p.waitForSelector("#sld-box"); const t = await p.textContent("#sld-box"), x = await x0(o); assert.match(t, /You slid flat/); assert.ok(x.sd[0] < -60 && x.sd[0] > -120 && x.sd[2] >= s0 + 8, JSON.stringify(x.sd)); assert.strictEqual(x.s, s0); await o.shot("#sld-box", "sld-" + name); await p.click("#sld-box button >> nth=0"); await p.waitForTimeout(300);
  await p.click("#cptb-results"); await box(p, "#clr-box"); await idle(o); await p.waitForFunction(() => !document.getElementById("clr-go").disabled); await p.click("#clr-go"); await p.waitForSelector("#clr-out", { timeout: 30000 }); await p.waitForSelector(".clr-r"); const c = (await x0(o)).cw, a = sing(long, { vib: 0.4 }).on[24]; assert.ok(Math.abs(c[0][0] - a) < 1.2, JSON.stringify(c) + " want " + a); await o.shot("#clr-box", "clr-" + name); assert.ok(await wide(p)); await p.click(".clr-r button >> nth=0"); await p.click(".clr-r button >> nth=1"); assert.strictEqual((await x0(o)).s, s0); assert.deepStrictEqual(errs, []);
});
test("slowing down little by little is followed line by line, listed, and can be switched off", async () => {
  const n = long.length, o = await start(songL, wavFile("slower", sing(own(long, (w, i) => ({ d: w.d * (1 + 0.05 * i / n), gap: w.gap * (1 + 0.05 * i / n) })), V).y)), { p, errs } = o, x = await x0(o); assert.ok(x.bd === 1 && !x.bk && x.p.timing >= 95 && x.s >= 92, JSON.stringify([x.s, x.p, x.bd, x.bk])); await p.click("#cptb-results"); await idle(o); const k = await p.evaluate(() => PMTEST.nw().CA.ph.flatMap((q) => q.X).filter((z) => z.kind !== "ok").length); assert.ok(k < 5, "lines follow: " + k); await box(p, "#adj-box"); assert.match(await p.textContent("#adj-box"), /little by little/); await p.click("#adj-bd"); await p.waitForFunction((t) => { const c = Object.values(PMTEST.vf().SGC.d)[0].c[0]; return !c.bd && c.p.timing < t; }, x.p.timing); assert.deepStrictEqual(errs, []);
});
test("a steady singer isn't told about a slide, talking or mumbling", async () => {
  const o = await start(songL, wavFile("steady", sing(own(long), V).y)), { p, errs } = o; await p.click("#cptb-results"); await idle(o); await p.waitForTimeout(600); assert.deepStrictEqual(await p.evaluate(() => ["sld-box", "tlk-ask", "prc-box"].map((i) => !!document.getElementById(i))), [false, false, false]); await box(p, "#clr-box"); await p.waitForFunction(() => !document.getElementById("clr-go").disabled); await p.click("#clr-go"); await p.waitForSelector("#clr-out", { timeout: 30000 }); assert.match(await p.textContent("#clr-out"), /No line stands out/); assert.deepStrictEqual(errs, []);
});
for (const [name, v] of SIZE) test("a progress clip: the line that got better most, first take then best, in one file (" + name + ")", async () => {
  const wr = (w, i) => ({ m: w.m + (i >= 30 && i < 36 ? 3 : i % 9 === 4 ? 2 : 0) }), o = await start(songL, wavFile("first " + name, sing(own(long, wr), V).y.map((z) => z * 0.3)), v), { p, errs } = o; await cover(o, wavFile("best " + name, sing(own(long), V).y), 2); await p.click("#cptb-results"); await p.click("#prc-go"); await p.waitForSelector("#prc-line", { timeout: 60000 }); const T = await p.textContent("#prc-line"), m = /from (\d+) to (\d+)/.exec(T); assert.ok(+m[2] >= +m[1] + 20, T);
  const R = await p.evaluate(() => { const X = PMTEST.nw(), q = X.PRC.L[0], B = X.prcMake(), d = B.getChannelData(0), n = Math.round(d.length / 2), r = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); }; return { len: B.duration, want: 2 * (q.b - q.a + 0.7) + 0.6, a: q.a, r: r(0, n) / r(n, d.length), mid: r(n - 2000, n + 2000) }; }); assert.ok(Math.abs(R.len - R.want) < 0.1 && R.r > 0.8 && R.r < 1.25 && R.mid < 0.001, JSON.stringify(R)); await o.shot("#prc-box", "prc-" + name); assert.ok(await wide(p));
  await p.click("#prc-play"); const [d] = await Promise.all([p.waitForEvent("download", { timeout: 20000 }), p.click("#prc-save")]); assert.match(d.suggestedFilename(), /My progress \d+ to \d+/); assert.deepStrictEqual(errs, []);
});
test("habits across songs: the one in the most songs comes first, and leads the plan", async () => {
  const o = await open(), { p, errs } = o, r = await p.evaluate(() => { const S = PMTEST.vf().SGC, mk = (i, pt) => { S.d["s" + i] = { id: "s" + i, n: "Song " + i, o: "o" + i, b: "", at: i, c: [{ id: "c" + i, n: "Cover 1", d: i, s: 70, p: {}, pt }] }; }; for (let i = 1; i <= 6; i++) mk(i, { all: [60, 12], lng: i < 5 ? [14, 7, -20] : [14, 1, 0], hlng: i < 5 ? [9, 6, -24] : [9, 1, 0], up: i < 3 ? [10, 5, 3] : [10, 1, 0] }); const X = PMTEST.nw(); X.habUI(); return [X.habFind().map((q) => [q.k, q.m, q.of, q.c]), X.coFindings().pats[0].text]; });
  assert.deepStrictEqual(r[0], [["hlng", 4, 6, -24]]); assert.match(r[1], /Long high notes go flat in 4 of 6 songs/); await o.tab("coach"); await p.waitForSelector("#hab-box .hab-r"); assert.match(await p.textContent("#hab-box"), /4 of 6 songs/); await o.shot("#hab-box", "hab"); await p.click("#hab-go"); assert.deepStrictEqual(errs, []);
});
test("pieces of a recording join on the song's clock", async () => {
  const o = await open(), r = await o.p.evaluate(() => { const X = PMTEST.nw(), sr = 1000, mk = (v, n) => new Float32Array(n).fill(v), y = X.rdoJoin([{ cut: 0, st0: 0, end: 10, sr, x: mk(0.2, 10500) }, { cut: 6, st0: 4, end: 20, sr, x: mk(0.5, 16500) }], 20, sr, 0.1); const P = [{ a: 1, b: 4 }, { a: 5, b: 8 }, { a: 9, b: 30 }]; return [y.length, y[3000], y[5900], y[6100], y[19000], X.rdoWhich(6, P).a, X.rdoWhich(5.3, P).a, X.rdoWhich(20, P).a, X.rdoWhich(0.5, P)].map((v) => (v == null ? v : +v.toFixed(2))); }); assert.deepStrictEqual(r, [20000, 0.2, 0.2, 0.5, 0.5, 5, 1, 14, null]);
});
const shortW = LONG.slice(0, 18).map((w) => ({ ...w })), songR = sing(shortW, { vib: 0.4 }), songRf = wavFile("Redo Song", songR.y);
for (const [name, v] of SIZE) test("record a cover and redo a line: one file with the new line in it (" + name + ")", async () => {
  const o = await open(v), { p, errs } = o; await mic(p); await o.tab("song"); await p.setInputFiles("#song-file", songRf); await p.waitForFunction(() => PMTEST.n5().song.track && !document.getElementById("song-player").hidden, null, { timeout: 60000 }); await p.waitForTimeout(300); await o.shot("#rdo-box", "rdo-" + name);
  /* a low tone the first time, a high one after the redo */
  const tone = (f) => p.evaluate((f) => { const ac = PMTEST.cn().ac(); if (!window.OSC) { window.OSC = ac.createOscillator(); const g = ac.createGain(); g.gain.value = 0.3; OSC.connect(g); g.connect(MICD); OSC.start(); } OSC.frequency.value = f; }, f);
  await p.click("#rdo-go"); await p.waitForFunction(() => PMTEST.n5().song.playing, null, { timeout: 20000 }); await tone(300); assert.ok(await p.evaluate(() => !document.getElementById("sgv-redo").hidden && document.getElementById("sgv-back").hidden)); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "sgv-" + name + ".png" });
  await p.waitForFunction((t) => { const s = PMTEST.nw().RDO.cur; return s && s.st0 != null && (PMTEST.cn().ac(), Date.now()) && document.getElementById("sgv-time").textContent.startsWith(t); }, "0:07", { timeout: 20000 }); await p.click("#sgv-redo"); await tone(600); await p.waitForFunction(() => PMTEST.nw().RDO.S.length === 2 && PMTEST.nw().RDO.S[1].st0 != null, null, { timeout: 15000 }); const cutAt = await p.evaluate(() => PMTEST.nw().RDO.S[1].cut); await p.waitForTimeout(5500); await p.click("#sgv-x"); await p.waitForSelector("#rdo-out", { timeout: 20000 }); await o.shot("#rdo-box", "rdone-" + name);
  const R = await p.evaluate((c) => { const B = PMTEST.nw().RDO.buf, d = B.getChannelData(0), f = (a, b) => { let n = 0; const i0 = Math.round(a * B.sampleRate), i1 = Math.round(b * B.sampleRate); for (let i = i0 + 1; i < i1; i++) if (d[i - 1] < 0 && d[i] >= 0) n++; return Math.round(n / (b - a)); }; return [B.duration, f(c - 1.2, c - 0.2), f(c + 0.4, c + 1.4)]; }, cutAt); console.log("redo", cutAt, R); assert.ok(Math.abs(R[1] - 300) < 15 && Math.abs(R[2] - 600) < 25, JSON.stringify([cutAt, R])); assert.match(await p.textContent("#rdo-out"), /1 redo/); assert.ok(await wide(p));
  const [d] = await Promise.all([p.waitForEvent("download"), p.click("#rdo-save")]); assert.match(d.suggestedFilename(), /My cover of .*Redo Song/); await p.click("#rdo-score"); await p.waitForFunction(() => { const c = PMTEST.vf().CP; return c.a && c.b && /My cover/.test(c.b.file.name); }, null, { timeout: 40000 }); assert.deepStrictEqual(errs, []);
});
