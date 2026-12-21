/* The backing band: notes stay in time when the screen freezes, a double tap starts one band, stop is quick,
   and the cheaper one-oscillator organ sounds the same as the six-oscillator one it replaced. */
const test = require("node:test");
const assert = require("node:assert");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");

async function open(slow) {
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }), p = await b.newPage(), errs = [], asked = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.route("**/*", async (r) => {
    const u = r.request().url();
    if (!u.startsWith(srv.url)) return r.abort();
    if (u.includes("/samples/")) { asked.push(u); if (slow) await new Promise((k) => setTimeout(k, slow)); }
    return r.continue();
  });
  await p.goto(srv.url + "?test&nosw");
  return { p, errs, asked, close: async () => { await b.close(); srv.close(); } };
}
const jam = (p) => p.evaluate(() => document.querySelector('[data-mode="jam"]').click());
const click = (p) => p.evaluate(() => document.getElementById("gv-play").click());

test("the band stays in time through quarter-second screen freezes", async () => {
  const { p, errs, close } = await open();
  try {
    await jam(p); await click(p);
    await p.waitForFunction(() => PMTEST.band().on); await p.waitForTimeout(500);
    const r = await p.evaluate(async () => {
      const G = PMTEST.band(); G.lead = [];
      for (let i = 0; i < 6; i++) { const t = performance.now(); while (performance.now() - t < 280); await new Promise((k) => setTimeout(k, 300)); }
      return G.lead;
    });
    assert.ok(r.length > 20, "the band kept running");
    assert.ok(Math.min(...r) >= 0, "the latest note was scheduled " + Math.min(...r).toFixed(3) + " s before it was due");
    assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("a groove's sounds load before Play, a double tap starts one band, and stop is quick", async () => {
  const { p, errs, asked, close } = await open(1200);
  try {
    await jam(p); await p.waitForTimeout(1000);
    assert.ok(asked.length > 0, "the sounds are fetched while you look at the groove");
    await p.evaluate(() => { const o = window.setInterval; window.N = 0; window.setInterval = (f, d) => { if (d === 25) window.N++; return o(f, d); }; });
    await p.evaluate(() => { document.getElementById("gv-style").dispatchEvent(new Event("change")); });
    await click(p); await click(p);
    await p.waitForFunction(() => /Loading the sounds/.test(document.getElementById("gv-play").textContent), null, { timeout: 5000, polling: 30 });
    await p.waitForFunction(() => PMTEST.band().on);
    assert.strictEqual(await p.evaluate(() => document.getElementById("gv-play").textContent), "Stop groove");
    await p.waitForTimeout(300);
    assert.strictEqual(await p.evaluate(() => window.N), 1);
    await p.evaluate(() => { window.B = PMTEST.band().bus; }); await click(p); await p.waitForTimeout(250);
    assert.ok(await p.evaluate(() => window.B.gain.value) < 0.02, "the band is silent a quarter second after Stop");
    assert.strictEqual(await p.evaluate(() => document.getElementById("gv-play").textContent), "Play groove");
    /* and it starts again, and leaving the tab while it runs stops it */
    await click(p); await p.waitForFunction(() => PMTEST.band().on && PMTEST.band().bus);
    await p.evaluate(() => document.querySelector('[data-mode="free"]').click());
    assert.strictEqual(await p.evaluate(() => PMTEST.band().on), false);
    assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("the organ sounds the same as one tone per harmonic", async () => {
  const { p, close } = await open();
  try {
    const worst = await p.evaluate(async () => {
      const mults = [1, 2, 3, 4, 6, 8], amps = [1, 0.8, 0.4, 0.5, 0.2, 0.25]; let worst = 0;
      for (const midi of [40, 57, 69, 88, 100]) {
        const run = async (fill) => { const c = new OfflineAudioContext(1, 22050, 44100); fill(c); return (await c.startRendering()).getChannelData(0); };
        const a = await run((c) => PMTEST.synth(c, c.destination, "organ", midi, 0, 0.45));
        const b = await run((c) => {
          const f = 440 * Math.pow(2, (midi - 69) / 12), m = c.createGain(), end = 0.45; m.connect(c.destination);
          m.gain.setValueAtTime(0, 0); m.gain.linearRampToValueAtTime(0.6, 0.03); m.gain.setValueAtTime(0.6, end - 0.15); m.gain.linearRampToValueAtTime(0, end);
          let sum = 0; mults.forEach((x, i) => { if (f * x < 8000) sum += amps[i]; });
          mults.forEach((x, i) => { if (f * x >= 8000) return; const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * x; g.gain.value = amps[i] / sum; o.connect(g); g.connect(m); o.start(0); o.stop(end + 0.05); });
        });
        let d = 0, e = 0; for (let i = 0; i < a.length; i++) { d += (a[i] - b[i]) ** 2; e += b[i] ** 2; } worst = Math.max(worst, Math.sqrt(d / e));
      }
      return worst;
    });
    assert.ok(worst < 0.01, "difference " + (worst * 100).toFixed(2) + "%");
  } finally { await close(); }
});
