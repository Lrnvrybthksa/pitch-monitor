/* Live mic with music from a speaker: "Find my voice over the speakers" (on by default) must clearly beat the plain
   finder once music leaks in, and change nothing when there's no leak (headphones). */
const test = require("node:test");
const assert = require("node:assert");
const { liveRun } = require("./helpers/live");

const avg = (leak, o) => { const r = [1, 2, 3].map((s) => liveRun(s, leak, o)); return { acc: r.reduce((a, x) => a + x.acc, 0) / r.length, oct: r.reduce((a, x) => a + x.oct, 0) / r.length }; };

test("no music leaking in: exactly the same as before", () => {
  for (const high of [false, true]) {
    const on = [1, 2].map((s) => liveRun(s, 0, { high })), off = [1, 2].map((s) => liveRun(s, 0, { high, prefs: { liveVox: false } }));
    assert.deepStrictEqual(on, off);
  }
});

for (const [leak, high, min] of [[0.2, false, 0.8], [0.3, false, 0.72], [0.3, true, 0.68]]) {
  test(`music leaking in (level ${leak}, ${high ? "high" : "low"} voice): voice focus at least ${min * 100}% right and beats Off`, () => {
    const on = avg(leak, { high }), off = avg(leak, { high, prefs: { liveVox: false } });
    console.log(`    on ${(on.acc * 100).toFixed(1)}% (octave ${(on.oct * 100).toFixed(1)}), off ${(off.acc * 100).toFixed(1)}% (octave ${(off.oct * 100).toFixed(1)})`);
    assert.ok(on.acc >= min, "accuracy " + on.acc);
    assert.ok(on.acc > off.acc + 0.05, "should beat the plain finder");
  });
}
