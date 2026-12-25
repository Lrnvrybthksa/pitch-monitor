/* The live mic, simulated: a sung melody plus music leaking in from a speaker, read the way the app reads the mic
   (the last 4096 samples, every 33 ms), through the app's own listen() and glitch guard cut out of index.html.
   The speaker filter is modelled as the app does it: sounds not clearly louder than the leak (2x) are ignored. */
const fs = require("fs");
const { loadEngine, HTML } = require("./app");
const { makeSong } = require("./synth");

function cut(s, a, b) { const i = s.indexOf(a); if (i < 0) throw new Error("tests/helpers/live.js: marker not found: " + a); const j = s.indexOf(b, i); if (j < 0) throw new Error("end marker not found: " + b); return s.slice(i, j); }

function liveRun(seed, leak, o) {
  o = Object.assign({ dur: 16, high: false, prefs: {} }, o);
  const E = loadEngine(), src = fs.readFileSync(HTML, "utf8"), clock = { t: 0 };
  const code = cut(src, "  var LV16", "\n\n\n  /* ---------- Tuner");
  const L = new Function("yin0", "yinConf0", "yinCands", "octLow", "performance", "prefs", "a4", `
    var GG = { last: null, pend: [] }, lastF = 0, recent = [], psm = null, yinConf = 0;
    function yin() { var r = yin0.apply(null, arguments); yinConf = yinConf0(); return r; }
    function gateLvl() { return prefs.gate ? Math.max(0.004, prefs.gate) : 0.008; }
    ${code}
    return { listen: listen, glitchGuard: glitchGuard };`)(E.yin, E.yinConf, E.yinCands, E.octLow, { now: () => clock.t }, o.prefs, 440);
  const v = makeSong(seed, { voice: 1, band: 0, dur: o.dur, high: o.high }), b = makeSong(seed, { voice: 0, band: 1, dur: o.dur, high: o.high });
  const sr = 44100, N = v.buf.length, V = v.buf.getChannelData(0), B = b.buf.getChannelData(0), mic = new Float32Array(N);
  for (let i = 0; i < N; i++) mic[i] = V[i] + leak * B[i];
  const rms = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / a.length); };
  const hop = Math.round(sr * 0.033); let tot = 0, hit = 0, oct = 0;
  for (let e = 4096; e <= N; e += hop) {
    clock.t = e / sr * 1000;
    const buf = mic.subarray(e - 4096, e), lvl = rms(buf), blv = leak ? 2 * leak * rms(B.subarray(e - 4096, e)) : 0;
    let f = lvl > Math.max(0.008, blv) ? L.listen(buf, sr, lvl, blv) : 0;
    if (f > 0) f = L.glitchGuard(clock.t, f);
    const tr = v.truth[Math.round((e - 1024) / sr * 100)];
    if (tr === tr) { tot++; if (f > 0) { const d = Math.abs(69 + 12 * Math.log2(f / 440) - tr); if (d < 0.5) hit++; else if (Math.abs(d - 12) < 0.5 || Math.abs(d - 24) < 0.5) oct++; } }
  }
  return { acc: hit / tot, oct: oct / tot };
}
module.exports = { liveRun };
