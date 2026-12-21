/* Uploaded-song analysis: how often the right note is found on made-up songs with a known melody.
   Pass marks sit a little under the scores measured when this was written (shown in brackets), so a change that
   makes things clearly worse fails, while normal small differences don't. */
const test = require("node:test");
const assert = require("node:assert");
const { loadEngine } = require("./helpers/app");
const { makeSong, score } = require("./helpers/synth");

const SEEDS = [7, 14, 21];
async function avg(E, opts) {
  let acc = 0, oct = 0;
  for (const s of SEEDS) { const r = await score(E.analyzeBuffer, makeSong(s, opts)); acc += r.acc; oct += r.oct; }
  return { acc: acc / SEEDS.length, oct: oct / SEEDS.length };
}
const pct = (x) => (x * 100).toFixed(1) + "%";

const quick = loadEngine();                        /* default: quick vocal focus */
const off = loadEngine({ prefs: { anVox: false } }); /* setting "Off": the whole mix, the original analysis */

const CASES = [
  /* name, song options, minimum right-note share with quick focus [measured] */
  ["voice only", { mono: true }, 0.97],            /* [100%] */
  ["voice, phone with two mics", { mono: true, twomic: 12 }, 0.97], /* [100%] */
  ["voice + quiet band", { band: 0.5 }, 0.92],     /* [98%] */
  ["voice + loud band", { band: 1.1 }, 0.65],       /* [76%] */
  ["high voice + loud band", { band: 1.1, high: true }, 0.65], /* [78%] */
  ["band mixed to mono", { band: 1, mono: true }, 0.38], /* [49%] */
  ["phone recording, singing with speakers", { band: 0.6, mono: true, twomic: 12 }, 0.55], /* [71%] */
];

for (const [name, opts, min] of CASES) {
  test(`quick vocal focus: ${name} (at least ${pct(min)} right)`, async () => {
    const r = await avg(quick, opts);
    console.log(`    ${name}: ${pct(r.acc)} right, ${pct(r.oct)} octave mistakes`);
    assert.ok(r.acc >= min, `${name}: ${pct(r.acc)} right, needs ${pct(min)}`);
  });
}

test("quick focus beats 'Off' on full songs and matches it on voice-only", async () => {
  const a = await avg(quick, { band: 1.1 }), b = await avg(off, { band: 1.1 });
  console.log(`    loud band: quick ${pct(a.acc)} vs off ${pct(b.acc)}`);
  assert.ok(a.acc > b.acc + 0.2, "quick focus should be well ahead with a loud band");
  const c = await avg(quick, { mono: true }), d = await avg(off, { mono: true });
  assert.ok(Math.abs(c.acc - d.acc) < 0.02, `voice only: quick ${pct(c.acc)} vs off ${pct(d.acc)}`);
});

test("center focus leaves mono and two-mic recordings alone", () => {
  const m = makeSong(3, { mono: true, dur: 4 }).buf, t = makeSong(3, { mono: true, twomic: 12, dur: 4 }).buf;
  assert.strictEqual(quick.centerOnly(m.getChannelData(0), m.getChannelData(1)), null);
  assert.strictEqual(quick.centerOnly(t.getChannelData(0), t.getChannelData(1)), null);
  const s = makeSong(3, { band: 1, dur: 4 }).buf;
  assert.ok(quick.centerOnly(s.getChannelData(0), s.getChannelData(1)) instanceof Float32Array, "a stereo band mix should be focused");
});
