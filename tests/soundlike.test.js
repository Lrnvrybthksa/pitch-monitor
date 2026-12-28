/* Sound: how a voice differs from the original's (warmth, brightness, breath, echo), an effect that gets closer, the 20-second
   sound test, and trying effects one after another. */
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
  const f = path.join(os.tmpdir(), process.pid + "x-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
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
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });



test("me next to the original: the effect gets closer, plays in step, is saved, and dresses my cover in Vocal studio", async () => {
  const { p, errs, load, now, shot } = await open(); await p.click("#cptb-sound", { force: true }).catch(() => {}); await load("#cp-f1", orig); await wait(p, "cp-msg", /Original ready/); await load("#cp-f2", mine); await now("Cover 1"); await p.click("#cptb-sound"); await p.click("#sdx-go"); await p.waitForSelector("#sdx-cmp", { timeout: 60000 });
  const r = await p.evaluate(async () => { const X = PMTEST.pw(), r = X.SDX.r, CP = PMTEST.ca().CP, w = await X.sdxThru(CP.b.buf, [0, CP.b.buf.duration], r.P), f = await X.sdxRead(w, CP.tb, CP.hop); let a = 0, b = 0; const x = CP.b.buf.getChannelData(0); for (const v of x) a += v * v; for (const c of [0, 1]) for (const v of w.getChannelData(c)) b += v * v; return { O: r.O, A: r.A, f, m: r.m, mf: r.f, x: Object.values(PMTEST.vf().SGC.d)[0].c[0].snd, db: 10 * Math.log10(b / a), same: X.sdxLike(r.O, r.O) }; });
  for (const [k, by] of [["pr", 2], ["ai", 2.5], ["wet", 6]]) { assert.ok(Math.abs(r.O[k] - r.A[k]) > 3, k + " starts apart " + JSON.stringify(r)); assert.ok(Math.abs(r.O[k] - r.f[k]) < by, k + " gets there " + r.O[k] + " " + r.f[k]); }
  assert.strictEqual(r.same, 100); assert.ok(r.mf > r.m + 10, r.m + " -> " + r.mf); assert.strictEqual(r.x, r.m, "kept on the song card"); assert.ok(Math.abs(r.db) < 4.5, "as loud as before " + r.db);
  const T = await p.textContent("#sdx-cmp"); assert.match(T, /Brightnessthe original is (a bit|much) brighter/); assert.match(T, /Echo and roomthe original is much more echoey/); assert.match(await p.textContent("#sdx-fx"), /brightness.*echo|brightness.*(hall|room)/); assert.match(await p.textContent("#sdx-tips"), /The original is brighter/); await p.setViewportSize({ width: 390, height: 2300 }); await shot("#cpt-sound", "snd"); await p.setViewportSize({ width: 390, height: 844 });
  /* listening: one loop, three buttons */
  const on = () => p.evaluate(() => [...document.querySelectorAll("#sdx-hear [data-sdx]")].map((b) => b.getAttribute("aria-pressed")).join()); await p.click('[data-sdx="m"]'); await p.waitForFunction(() => PMTEST.pw().SDX.nd); const nd = await p.evaluate(() => { window.__nd = PMTEST.pw().SDX.nd; return __nd.ln; }); assert.ok(nd[1] - nd[0] > 2); await p.click('[data-sdx="f"]'); await p.waitForTimeout(250); assert.strictEqual(await on(), "false,false,true"); assert.deepStrictEqual(await p.evaluate(() => [__nd === PMTEST.pw().SDX.nd, __nd.g.f.gain.value > 0.05, __nd.g.m.gain.value < 0.01]), [true, true, true]);
  await p.click('#sdx-hear button:has-text("Another line")'); await p.waitForFunction((a) => PMTEST.pw().SDX.nd && PMTEST.pw().SDX.nd.ln[0] !== a, nd[0]); await p.click('[data-sdx="f"]'); assert.strictEqual(await p.evaluate(() => !!PMTEST.pw().SDX.nd), false); await p.click('[data-sdx="o"]'); await p.waitForFunction(() => PMTEST.pw().SDX.nd); await p.click("#cptb-listen"); assert.strictEqual(await p.evaluate(() => !!PMTEST.pw().SDX.nd), false, "another tab stops it"); await p.click("#cptb-sound");
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.click("text=★ Save this effect"); await p.click("#sdx-use"); await p.waitForFunction(() => PMTEST.vf().VF.tracks.length === 1 && !PMTEST.vf().VF.busy); const S = await p.evaluate(() => { const T = PMTEST.vf().VF.tracks[0], F = JSON.parse(localStorage["pm.fx"]); return [T.fx, Object.keys(F).map((k) => "my:" + k), Object.values(F)[0].n]; }); assert.deepStrictEqual([S[1].length, S[0]], [1, S[1][0]]); assert.match(S[2], /^Like .*My Song/);
  /* trying effects one after another, on one line */
  await p.click('[data-k="tb-sound0"]'); await p.waitForSelector("text=🎧 Try effects on one line"); await p.click("text=🎧 Try effects on one line"); await p.waitForSelector("#ety-all", { timeout: 40000 }); if (process.env.SHOT) await shot("#vf-try", "try"); await p.evaluate(() => { const E = PMTEST.pw().ETY; E.L[0] = [E.L[0][0], E.L[0][0] + 0.3]; }); await p.click("#ety-all"); await p.waitForFunction(() => PMTEST.pw().ETY.on === "warm", null, { timeout: 9000 }); await p.click("#ety-all"); assert.strictEqual(await p.evaluate(() => PMTEST.pw().ETY.nd), null);
  await p.click('[data-ety="ballad"]'); await p.waitForFunction(() => PMTEST.pw().ETY.nd); await p.click("#ety-use"); assert.deepStrictEqual(await p.evaluate(() => [PMTEST.vf().VF.tracks[0].fx, PMTEST.pw().ETY.nd, document.getElementById("vf-try").hidden]), ["ballad", null, true]); assert.deepStrictEqual(errs, []);
});

