/* Just my voice: one recording checked on its own, with no original: what's flat or sharp, why, and what to do about it. */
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
      const t = i / sr; ph = (ph + 440 * 2 ** ((w.m + (w.e || 0) + (w.sl || 0) * (t / w.d - 0.5) + (o.tr || 0) + (o.vib == null ? 0.25 : o.vib) * Math.sin(2 * Math.PI * (o.vr || 5.5) * t) * Math.min(1, t * 4) - 69) / 12) / sr) % 1;
      const g = ph < 0.6 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.6)) : Math.cos(Math.PI * (ph - 0.6) / 0.8); let v = (g - g0) * 8 + 0.02 * rnd(), s = 0; g0 = g;
      if (w.c && i < nc) v = w.c === "s" ? rnd() * 1.2 : rnd() * (i > nc * 0.7 ? 1.5 : 0.02);
      F.forEach((f, k) => { const r = Math.exp(-Math.PI * (80 + k * 40) / sr), q = v + 2 * r * Math.cos(2 * Math.PI * f / sr) * z[k][0] - r * r * z[k][1]; z[k][1] = z[k][0]; z[k][0] = q; s += q * (1 - r) * (1 - k * 0.25); });
      y[p] = s * 0.45 * Math.min(1, t / 0.015, (w.d - t) / 0.03) + rnd() * 0.0004;
    }
  }
  return { y, on };
}
const NOTES = [60, 62, 64, 64, 62, 60, 67, 65, 64, 62, 60, 69, 67, 65, 64, 65, 67, 72, 71, 69, 67, 64, 62, 60];
const WORDS = NOTES.map((m, i) => ({ v: "aieouaeiouaieoaiueoaieou"[i], m, d: 0.3 + ((i * 7) % 5) * 0.09, c: ["s", "", "t", "", "s", "t", "", ""][i % 8], gap: i % 6 ? 0 : 0.7 }));
function wavFile(name, x) {
  const f = path.join(os.tmpdir(), process.pid + "x-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const LONG = WORDS.map((w, i) => ({ ...w, d: i % 3 === 2 ? 0.95 : 0.45 })), FLAT = [5, 11, 14, 17, 23];
const song = (f) => LONG.concat(LONG).map((w, i) => ({ ...w, e: 0.03 * ((i % 3) - 1), ...(f(w, i) || {}) })), V = { vib: 0.2 };
const mine = wavFile("My Song", sing(song((w, i) => (FLAT.includes(i % 24) ? { e: -0.4 } : i === 8 ? { e: 0.4 } : null)), V).y), low = wavFile("All low", sing(song((w, i) => ({ e: -0.3 })), V).y), clean = wavFile("Clean", sing(song(() => null), V).y), quiet = wavFile("Nothing", new Float32Array(sr * 3));
const SIZE = [["phone", {}], ["tablet", { viewport: { width: 890, height: 534 }, deviceScaleFactor: 1.5 }]], wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("pm.coach") || "{}"));
const mic = (p) => p.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { const ac = PMTEST.cn().ac(); window.MICD = window.MICD || ac.createMediaStreamDestination(); return MICD.stream.clone(); }; });
const check = async (o, f) => { await o.p.evaluate(() => { document.getElementById("slo-box").open = true; }); await o.p.waitForSelector("#slo-f", { state: "attached" }); await o.p.setInputFiles("#slo-f", f); await o.p.waitForSelector("#slo-res, #slo-err", { timeout: 40000 }); }, R = (p) => p.evaluate(() => { const r = PMTEST.nw().SLO.R; return { s: r.s, flat: r.flat, sharp: r.sharp, use: r.use, tun: r.tun, n: r.X.length, B: r.B, X: r.X.map((x) => [x.want, x.kind, x.c]) }; }), txt = (p, q) => p.evaluate((s) => document.querySelector(s).textContent, q);

