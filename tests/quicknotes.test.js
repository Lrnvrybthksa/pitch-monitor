/* Quick notes: the same singer, with the same skill, gets about the same score on a fast melody as on a slow one. Mistakes still cost. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), { HTML } = require("./helpers/app");
const s = fs.readFileSync(HTML, "utf8"), cut = (a, b) => s.slice(s.indexOf(a), s.indexOf(b)), H = 0.02;
const { sgcCalc } = new Function("function median(a){a=a.slice().sort((x,y)=>x-y);return a[a.length>>1];}" + cut("  function scoCurve(", "  /* runs vcCore, or ptCore") + cut("  function sgcFit(", "  function sgcHow(") + ";return { sgcCalc };")();
const rng = (q) => { const r = () => { q = (Math.imul(q, 1664525) + 1013904223) >>> 0; return q / 4294967296; }; r.g = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r()); return r; };
/* phrases of notes between lo and hi seconds long */
const mel = (R, [lo, hi]) => { const S = [0, 2, 4, 5, 7, 9, 11, 12], N = []; let t = 0.8, k = 3, p = 0; while (t < 60) { for (let i = 0; i < Math.max(4, Math.round(6 / (lo + hi))); i++) { let st; do st = Math.floor(R() * 5) - 2; while (!st); k = Math.max(0, Math.min(7, k + st)); const d = lo + (hi - lo) * R(); N.push({ m: 57 + S[k], a: t, b: t + d, p }); t += d; } p++; t += 0.45; } return N; };
/* a voice glides to each note (so a short one hardly arrives), starts a little early or late, and is a little off: on (s), cents, lag (s), drift (cents) */
const sing = (N, R, { on, cents, lag, drift, edit }) => { const X = new Array(Math.ceil((N[N.length - 1].b + 1) / H)).fill(null); let M = N.map((n) => ({ m: n.m + R.g() * cents / 100, a: n.a + R.g() * on, b: n.b, p: n.p })); M.forEach((n, i) => { const w = M[i + 1]; n.b = w && w.p === n.p ? w.a : n.b + R.g() * on; }); if (edit) M = M.map(edit).filter(Boolean);
  let y = null, z = 0, last = -1; for (let i = 0; i < X.length; i++) { const t = i * H, n = M.find((q) => t >= q.a && t < q.b); if (!n) { y = null; continue; } if (y == null || last !== n.p) y = n.m; last = n.p; for (let k = 0; k < 10; k++) y += (n.m - y) * H / 10 / lag; z = z * 0.95 + R.g() * drift / 100 * 0.31; X[i] = y + z + (n.b - n.a > 0.5 && t - n.a > 0.2 ? 0.35 * Math.sin(2 * Math.PI * 5.6 * t) : 0); } return X; };
const LEN = { quick: [0.12, 0.22], medium: [0.22, 0.4], long: [0.4, 0.9] }, PRO = { on: 0.015, cents: 7, lag: 0.022, drift: 3 }, GOOD = { on: 0.035, cents: 15, lag: 0.035, drift: 6 }, ROUGH = { on: 0.08, cents: 45, lag: 0.05, drift: 14 };
const score = (len, v) => { let a = 0; for (let i = 1; i <= 6; i++) { const R = rng(i * 977), N = mel(R, LEN[len]), A = sing(N, R, PRO), r = sgcCalc(A, sing(N, R, v), H, 0, 0); a += (r && r.raw || 0) / 6; } return a; };

test("the same singer scores about the same on quick notes as on long ones", () => {
  for (const [n, v] of [["very good", PRO], ["good", GOOD], ["rough", ROUGH]]) { const q = score("quick", v), m = score("medium", v), l = score("long", v); assert.ok(Math.abs(q - l) <= 5 && Math.abs(m - l) <= 5, n + ": quick " + q + ", medium " + m + ", long " + l); }
  assert.ok(score("quick", PRO) > score("quick", GOOD) && score("quick", GOOD) > score("quick", ROUGH) + 8, "better singing still scores better");
});