test("measure my sound: twenty seconds at the mic, then a file, side by side", async () => {
  const { p, errs, tab } = await open(); const x = sing(WL.map((w) => ({ ...w, m: w.m - 5, d: w.d * 1.4 }))).y;
  await p.evaluate((b64) => { const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), d = new Float32Array(raw.buffer); let C, D; navigator.mediaDevices.getUserMedia = async () => { if (!C) { C = new AudioContext({ sampleRate: 44100 }); D = C.createMediaStreamDestination(); const B = C.createBuffer(1, d.length, 44100), s = C.createBufferSource(); B.getChannelData(0).set(d); s.buffer = B; s.loop = true; s.connect(D); s.start(); } await C.resume(); return D.stream.clone(); }; }, Buffer.from(Float32Array.from(x).buffer).toString("base64"));
  await tab("coach"); await p.click('[data-cot="sound"]'); await p.click("#snt-go"); await p.waitForFunction(() => /Sing!/.test((document.getElementById("snt-msg") || {}).textContent)); await p.waitForFunction(() => PMTEST.pw().SNT.on === 0 && PMTEST.ca().CO.snt.length === 1, null, { timeout: 60000 }); const A = await p.evaluate(() => PMTEST.ca().CO.snt[0].v); ["lo", "pr", "ring", "hnr", "dyn", "wob", "steady"].forEach((k) => assert.ok(Number.isFinite(A[k]), k + JSON.stringify(A)));
  assert.match(await p.textContent("#toggle"), /Start/, "the mic is off again"); assert.ok(await p.locator(".snt-k").count() >= 4);
  /* the same voice, breathier and duller, from a file */
  const y = tilt(x, 0.35).map((v, i) => v + (Math.abs(x[i]) > 0.001 ? rnd() * 0.03 : 0)); await p.setInputFiles("#snt-file", wavFile("second", y)); await p.waitForFunction(() => PMTEST.ca().CO.snt.length === 2, null, { timeout: 60000 }); const B = await p.evaluate(() => PMTEST.ca().CO.snt[1].v); assert.ok(B.hnr < A.hnr - 2 && B.ring < -30, JSON.stringify([A, B])); await p.waitForSelector("#snt-box .snt-k svg"); assert.match(await p.textContent("#snt-box"), /thin mark is the time before/);
  if (process.env.SHOT) { await p.setViewportSize({ width: 390, height: 1900 }); await (await p.$("#snt-box")).screenshot({ path: process.env.SHOT + "snt.png" }); await p.setViewportSize({ width: 390, height: 844 }); } assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click("#snt-go"); await p.waitForFunction(() => PMTEST.pw().SNT.on === 1); await tab("free"); await p.waitForFunction(() => PMTEST.pw().SNT.on === 0); assert.strictEqual(await p.evaluate(() => PMTEST.ca().CO.snt.length), 2, "leaving saves nothing"); assert.deepStrictEqual(errs, []);
});
