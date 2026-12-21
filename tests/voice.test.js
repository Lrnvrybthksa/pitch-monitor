/* Cleaning up a recorded voice, the smoother tenor sax, and playing loud songs without distortion. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { HTML, loadEngine } = require("./helpers/app");
const { serve } = require("./helpers/server");
const { makeSong } = require("./helpers/synth");

const src = fs.readFileSync(HTML, "utf8"), a = src.indexOf("  function vcCore("), b = src.indexOf("  var VCW =");
const vcCore = new Function(src.slice(a, b) + "; return vcCore;")(), sr = 44100;
const mono = (o) => { const s = makeSong(11, Object.assign({ dur: 12 }, o)), l = s.buf.getChannelData(0), r = s.buf.getChannelData(1); return { m: l.map((v, i) => (v + r[i]) / 2), truth: s.truth }; };
/* how close y is to the true voice v, whatever its volume (dB, higher is better) */
function close(y, v) { let xy = 0, vv = 0, n = 0; for (let i = 0; i < v.length; i++) { xy += y[i] * v[i]; vv += v[i] * v[i]; } const g = xy / vv; for (let i = 0; i < v.length; i++) n += (y[i] - g * v[i]) ** 2; return 10 * Math.log10(g * g * vv / n); }
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
const voice = mono({ voice: 0.5, band: 0 }).m;

test("a clean voice is left alone, a noisy one comes out much cleaner", () => {
  const noisy = voice.map((v, i) => v + 0.012 * rnd() + 0.01 * Math.sin(2 * Math.PI * 60 * i / sr));
  for (const mode of ["light", "full"]) {
    assert.ok(close(vcCore({ V: voice, sr, mode }).v, voice) > 30, mode + " keeps a clean voice");
    const gain = close(vcCore({ V: noisy, sr, mode }).v, voice) - close(noisy, voice);
    assert.ok(gain > 6, mode + ": " + gain.toFixed(1) + " dB cleaner");
  }
});

test("music that leaked from the speaker is turned down", () => {
  const band = mono({ voice: 0, band: 0.6 }).m, leak = voice.slice(); let z = 0;
  for (let i = 3300; i < leak.length; i++) { z += 0.35 * (band[i - 3300] - z); leak[i] += 0.3 * z; }
  const gain = close(vcCore({ V: leak, M: band, sr, mode: "full" }).v, voice) - close(leak, voice);
  assert.ok(gain > 3, gain.toFixed(1) + " dB cleaner");
});

test("the parts are found again when their recorders started at different moments", () => {
  const band = mono({ voice: 0, band: 0.6 }).m, X = voice.map((v, i) => (voice[i - 800] || 0) + (band[i - 1600] || 0));
  const r = vcCore({ V: voice, M: band, X, sr, mode: "light" });
  assert.ok(Math.abs(r.lagV - 800) <= 10 && Math.abs(r.lagM - 1600) <= 10, r.lagV + ", " + r.lagM);
});

async function open(args) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"].concat(args || []) }), p = await br.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort()));
  await p.goto(srv.url + "?test&nosw");
  return { p, errs, close: async () => { await br.close(); srv.close(); } };
}

