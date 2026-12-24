/* A loud 2nd overtone must not turn a note into the one an octave up (it did on real recordings: F#4 read as F#5), and real
   high notes, leaps and whistle notes must stay high. */
const test = require("node:test"), assert = require("node:assert"), { loadEngine } = require("./helpers/app"), { rng } = require("./helpers/synth"), E = loadEngine(), SR = 44100;
/* notes: [midi, seconds, overtone levels in dB]; vibrato on every note */
function sing(notes, noise) {
  const R = rng(3), out = []; let ph = 0, n = 0;
  notes.forEach(([m, d, H]) => { const N = Math.round(d * SR), A = H.map((x) => Math.pow(10, x / 20)); for (let i = 0; i < N; i++, n++) { const f = 440 * Math.pow(2, (m - 69 + 0.35 * Math.sin(2 * Math.PI * 5.5 * n / SR)) / 12); ph += 2 * Math.PI * f / SR; let v = 0; for (let h = 0; h < A.length; h++) v += A[h] * Math.sin((h + 1) * ph + h); const e = Math.min(1, i / 900, (N - i) / 900); out.push(0.2 * e * v + (noise || 0) * (R() - 0.5)); } });
  return Float32Array.from(out);
}
const LOUD2 = [-22, 0, -22, -16, -30, -40], HIGH = [0, -12, -22, -30], buf = (x) => ({ sampleRate: SR, length: x.length, duration: x.length / SR, numberOfChannels: 1, getChannelData: () => x });
const near = (T, hop, a, b, m) => { const s = T.slice(Math.ceil(a / hop), Math.floor(b / hop)); return s.filter((v) => v != null && Math.abs(v - m) < 0.8).length / s.length; };
test("one slice: the live reader and the song reader both pick the lower note", () => {
  for (const m of [50, 55, 60, 64, 66, 69]) { const x = sing([[m, 0.5, LOUD2]], 0.002), f = E.yin(x.subarray(9000, 13096), SR, 0.15), got = 69 + 12 * Math.log2(f / 440); assert.ok(Math.abs(got - m) < 0.6, `live: ${m} read as ${got.toFixed(1)}`); }
  for (const m of [66, 72, 78, 84]) { const x = sing([[m, 0.5, HIGH]], 0.004), f = E.yin(x.subarray(9000, 13096), SR, 0.15), got = 69 + 12 * Math.log2(f / 440); assert.ok(Math.abs(got - m) < 0.6, `live high: ${m} read as ${got.toFixed(1)}`); assert.strictEqual(E.octLow(x.subarray(9000, 13096), SR, f), false, "no lower note under " + m); }
});
test("a whole line: loud overtones stay low, a real octave leap stays a leap", async () => {
  const x = sing([[62, 0.6, [0, -6, -12, -18]], [66, 1, LOUD2], [66, 0.6, [0, -6, -12, -18]], [78, 1, HIGH], [64, 0.6, LOUD2], [90, 0.8, HIGH]], 0.002), a = await E.analyzeCore(buf(x), () => {}), T = a.track, h = a.hop, sh = 0.035;
  assert.ok(near(T, h, 0.7 - sh, 1.5 - sh, 66) > 0.95, "F#4 with a loud overtone"); assert.ok(near(T, h, 2.3 - sh, 3.1 - sh, 78) > 0.95, "a real F#5"); assert.ok(near(T, h, 3.3 - sh, 3.7 - sh, 64) > 0.9, "back down"); assert.ok(near(T, h, 3.9 - sh, 4.5 - sh, 90) > 0.9, "a very high note");
});