for (const [name, v] of SIZE) test("flat and sharp notes are found with no original, on a " + name, async () => {
  const o = await open(v), { p } = o; await check(o, mine); const r = await R(p); assert.ok(r.flat >= 9 && r.flat <= 12, JSON.stringify(r)); assert.strictEqual(r.sharp, 1, JSON.stringify(r)); assert.strictEqual(r.use, "piano"); assert.ok(r.s > 60 && r.s < 88, "score " + r.s);
  assert.match(await txt(p, "#slo-tips"), /usually flat/); assert.match(await txt(p, "#slo-lines"), /\d¢ flat/); assert.match(await txt(p, "#slo-why"), /Starting a note/); assert.ok(await wide(p)); assert.strictEqual(await p.evaluate(() => document.querySelectorAll(".slo-l canvas").length), 4);
  const c = (await stored(p)).slo; assert.strictEqual(c.length, 1); assert.strictEqual(c[0].f, r.flat); await p.waitForTimeout(300); await o.shot("#slo-box", "solo-" + name); assert.deepStrictEqual(o.errs, []);
});
test("hear the line, hear it in tune, and the fixed line really is in tune", async () => {
  const o = await open(), { p } = o; await check(o, mine); await p.click(".slo-l >> text=▶ You >> nth=0"); await p.click(".slo-fx >> nth=0"); await p.waitForFunction(() => PMTEST.nw().SLO.R.ph.some((q) => q.fx), null, { timeout: 30000 });
  const e = await p.evaluate(async () => { const S = PMTEST.nw().SLO, q = S.R.ph.find((x) => x.fx), b = q.fx, f = new File([new Uint8Array(1)], "x"), d = b.getChannelData(0), sr = b.sampleRate, out = []; for (const x of q.X) { if (x.len < 0.35) continue; const a = Math.round((x.a - q.a + 0.25 + x.len * 0.5) * sr), W = 1600; let best = 1e9, k = 0; const D = []; for (let L = 60; L < 600; L++) { let s = 0, e = 0; for (let i = 0; i < W; i++) { const z = d[a + i] - d[a + i + L]; s += z * z; e += d[a + i] ** 2 + d[a + i + L] ** 2; } D[L] = s / (e || 1); } const mn = Math.min(...D.slice(60)); for (let L = 61; L < 599; L++) if (D[L] < mn + 0.05 && D[L] <= D[L - 1] && D[L] <= D[L + 1]) { const den = D[L - 1] - 2 * D[L] + D[L + 1]; k = L + (den ? 0.5 * (D[L - 1] - D[L + 1]) / den : 0); break; } const m = 69 + 12 * Math.log2(sr / k / 440); out.push([x.want, x.kind, Math.round((m - x.want) * 100)]); } return out; });
  assert.ok(e.some((x) => x[1] !== "ok")); e.forEach((x) => assert.ok(Math.abs(x[2]) <= 25, JSON.stringify(e))); assert.deepStrictEqual(o.errs, []);
});
test("singing that sits low all the way is measured against my own tuning, and I can switch to the piano", async () => {
  const o = await open(), { p } = o; await check(o, low); let r = await R(p); assert.strictEqual(r.use, "own"); assert.ok(Math.abs(r.tun + 30) <= 6, r.tun); assert.ok(r.s >= 95, r.s); assert.ok(r.B.low > 20, JSON.stringify(r.B)); await p.click("#slo-tun"); r = await R(p); assert.strictEqual(r.use, "piano"); assert.ok(r.s < 50 && r.flat > 20, JSON.stringify([r.s, r.flat])); await p.click("#slo-tun"); assert.strictEqual((await R(p)).use, "own"); assert.strictEqual((await stored(p)).slo.length, 1);
});
test("a clean recording gets no made-up mistakes, silence and broken files say so", async () => {
  const o = await open(), { p } = o; await check(o, clean); const r = await R(p); assert.ok(r.s >= 97, JSON.stringify(r)); await check(o, quiet); assert.match(await txt(p, "#slo-err"), /didn't hear enough singing/); const f = path.join(os.tmpdir(), process.pid + "bad.wav"); fs.writeFileSync(f, "nope"); await p.setInputFiles("#slo-f", f); await p.waitForFunction(() => /couldn't read/.test((document.getElementById("slo-err") || {}).textContent || "")); assert.deepStrictEqual(o.errs, []);
});
test("singing an off note back: in tune counts, flat is told", async () => {
  const o = await open(), { p } = o; await mic(p); await check(o, mine); await p.click("#slo-go"); await p.waitForFunction(() => /Your turn/.test((document.getElementById("slo-say") || {}).textContent || ""), null, { timeout: 30000 });
  const tone = (d) => p.evaluate((x) => { const ac = PMTEST.cn().ac(), P = PMTEST.nw().SLO.P; if (!window.OSC) { const q = window.OSC = ac.createOscillator(), g = ac.createGain(); q.type = "sawtooth"; g.gain.value = 0.2; q.connect(g); g.connect(MICD); q.start(); } OSC.frequency.value = 440 * 2 ** ((P.L[P.i] + x - 69) / 12); }, d);
  await tone(-0.5); await p.waitForFunction(() => /bit flat/.test(document.getElementById("slo-say").textContent)); await o.shot("#slo-sing", "solo-sing"); await tone(0); await p.waitForFunction(() => PMTEST.nw().SLO.P.got === 1); await p.click("#slo-sing >> text=Stop"); assert.strictEqual(await p.evaluate(() => PMTEST.nw().SLO.P), null); assert.deepStrictEqual(o.errs, []);
});
test("the button on the main screen opens it, and it goes on to Vocal studio", async () => {
  const o = await open(), { p } = o; await o.tab("free"); await p.click("#slo-free"); await p.waitForSelector("#slo-box[open] #slo-f", { state: "attached" }); assert.strictEqual(await p.evaluate(() => document.getElementById("panel-compare").hidden), false); await check(o, mine); await p.click("#slo-vfx"); await p.waitForFunction(() => !document.getElementById("panel-vfx").hidden && /My Song/.test(document.getElementById("panel-vfx").textContent), null, { timeout: 30000 }); assert.deepStrictEqual(o.errs, []);
});