test("a sung take can be heard and saved cleaned up", async () => {
  const f = path.join(os.tmpdir(), "pm-voice-" + process.pid + ".wav"), d = Buffer.alloc(44 + voice.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + voice.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(voice.length * 2, 40);
  voice.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v + 0.01 * rnd())) * 32767), 44 + i * 2)); fs.writeFileSync(f, d);
  const { p, errs, close } = await open(["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + f]);
  try {
    await p.click("#toggle"); await p.waitForTimeout(5000); await p.click("#toggle");
    await p.waitForSelector("#rv-audio-row:not([hidden])"); await p.waitForSelector("#rv-ab:not([hidden])");
    const first = await p.evaluate(() => document.getElementById("rv-audio").src);
    await p.click("#rv-ab"); await p.waitForFunction(() => document.getElementById("rv-ab").textContent === "Back to the original");
    assert.notStrictEqual(await p.evaluate(() => document.getElementById("rv-audio").src), first);
    await p.waitForFunction(() => document.getElementById("rv-audio").duration > 3);
    await p.click("#rv-ab"); assert.strictEqual(await p.evaluate(() => document.getElementById("rv-audio").src), first);
    await p.selectOption("#rv-part", "voice");
    const dl = p.waitForEvent("download"); await p.click("#rv-wav");
    assert.match((await dl).suggestedFilename(), /voice-clean.*\.wav$/);
    await p.selectOption("#rv-clean", "off"); assert.ok(await p.isHidden("#rv-ab"));
    assert.deepStrictEqual(errs, []);
  } finally { await close(); fs.unlinkSync(f); }
});

test("tenor sax: long notes hold steady, and a loud song plays without distortion", async () => {
  const { p, errs, close } = await open();
  try {
    const r = await p.evaluate(async () => {
      await PMTEST.begin(); await PMTEST.load("tenorsax"); const lev = [], wob = [];
      for (let m = 46; m <= 79; m += 3) {
        const c = new OfflineAudioContext(1, 44100 * 5, 44100); PMTEST.synth(c, c.destination, "tenorsax", m, 0, 5);
        const d = (await c.startRendering()).getChannelData(0), e = [];
        for (let i = 22050; i < 44100 * 4.7; i += 2205) { let s = 0; for (let k = i; k < i + 4410; k++) s += d[k] * d[k]; e.push(10 * Math.log10(s / 4410)); }
        wob.push(Math.max(...e) - Math.min(...e)); lev.push(e.reduce((x, y) => x + y) / e.length);
      }
      /* a loud tone through the real output: after a moment the boost has eased off */
      const ac = PMTEST.master().context, o = ac.createOscillator(), g = ac.createGain(); g.gain.value = 0.9; o.connect(g); g.connect(PMTEST.master()); o.start();
      await new Promise((k) => setTimeout(k, 700)); const loud = PMTEST.boost(); o.stop();
      return { spread: Math.max(...lev) - Math.min(...lev), wob: Math.max(...wob), loud };
    });
    assert.ok(r.spread < 2, "notes are equally loud: " + r.spread.toFixed(1) + " dB apart");
    assert.ok(r.wob < 3, "held notes wobble " + r.wob.toFixed(1) + " dB");
    assert.ok(r.loud > 0.9 && r.loud < 1.2, "boost for a loud song: " + r.loud.toFixed(2));
    assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("both tenor saxes play the right note, steadily, from its start to its end", async () => {
  const { p, errs, close } = await open(), E = loadEngine(); const bad = [];
  try {
    await p.evaluate(async () => { await PMTEST.begin(); await PMTEST.load("tenorsax"); await PMTEST.load("tenorstudio"); });
    for (const inst of ["tenorsax", "tenorstudio"]) for (let m = 44; m <= 80; m += 2) for (const dur of [0.4, 3.4]) {
      const d = Float32Array.from(await p.evaluate(async ([inst, m, dur]) => {
        const c = new OfflineAudioContext(1, 44100 * dur, 44100); PMTEST.synth(c, c.destination, inst, m, 0, dur); return Array.from((await c.startRendering()).getChannelData(0), (v) => Math.round(v * 1e5) / 1e5);
      }, [inst, m, dur]));
      for (let i = 2205; i + 4096 < d.length - 6000; i += 4410) {
        const f = E.yin(d.subarray(i, i + 4096), 44100), c = f > 0 ? 100 * (69 + 12 * Math.log2(f / 440) - m) : NaN;
        if (!(Math.abs(c) < 45)) bad.push(inst + " " + m + " at " + (i / 44100).toFixed(2) + " s: " + Math.round(c) + " cents");
      }
    }
    assert.deepStrictEqual(bad, []); assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});
