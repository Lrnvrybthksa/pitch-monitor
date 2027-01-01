/* Lining a cover up with the original when several things are off at once, and ear training in the daily practice. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");
const { HTML } = require("./helpers/app");

/* the app's own scoring, run on made-up pitch lines */
const s = fs.readFileSync(HTML, "utf8"), cut = (a, b) => s.slice(s.indexOf(a), s.indexOf(b)), h = 0.02;
const X = new Function("var CP={};function clamp(x,a,b){return Math.max(a,Math.min(b,x));}function median(a){a=a.slice().sort((x,y)=>x-y);return a[a.length>>1];}" + cut("  function scoCurve(", "  /* runs vcCore, or ptCore") + cut("  function sgcFit(", "  function sgcHow(") + ";return {sgcCalc};")();
const rng = (q) => { const r = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 4294967296; }; r.g = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r()); return r; };
function tune(R, lo, hi) { const S = [0, 2, 4, 5, 7, 9, 11, 12], N = []; let t = 0.8, k = 3, p = 0; while (t < 60) { for (let i = 0; i < Math.max(4, Math.round(6 / (lo + hi))); i++) { let st; do st = Math.floor(R() * 5) - 2; while (!st); k = Math.max(0, Math.min(7, k + st)); const d = lo + (hi - lo) * R(); N.push({ m: 57 + S[k], a: t, b: t + d, p }); t += d; } p++; t += 0.45; } return N; }
function voice(N, R, on, cents) { const O = new Array(Math.ceil((N[N.length - 1].b + 1) / h)).fill(null), M = N.map((n) => ({ m: n.m + R.g() * cents / 100, a: n.a + R.g() * on, b: n.b, p: n.p })); M.forEach((n, i) => { const w = M[i + 1]; if (w && w.p === n.p) n.b = w.a; }); let y = null, last = -1; for (let i = 0; i < O.length; i++) { const n = M.find((q) => i * h >= q.a && i * h < q.b); if (!n) { y = null; continue; } if (y == null || last !== n.p) y = n.m; last = n.p; y += (n.m - y) * 0.45; O[i] = y + R.g() * 0.02; } return O; }
const KINDS = { quick: [0.12, 0.22], medium: [0.22, 0.4], long: [0.4, 0.9] }, fast = (B, f) => Array.from({ length: Math.ceil(B.length / f) }, (_, i) => B[Math.round(i * f)] ?? null), rest = (t) => Array(Math.round(t / h)).fill(null);
const pair = (k, q) => { const N = tune(rng(q * 31 + 7), ...KINDS[k]); return [voice(N, rng(q + 90), 0, 5), voice(N, rng(q + 500), 0.03, 15)]; }, score = (A, B, key = 0) => X.sgcCalc(A, B, h, 0, key).score;

test("a wrong first guess of where the cover starts doesn't cost anything", () => {
  for (const k of Object.keys(KINDS)) for (const q of [1, 2]) { const [A, B] = pair(k, q), good = score(A, B); assert.ok(good >= 85, k + " " + good); for (const d of [3, 4, 8]) { const v = score(A, rest(d).concat(B)); assert.ok(v >= good - 2, k + " starts " + d + " s later: " + v + ", was " + good); } const e = score(A, B.slice(Math.round(3 / h))); assert.ok(e >= good - 6, k + " starts 3 s early: " + e + ", was " + good); }
});
test("another speed and a longer break at once", () => {
  for (const k of Object.keys(KINDS)) { const [A, B] = pair(k, 1), good = score(A, B), m = A.findIndex((x, i) => i > A.length / 2 && x == null), v = score(A, fast([...B.slice(0, m), ...rest(4), ...B.slice(m)], 0.93)); assert.ok(v >= good - 4, k + " " + v + ", was " + good); }
});
test("6% faster in another key keeps its timing", () => {
  for (const k of Object.keys(KINDS)) { const [A, B] = pair(k, 1), R = X.sgcCalc(A, fast(B, 1.06).map((x) => (x == null ? x : x + 3)), h, 0, 3); assert.ok(R.parts.timing >= 95, k + " timing " + R.parts.timing); }
});
test("another song and wrong notes still score low", () => {
  for (const k of Object.keys(KINDS)) { const [A, B] = pair(k, 1), other = pair(k, 5)[1]; assert.ok(score(A, other) < 50, k + " another song " + score(A, other)); const R = rng(3); let up = 0; const wrong = B.map((x, i) => { if (i % 25 === 0) up = R() < 0.3 ? 2 : 0; return x == null ? x : x + up; }); assert.ok(score(A, wrong) < score(A, B) - 8, k + " wrong notes " + score(A, wrong)); }
});

let srv, browser;
test.before(async () => { srv = await serve(); browser = await chromium.launch(); });
test.after(async () => { await browser.close(); srv.close(); });
for (const V of [["phone", { width: 390, height: 844 }], ["tablet", { width: 890, height: 534 }]]) test("ear training joins the daily practice when it could help, every other time (" + V[0] + ")", async () => {
  const p = await browser.newPage({ viewport: V[1] }), errs = []; p.on("pageerror", (e) => errs.push(e.message)); await p.goto(srv.url + "/?test"); await p.waitForFunction(() => window.PMTEST);
  const r = await p.evaluate(() => {
    const W = PMTEST.nw(), CO = PMTEST.pw().CO, mk = () => [{ k: "ex", n: "Lip trill fifth slide", why: "Warm up, nice and easy.", s: 60 }, { k: "ex", n: "Long tone", why: "x", s: 150 }, { k: "song", n: "Verse", why: "x", s: 240 }], sum = (L) => L.reduce((a, x) => a + x.s, 0), day = (N) => CO.rcl.push({ e: "s", d: Date.now(), N }), o = {};
    CO.rcl = []; CO.ear = {}; CO.rvc = []; o.none = W.earMix(mk()).length; CO.ear = { Intervals: { "Major 3rd": [8, 2] } }; o.why = W.earWhy();
    const a = W.earMix(mk()); o.a = a.map((x) => x.n); o.same = sum(a) === sum(mk()); o.short = a.every((x) => x.s >= 60); day(a.map((x) => x.n)); o.next = W.earMix(mk()).map((x) => x.n); day(o.next); const b = W.earMix(mk()); o.b = b.map((x) => x.n); o.tab = b[1]; o.low = W.earMix(mk().map((x) => ({ ...x, low: 3 }))).length; return o;
  });
  assert.strictEqual(r.none, 3, "nothing to train, nothing added"); assert.ok(/Major 3rd/.test(r.why), r.why); assert.strictEqual(r.a[1], "Copy the note"); assert.strictEqual(r.a.length, 4); assert.ok(r.same && r.short, "not longer"); assert.strictEqual(r.next.length, 3, "not twice in a row"); assert.strictEqual(r.b[1], "Ear training"); assert.strictEqual(r.tab.sk, "ear"); assert.strictEqual(r.low, 3, "not on a tired-voice day"); assert.deepStrictEqual(errs, []); await p.close();
});
