/* Charting a song on several cores (background workers) must give exactly the same notes as doing it all on the page
   (?noanw), for a stereo band mix (center focus on) and a mono recording, and be faster when there are cores to spare. */
const test = require("node:test");
const assert = require("node:assert");
const { serve } = require("./helpers/server");
const { makeSong, wav } = require("./helpers/synth");

let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) {}

test("charting on several cores: same notes, sooner", { skip: chromium ? false : "Playwright not installed" }, async () => {
  const st = makeSong(5, { band: 1, dur: 90 }).buf, mo = makeSong(6, { mono: true, dur: 45 }).buf;
  const files = { "st.wav": wav([st.getChannelData(0), st.getChannelData(1)], 44100), "mo.wav": wav([mo.getChannelData(0)], 44100) };
  const srv = await serve(), browser = await chromium.launch(), out = {};
  try {
    for (const q of ["?test&nosw&noanw", "?test&nosw"]) {
      const p = await browser.newPage(), errs = [];
      p.on("pageerror", (e) => errs.push(e.message));
      await p.route("**/*.wav", (r) => { const k = r.request().url().split("/").pop(); r.fulfill({ body: files[k], contentType: "audio/wav" }); });
      await p.goto(srv.url + q); await p.waitForTimeout(400);
      out[q] = await p.evaluate(async () => {
        const ac = new AudioContext({ sampleRate: 44100 }), r = {};
        for (const f of ["st.wav", "mo.wav"]) {
          const buf = await ac.decodeAudioData(await (await fetch(f)).arrayBuffer()), ps = [];
          if (f === "st.wav") await PMTEST.analyzeCore(buf, () => {}); /* warm-up: starting the workers is a one-time cost */
          const t = performance.now(), a = await PMTEST.analyzeCore(buf, (x) => ps.push(x));
          r[f] = { ms: performance.now() - t, track: a.track.map((m) => (m == null ? null : +m.toFixed(9))), conf: a.conf.map((c) => +c.toFixed(9)), progressUp: ps.every((x, i) => i === 0 || x >= ps[i - 1]) && ps[ps.length - 1] === 1 };
        }
        r.cores = navigator.hardwareConcurrency; return r;
      });
      assert.deepStrictEqual(errs, []); await p.close();
    }
    const a = out["?test&nosw&noanw"], b = out["?test&nosw"];
    for (const f of ["st.wav", "mo.wav"]) {
      assert.deepStrictEqual(b[f].track, a[f].track, f + ": same notes");
      assert.deepStrictEqual(b[f].conf, a[f].conf, f + ": same confidence");
      assert.ok(b[f].progressUp, f + ": the progress bar only moves forward and ends full");
    }
    console.log(`    90 s stereo song: ${(a["st.wav"].ms / 1000).toFixed(2)} s on the page, ${(b["st.wav"].ms / 1000).toFixed(2)} s on ${b.cores} cores`);
    if (b.cores >= 3) assert.ok(b["st.wav"].ms < a["st.wav"].ms * 0.8, "should be faster with spare cores");
  } finally { await browser.close(); srv.close(); }
});
