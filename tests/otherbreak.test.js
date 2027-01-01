/* My version of a song has a longer break: the score, the chart, the coach and Play both follow it. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");

const sr = 44100;
let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
const VOW = { a: [750, 1200, 2600], i: [300, 2300, 3000], u: [320, 800, 2300], e: [500, 1850, 2500], o: [480, 900, 2400] };
/* a made-up singer: words with a vowel, a note, a length and maybe an "s" or "t"; o.fs: another person's voice, o.tr: another key */
function sing(W, o = {}) {
  const y = new Float32Array(Math.round((W.reduce((s, w) => s + w.d + (w.gap || 0), 0) + 0.5) * sr)), z = [[0, 0], [0, 0], [0, 0]], on = []; let ph = 0, p = 0, g0 = 0;
  for (const w of W) {
    p += Math.round((w.gap || 0) * sr); on.push(p / sr); const L = Math.round(w.d * sr), F = VOW[w.v].map((f) => f * (o.fs || 1)), nc = Math.round(0.07 * sr);
    for (let i = 0; i < L; i++, p++) {
      const t = i / sr; ph = (ph + 440 * 2 ** ((w.m + (w.e || 0) + (o.tr || 0) + 0.25 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t * 4) - 69) / 12) / sr) % 1;
      const g = ph < 0.6 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.6)) : Math.cos(Math.PI * (ph - 0.6) / 0.8); let v = (g - g0) * 8 + 0.02 * rnd(), s = 0; g0 = g;
      if (w.c && i < nc) v = w.c === "s" ? rnd() * 1.2 : rnd() * (i > nc * 0.7 ? 1.5 : 0.02);
      F.forEach((f, k) => { const r = Math.exp(-Math.PI * (80 + k * 40) / sr), q = v + 2 * r * Math.cos(2 * Math.PI * f / sr) * z[k][0] - r * r * z[k][1]; z[k][1] = z[k][0]; z[k][0] = q; s += q * (1 - r) * (1 - k * 0.25); });
      y[p] = s * 0.45 * Math.min(1, t / 0.015, (w.d - t) / 0.03) + rnd() * 0.0004;
    }
  }
  return { y, on };
}
const NOTES = [60, 62, 64, 64, 62, 60, 67, 65, 64, 62, 60, 69, 67, 65, 64, 65, 67, 72, 71, 69, 67, 64, 62, 60], E = [0.3, -0.35, 0.2, 0.4, -0.25, 0.1, -0.4, 0.3];
const WORDS = NOTES.map((m, i) => ({ v: "aieouaeiouaieoaiueoaieou"[i], m, d: 0.3 + ((i * 7) % 5) * 0.09, c: ["s", "", "t", "", "s", "t", "", ""][i % 8], gap: i % 6 ? 0 : 0.7 }));
const loose = (f, k) => WORDS.map((w, i) => ({ ...w, e: E[i % 8], d: w.d * (1 + f * E[(i * 3 + k) % 8]), gap: w.gap ? w.gap + f * 1.2 * E[(i + k) % 8] : 0 }));
function wavFile(name, x) {
  const f = path.join(os.tmpdir(), process.pid + "z-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
/* the original: brighter, in a room, softer and louder; me: a duller, dry voice in another body size */
const WL = WORDS.concat(WORDS.map((w) => ({ ...w, m: w.m + 1 })));
function tilt(x, g) { const y = new Float32Array(x.length); let z = 0; const a = 1 - Math.exp(-2 * Math.PI * 1800 / sr); for (let i = 0; i < x.length; i++) { z += a * (x[i] - z); y[i] = z + (x[i] - z) * g; } return y; }
function room(x, wet) { const n = Math.round(1.6 * sr), y = Float32Array.from(x); const T = Array.from({ length: 900 }, () => { const t = (rnd() + 1) / 2; return [Math.round((0.012 + t * 1.4) * sr), rnd() * Math.exp(-6.9 * t * 1.4 / 1.5) * wet]; }); for (const [d, g] of T) for (let i = d; i < x.length; i++) y[i] += x[i - d] * g; return y; }
const A0 = sing(WL).y, orig = wavFile("My Song (vocals)", room(tilt(A0, 2.2), 0.05).map((v) => v * 0.5)), mine = wavFile("take one", tilt(sing(WL.map((w) => ({ ...w, e: 0.1 })), { fs: 1.05 }).y, 0.7));
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"].concat(o.mic ? ["--use-file-for-fake-audio-capture=" + o.mic] : []) }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });



test("a break six seconds longer: the score, the chart, the line notes and Play both stay together", async () => {
  const vary = (L, g) => WORDS.map((w, i) => ({ ...w, m: w.m + L[i % L.length], gap: i ? w.gap : g })), two = (g) => sing([...WORDS, ...vary([-3, 1, 2], 0.8), ...vary([2, -1, 3, 0, 1], g), ...vary([1, 4, -2, 0], 0.8)]).y, a = wavFile("long-a", two(1.5)), b = wavFile("long-b", two(7.5)), { p, errs, load, now } = await open(); await load("#cp-f1", a); await wait(p, "cp-msg", /Original ready/); await load("#cp-f2", b); await now("Cover 1");
  const r = await p.evaluate(() => { const X = PMTEST.nw(), C = PMTEST.vf().CP, x = Object.values(PMTEST.vf().SGC.d)[0].c[0], M = X.cpTempo(); let e = 0, n = 0; for (let i = 0; i < C.ta.length; i += 5) { if (C.ta[i] == null) continue; const j = X.cpJ(i); n++; if (j == null || C.tb[j] == null || Math.abs(C.tb[j] - C.key - C.ta[i]) > 0.8) e++; } return { h: C.hop, s: x.s, bk: x.bk, J: M && M.J, e: e / n }; });
  assert.ok(r.s >= 90 && r.bk === 1 && r.J.length === 2, JSON.stringify(r)); assert.ok(Math.abs(Math.abs(r.J[1][1] - r.J[0][1]) * r.h - 6) < 0.15 && r.e < 0.12, JSON.stringify(r));
  await p.click("#cptb-listen"); await p.evaluate(() => { const z = document.getElementById("cp-zoom"); z.value = "0"; z.dispatchEvent(new Event("change")); document.getElementById("cp-play").click(); }); await p.waitForFunction(() => PMTEST.vf().CP.playing); const q = await p.evaluate(() => { const C = PMTEST.vf().CP, x = C.nodes[0].buffer, y = C.nodes[1].buffer, sr = x.sampleRate, lv = (b, t) => { const d = b.getChannelData(0); let s = 0; for (let i = Math.round(t * sr); i < (t + 0.1) * sr; i++) s += (d[i] || 0) ** 2; return Math.sqrt(s / sr * 10); }; let same = 0, n = 0; for (let t = 0; t < x.duration - 0.2; t += 0.1) { n++; if (lv(x, t) > 0.02 === lv(y, t) > 0.02) same++; } return [x.length === y.length, same / n]; }); assert.ok(q[0] && q[1] > 0.93, JSON.stringify(q)); await p.evaluate(() => document.getElementById("cp-play").click()); assert.deepStrictEqual(errs, []);
});