test("quick mistakes still cost: wrong notes, half a step off, left out, flat, another tune, one note all the way", () => {
  const ok = score("quick", GOOD), S = {}; for (const [n, edit, max] of [["wrong", (x, i) => i % 5 === 3 ? { ...x, m: x.m + (i % 2 ? 2 : -3) } : x, ok - 12], ["half a step", (x, i) => i % 3 === 1 ? { ...x, m: x.m + 1 } : x, ok - 8], ["left out", (x, i) => i % 4 === 2 ? null : x, ok - 3], ["flat", (x) => ({ ...x, m: x.m - 0.4 }), ok - 14], ["another tune", (x, i) => ({ ...x, m: 57 + [0, 4, 7, 2, 9, 5][(i * 7) % 6] }), 45], ["one note", (x) => ({ ...x, m: 62 }), 45]]) { S[n] = [Math.round(score("quick", { ...GOOD, edit })), Math.round(max)]; }
  for (const n in S) assert.ok(S[n][0] <= S[n][1], n + " " + JSON.stringify(S));
});

test("natural singing costs little: scoops, falls, glides, little flips, gaps for consonants, a bit behind the beat", () => {
  const each = (f) => (X, N, R) => { const Y = X.slice(); N.forEach((n, i) => f(Y, Math.round(n.a / H), Math.round(n.b / H), n, N[i + 1], R, N[i - 1])); return Y; }, bend = (Y, i, d) => { if (Y[i] != null) Y[i] += d; };
  const T = { scoops: each((Y, a, b, n, w, R) => { if (R() < 0.5) { const L = Math.min(8, (b - a) * 0.5); for (let i = 0; i < L; i++) bend(Y, a + i, -(1 - i / L)); } }), "deep scoops at line starts": each((Y, a, b, n, w, R, p) => { if (!p || p.p !== n.p) { const L = Math.min(10, (b - a) * 0.6); for (let i = 0; i < L; i++) bend(Y, a + i, -2 * (1 - i / L)); } }),
    falls: each((Y, a, b, n, w) => { if (!w || w.p !== n.p) { const L = Math.min(10, (b - a) * 0.5); for (let i = 0; i < L; i++) bend(Y, b - 1 - i, -3 * (1 - i / L)); } }), flips: each((Y, a, b, n, w, R) => { if (w && w.p === n.p && b - a > 14 && R() < 0.33) for (let i = 0; i < 4; i++) if (Y[b - 1 - i] != null) Y[b - 1 - i] = Math.max(n.m, w.m) + 1.5; }),
    consonants: each((Y, a, b, n, w, R) => { if (R() < 0.6) for (let i = -1; i < 2; i++) Y[a + i] = null; }), "behind the beat": (X) => [null, null, null, ...X].slice(0, X.length), glides: (X) => X };
  const run = (len, k) => { let a = 0; for (let i = 1; i <= 6; i++) { const R = rng(i * 977), N = mel(R, LEN[len]), A = sing(N, R, PRO), B = sing(N, R, k === "glides" ? { ...GOOD, lag: 0.07 } : GOOD); a += sgcCalc(A, k ? T[k](B, N, R) : B, H, 0, 0).raw / 6; } return a; };
  for (const len in LEN) { const base = run(len); for (const k in T) { const v = run(len, k); assert.ok(v >= base - 8, len + " " + k + ": " + v.toFixed(1) + " against " + base.toFixed(1)); } }
});

