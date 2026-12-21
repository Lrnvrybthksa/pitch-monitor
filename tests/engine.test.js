/* The live pitch finder (YIN): right notes, the fast FFT maths equal to the plain loop, silence stays silent. */
const test = require("node:test");
const assert = require("node:assert");
const { loadEngine } = require("./helpers/app");
const { rng } = require("./helpers/synth");

const E = loadEngine();
const cents = (a, b) => 1200 * Math.log2(a / b);

function tone(n, sr, f, opts) {
  opts = opts || {}; const R = rng(opts.seed || 1), x = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) {
    ph += 2 * Math.PI * f / sr; let v = 0;
    for (let h = 1; h <= (opts.harm || 4); h++) v += Math.sin(h * ph) / h;
    x[i] = v + (opts.noise || 0) * (R() * 2 - 1);
  }
  return x;
}

/* the plain double loop the FFT version replaced: the reference answer */
function diffRef(x, tauMax) {
  const W = x.length >> 1, d = new Float32Array(tauMax + 1);
  for (let t = 1; t <= tauMax; t++) { let s = 0; for (let i = 0; i < W; i++) { const v = x[i] - x[i + t]; s += v * v; } d[t] = s; }
  return d;
}

test("finds the right note across the singing range", () => {
  for (const sr of [44100, 48000]) for (const f of [65, 82.4, 110, 196, 261.6, 440, 659, 880, 1175]) {
    const got = E.yin(tone(4096, sr, f), sr, 0.15);
    assert.ok(got > 0, `no pitch for ${f} Hz at ${sr}`);
    assert.ok(Math.abs(cents(got, f)) < 3, `${f} Hz read as ${got.toFixed(2)} Hz at ${sr}`);
  }
});

test("shorter slices (used for high notes) still find the note", () => {
  for (const [n, f] of [[2048, 300], [1024, 600], [1024, 1000]]) {
    const got = E.yin(tone(n, 48000, f), 48000, 0.15);
    assert.ok(Math.abs(cents(got, f)) < 3, `${f} Hz in ${n} samples read as ${got}`);
  }
});

test("silence and plain noise give no note", () => {
  assert.strictEqual(E.yin(new Float32Array(4096), 48000, 0.15), 0);
  const R = rng(7), noise = new Float32Array(4096).map(() => R() * 2 - 1);
  assert.strictEqual(E.yin(noise, 48000, 0.15), 0);
});

test("FFT difference function equals the plain loop", () => {
  for (const n of [1024, 2048, 4096]) for (const seed of [1, 2, 3]) {
    const x = tone(n, 48000, 120 + seed * 97, { noise: 0.3, seed });
    const tauMax = Math.min((n >> 1) - 1, 1200), a = diffRef(x, tauMax), b = E.yinDiff(x, tauMax);
    for (let t = 1; t <= tauMax; t++) assert.ok(Math.abs(a[t] - b[t]) <= 1e-3 * (a[t] + 1), `n=${n} tau=${t}: ${a[t]} vs ${b[t]}`);
  }
});

test("FFT version is clearly faster than the plain loop", () => {
  const x = tone(4096, 48000, 220, { noise: 0.05 }), tauMax = 1200;
  for (let k = 0; k < 10; k++) { diffRef(x, tauMax); E.yinDiff(x, tauMax); }
  let t0 = performance.now(); for (let k = 0; k < 40; k++) diffRef(x, tauMax); const slow = performance.now() - t0;
  t0 = performance.now(); for (let k = 0; k < 40; k++) E.yinDiff(x, tauMax); const fast = performance.now() - t0;
  console.log(`    yin difference, 4096 samples: plain ${(slow / 40).toFixed(2)} ms, FFT ${(fast / 40).toFixed(2)} ms (${(slow / fast).toFixed(1)}x)`);
  assert.ok(slow / fast > 2, `only ${(slow / fast).toFixed(1)}x faster`);
});