test("a little flip on fast notes, or an echo on the original's last word, isn't a mistake; another song isn't half right", () => {
  const avg = (len, fa, fb) => { let a = 0; for (let i = 1; i <= 6; i++) { const R = rng(i * 977), N = mel(R, LEN[len]), A = sing(N, R, PRO), B = sing(N, R, GOOD); a += (sgcCalc(fa(A, N), fb(B, N), H, 0, 0).raw || 0) / 6; } return a; }, id = (X) => X;
  const flip = (X, N) => { X = X.slice(); N.forEach((n, i) => { const b = Math.round(n.b / H); if (i % 3 === 1) for (let k = b - 4; k < b; k++) if (X[k] != null) X[k] += 2; }); return X; }, ring = (X) => { X = X.slice(); for (let i = 1; i < X.length; i++) if (X[i] == null && X[i - 1] != null) { const v = X[i - 1]; for (let k = i; k < i + 14 && k < X.length && X[k] == null; k++) X[k] = v; i += 14; } return X; };
  for (const len in LEN) { const base = avg(len, id, id); assert.ok(avg(len, id, flip) >= base - 5, len + " flips " + avg(len, id, flip) + " against " + base); assert.ok(avg(len, ring, id) >= base - 3, len + " echo " + avg(len, ring, id) + " against " + base); }
  assert.ok(avg("long", id, (X, N) => sing(N.map((n, i) => ({ ...n, m: 57 + [1, 4, 8, 2, 10, 6][(i * 7) % 6] })), rng(5), GOOD)) < 45);
});

test("another speed and a longer or shorter break are followed, a skipped part is missed, and part of a song stays where it is", () => {
  for (const len in LEN) {
    const R = rng(977), N = mel(R, LEN[len]), A = sing(N, R, PRO), B = sing(N, R, GOOD), m = A.findIndex((x, i) => i > A.length / 2 && x == null), sc = (Y) => { const r = sgcCalc(A, Y, H, 0, 0); return r && r.score || 0; }, base = sc(B), at = (f) => { const o = []; for (let i = 0; i < B.length / f; i++) { const v = B[Math.round(i * f)]; o.push(v == null ? null : v); } return o; };
    for (const f of [0.9, 1.1]) assert.ok(sc(at(f)) >= base - 7, len + " speed " + f + ": " + sc(at(f)) + " against " + base);
    for (const g of [4, 15]) { const Y = [...B.slice(0, m), ...Array(g / H).fill(null), ...B.slice(m)]; assert.ok(sc(Y) >= base - 3, len + " break " + g + ": " + sc(Y) + " against " + base); }
    const cut = sc([...B.slice(0, m), ...B.slice(m + 300)]); assert.ok(cut < base - 4 && cut > base - 35, len + " skipped 6 s: " + cut + " against " + base); const end = sgcCalc(A, B.map((x, i) => (i < B.length * 2 / 3 ? null : x)), H, 0, 0); assert.ok(end.span && !end.brk && !end.slow && end.score >= base - 14, len + " last third " + end.score);
  }
});

test("a short, fast clip gets a score, and the same singer's fast takes score alike", () => {
  const S = []; for (let t = 1; t <= 8; t++) { const N = mel(rng(38), LEN.quick); S.push(sgcCalc(sing(N, rng(91), PRO), sing(N, rng(t * 77), GOOD), H, 0, 0).score); const c = sgcCalc(sing(N, rng(91), PRO).slice(0, 750), sing(N, rng(t * 77), GOOD).slice(0, 750), H, 0, 0); assert.ok(c && c.score > 70, "15 s: " + (c && c.score)); } assert.ok(Math.max(...S) - Math.min(...S) <= 10, S.join(" "));
});

test("a move never hides singing that's wrong: a stretch off the note still costs, also when the song stays on one note or repeats itself", () => {
  const n = 3000, A = Array(n).fill(60), B = A.map((x, i) => (i >= 1000 && i < 2000 ? 58 : x)); assert.ok(!sgcCalc(A, B, H, 0, 0).brk, "one note");
  for (const len in LEN) { const R = rng(977), N = mel(R, LEN[len]), V = sing(N, R, PRO), M = sing(N, R, GOOD), gap = Array(60).fill(null), O = [...V, ...gap, ...V], base = sgcCalc(O, [...M, ...gap, ...M], H, 0, 0).score, off = M.map((x, i) => (x != null && i > M.length * 0.4 && i < M.length * 0.8 ? x + 3 : x)), r = sgcCalc(O, [...off, ...gap, ...M], H, 0, 0); assert.ok(!r.brk && r.score < base - 5, len + ": " + r.score + " against " + base + " " + r.brk); }
});
