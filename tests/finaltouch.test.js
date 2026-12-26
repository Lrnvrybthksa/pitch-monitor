/* Vocal studio: the finishing touch (loudness of the saved mix) and the newer effects, movements and moments. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");

const sr = 44100;
let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
/* a made-up singer: a buzzing source through three vowel resonances, with vibrato */
function sing(notes) {
  const y = new Float32Array(Math.round(notes.reduce((s, x) => s + x.d, 0) * sr)), F = [700, 1200, 2600], z = F.map(() => [0, 0]); let ph = 0, p = 0, g0 = 0;
  for (const N of notes) for (let i = 0, L = Math.round(N.d * sr); i < L; i++, p++) {
    const t = i / sr; ph = (ph + 440 * 2 ** ((N.m + (N.e || 0) + 0.25 * Math.sin(2 * Math.PI * 5.5 * t) - 69) / 12) / sr) % 1;
    const g = ph < 0.6 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.6)) : Math.cos(Math.PI * (ph - 0.6) / 0.8), v = (g - g0) * 8 + 0.01 * rnd(); g0 = g; let o = 0;
    F.forEach((f, k) => { const r = Math.exp(-Math.PI * (80 + k * 40) / sr), w = v + 2 * r * Math.cos(2 * Math.PI * f / sr) * z[k][0] - r * r * z[k][1]; z[k][1] = z[k][0]; z[k][0] = w; o += w * (1 - r) * (1 - k * 0.25); });
    y[p] = o * 0.6 * Math.min(1, t / 0.03, (N.d - t) / 0.04);
  }
  return y;
}
const tune = (V, amt, o) => ptCore(Object.assign({ V, sr, a4: 440, amt }, o));
const TUNE = [60, 62, 64, 65, 67, 69, 71, 72, 67, 64, 60], OFF = [0.3, -0.35, 0.4, -0.2, 0.35, -0.4, 0.25, -0.3, 0.4, -0.38, 0.3];
/* average miss per note, in cents */
function miss(v, notes) { const P = tune(v, "light", { want: 1 }).pitch; let t = 0, s = 0; for (const N of notes) { const q = [...P.slice(Math.round((t + 0.2) * 100), Math.round((t + N.d - 0.08) * 100))].filter((x) => x > 0); s += Math.abs(q.reduce((x, y) => x + y, 0) / q.length - N.m) * 100; t += N.d; } return s / notes.length; }

async function open(args) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"].concat(args || []) }), p = await br.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort()));
  await p.goto(srv.url + "?test&nosw");
  return { p, errs, studio: () => p.evaluate(() => document.querySelector('button[data-mode="vfx"]').click()), close: async () => { await br.close(); srv.close(); } };
}
function wavFile(name, x) {
  const f = path.join(os.tmpdir(), "pm-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
const voice = sing(TUNE.map((m, i) => ({ m, e: OFF[i], d: 0.5 })));
const drum = new Float32Array(sr * 6).map((_, i) => { const t = i / sr, b = t % 0.5; return 0.7 * Math.exp(-b * 20) * Math.sin(2 * Math.PI * 55 * b) + 0.08 * Math.sin(2 * Math.PI * 165 * t) + 0.08 * Math.sin(2 * Math.PI * 220 * t); });
const shot = async (p, sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); };
/* loudness and highest point of what would be saved */
const saved = (p, what) => p.evaluate(async (w) => { const X = PMTEST.vf(), b = await X.vfRender(w), ch = [b.getChannelData(0), b.getChannelData(1)], K = X.vfK(ch, b.sampleRate); K.run(0, b.length); let pk = 0; ch.forEach((d) => d.forEach((v) => { pk = Math.max(pk, Math.abs(v)); })); return [K.done(), pk, b._lufs]; }, what);

test("the loudness meter reads what the standard says", async () => {
  const { p, close } = await open(); try {
    const r = await p.evaluate(() => [44100, 48000].map((r) => { const K = PMTEST.vf().vfK([0, 1].map(() => new Float32Array(r * 6).map((_, i) => (i < r * 4 ? 0.1 * Math.sin(2 * Math.PI * 997 * i / r) : 0))), r); K.run(0, r * 6); return K.done(); }));
    r.forEach((v) => assert.ok(Math.abs(v + 20) < 0.25, "a stereo tone at -20 dB reads -20, silence left out: " + v));
  } finally { await close(); }
});

test("finishing touch: one tap, as loud as streaming songs for quiet and loud mixes, never clipping, kept and undone", async () => {
  const { p, errs, studio, close } = await open(); try {
    await studio(); await p.setInputFiles("#vf-file", wavFile("vocals", voice)); await p.waitForSelector('[data-k="fx0"]'); await p.setInputFiles("#vf-file", wavFile("drums instrumental", drum)); await p.waitForSelector('[data-k="fx1"]'); await p.waitForTimeout(400);
    const off = await saved(p, "all"); assert.strictEqual(off[2], undefined); await p.click("#vf-fin"); assert.strictEqual(await p.getAttribute("#vf-fin", "aria-pressed"), "true"); await shot(p, "#vf-finbox", "fin");
    for (const vol of [100, 20]) { await p.evaluate((v) => PMTEST.vf().VF.tracks.forEach((T) => { T.vol = v; }), vol); for (const k of ["natural", "warm", "bright", "loud"]) { await p.selectOption("#vf-fins", k); const r = await saved(p, "all"), to = k === "loud" ? -10.5 : -14; assert.ok(Math.abs(r[0] - to) < 0.6 && r[1] < 0.9, k + " at " + vol + ": " + r.map((x) => x.toFixed(2))); } }
    /* what plays is about as loud as what's saved */
    const live = await p.evaluate(async () => { const X = PMTEST.vf(), L = await X.vfReady(X.VF.tracks), oc = new OfflineAudioContext(2, 44100 * 6, 44100), dk = X.vfDesk(oc, oc.destination, "natural", L); L.forEach((T) => X.vfChain(oc, dk, T, 0, 0)); const b = await oc.startRendering(), K = X.vfK([b.getChannelData(0), b.getChannelData(1)], 44100); K.run(0, b.length); return K.done(); }); assert.ok(Math.abs(live + 14) < 2.5, "live " + live);
    /* voices only, for another app, stays plain */
    assert.strictEqual((await saved(p, "voices"))[2], undefined);
    await p.waitForTimeout(500); const dl = p.waitForEvent("download"); await p.click("#vf-wav"); await dl; await p.waitForFunction(() => /Finished at -1\d\.\d LUFS/.test(document.getElementById("vf-finp").textContent));
    await p.click("#vf-play"); await p.waitForFunction(() => PMTEST.vf().VF.playing); await p.click("#vf-fin"); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.fin), ""); await p.waitForTimeout(600); assert.ok(await p.evaluate(() => PMTEST.vf().VF.playing), "it plays on"); await p.click("#vf-play"); await p.click("#vf-undo"); await p.waitForFunction(() => PMTEST.vf().VF.fin === "loud" && /finishing touch/.test(document.getElementById("vf-msg").textContent)); await p.waitForTimeout(500);
    await p.reload(); await studio(); await p.waitForSelector('[data-k="fx0"]'); assert.strictEqual(await p.inputValue("#vf-fins"), "loud"); assert.ok(await p.evaluate(() => PMTEST.up().bkRecs().then((r) => (r.out || r).vmix[0].fin === "loud"))); assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("a bouncing echo changes sides, an echo throw rings after the word, and the new movements move", async () => {
  const { p, errs, studio, close } = await open(); try {
    await studio(); await p.setInputFiles("#vf-file", wavFile("vocals", voice)); await p.waitForSelector('[data-k="fx0"]');
    const r = await p.evaluate(async () => {
      const X = PMTEST.vf(), T = (await X.vfReady([X.VF.tracks[0]]))[0], sr = 44100, blip = new AudioBuffer({ numberOfChannels: 1, length: sr * 3, sampleRate: sr }), d = blip.getChannelData(0); for (let i = 0; i < sr * 0.1; i++) d[i] = 0.3 * Math.sin(2 * Math.PI * 440 * i / sr);
      const run = async (o, s) => { const oc = new OfflineAudioContext(2, sr * s, sr), dk = X.vfDesk(oc, oc.destination); X.vfChain(oc, dk, Object.assign({}, T, o), 0, 0); const b = await oc.startRendering(); return [b.getChannelData(0), b.getChannelData(1)]; }, e = (x, a, b) => { let q = 0; for (let i = Math.round(a * sr); i < b * sr; i++) q += x[i] * x[i]; return q; };
      const B = await run({ buf: blip, fx: "my:cal", fxs: Object.assign({}, X.FX.bounce, { rg: 0 }), parts: undefined }, 2), side = [0.32, 0.62, 0.92].map((t) => 10 * Math.log10(e(B[0], t, t + 0.08) / e(B[1], t, t + 0.08)));
      const T2 = Object.assign({}, T, { fx: "none", vol: 40, parts: [{ a: 1.4, b: 2, fx: "@throw", amt: 100 }] }); X.VF.tracks.push(T2); await X.vfReady([T2]); X.VF.tracks.pop(); const Q = await run(T2, 6), W = await run(Object.assign({}, T2, { parts: undefined }), 6), df = Q[0].map((v, i) => v - W[0][i]), thr = [e(W[0], 1.4, 2), e(df, 1, 1.7), e(df, 1.8, 2.4), e(df, 3.3, 3.9)];
      const mv = {}; for (const m of ["pulse", "wobble", "spin"]) { const steady = new AudioBuffer({ numberOfChannels: 1, length: sr * 2, sampleRate: sr }); steady.getChannelData(0).forEach((_, i, x) => { x[i] = 0.2 * Math.sin(2 * Math.PI * 440 * i / sr); }); const S = await run({ buf: steady, fx: "none", mv: m, parts: undefined }, 2), L = [], D = []; for (let t = 0.3; t < 1.8; t += 0.025) { L.push(e(S[0], t, t + 0.025)); let z = 0, f = -1, l = 0; for (let i = Math.round(t * sr); i < (t + 0.025) * sr; i++) if (S[0][i] <= 0 && S[0][i + 1] > 0) { const x = i + S[0][i] / (S[0][i] - S[0][i + 1]); if (f < 0) f = x; else z++; l = x; } D.push(z * sr / (l - f)); } mv[m] = [10 * Math.log10(Math.max(...L) / Math.min(...L)), 1200 * Math.log2(Math.max(...D) / Math.min(...D))]; }
      return { side, thr, mv, n: Object.keys(X.FX).length };
    });
    assert.ok(r.side[0] > 6 && r.side[1] < -6 && r.side[2] > 6, "left, right, left: " + r.side.map((x) => x.toFixed(1))); assert.ok(r.thr[1] < 1e-3 * r.thr[0] && r.thr[2] > 0.05 * r.thr[0] && r.thr[3] > 1e-4 * r.thr[0] && r.thr[3] < r.thr[2] / 2, "throw " + r.thr); assert.ok(r.mv.pulse[0] > 6 && r.mv.wobble[1] > 8 && r.mv.wobble[0] < 1 && r.mv.spin[0] > 3, JSON.stringify(r.mv)); assert.strictEqual(r.n, 21);
    /* on the page: the throw has an end to set, and my own effect can bounce */
    await p.click('[data-k="tb-parts0"]'); await p.waitForSelector('[data-k="pt0n"]'); await p.selectOption('[data-k="pt0t"]', "last"); await p.selectOption('[data-k="pt0n"]', "@throw"); await p.click("text=＋ Add this part"); await p.waitForSelector('[data-k="pt0b0"]'); await shot(p, ".vf-card", "fxcard");
    await p.selectOption('[data-k="fx0"]', "+my"); await p.selectOption("#vfm-pp", "1"); await p.selectOption("#vfm-rt", "church"); await p.selectOption("#vfm-wb", "2.2"); await p.fill("#vfm-n", "Mine"); await p.click("text=Save my effect"); await p.waitForFunction(() => /^my:f/.test(PMTEST.vf().VF.tracks[0].fx)); assert.deepStrictEqual(await p.evaluate(() => { const P = PMTEST.vf().vfP(PMTEST.vf().VF.tracks[0]); return [P.pp, P.rt, P.wb]; }), [1, "church", 2.2]);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("a tidy track card: the main controls first, the rest behind four buttons that say what's on", async () => {
  const { p, errs, studio, close } = await open(); try {
    await p.setViewportSize({ width: 390, height: 844 }); await studio(); assert.ok(await p.isVisible("#vf-song") || await p.isVisible('label:has(#vf-file)'), "adding a file is in sight on an empty mix");
    await p.setInputFiles("#vf-file", [wavFile("vocals", voice), wavFile("second vocals", voice)]); await p.waitForSelector('[data-k="fx1"]'); assert.strictEqual(await p.evaluate(() => document.getElementById("vf-addbox").open), false); await p.waitForTimeout(500);
    const H = () => p.$eval(".vf-card", (e) => e.getBoundingClientRect().height); await shot(p, "#vf-list", "tidy"); assert.ok(await H() < 260, "short: " + await H()); assert.deepStrictEqual(await p.$$eval(".vf-card:first-child [data-k]", (x) => x.map((e) => e.getAttribute("data-k"))), ["fx0", "amt0", "vol0", "tb-pitch0", "tb-sound0", "tb-parts0", "tb-more0"]);
    /* one section at a time; closed again, the card says what's on */
    await p.click('[data-k="tb-pitch0"]'); await p.selectOption('[data-k="tune0"]', "light"); await p.click('[data-k="tb-sound0"]'); assert.strictEqual(await p.$('[data-k="tune0"]'), null); await p.selectOption('[data-k="form0"]', "0.88"); await p.waitForTimeout(500); await p.selectOption('[data-k="mv0"]', "pulse"); for (const k of ["clean0", "pan0"]) assert.ok(await p.isVisible('[data-k="' + k + '"]')); await shot(p, ".vf-card", "tidy-open");
    await p.waitForTimeout(500); await p.click("#vf-undo"); await p.waitForFunction(() => !PMTEST.vf().VF.tracks[0].mv); assert.ok(await p.isVisible('[data-k="mv0"]'), "undo leaves the section open"); await p.click('[data-k="tb-sound0"]'); assert.match(await p.textContent(".vf-card .vf-ons"), /^On: touch-up: light · voice: bigger and warmer$/); assert.match(await p.textContent('[data-k="tb-pitch0"]'), /•/); assert.doesNotMatch(await p.textContent('[data-k="tb-more0"]'), /•/);
    await p.click('[data-k="tb-more0"]'); await p.selectOption('[data-k="kind0"]', "music"); assert.strictEqual(await p.$('[data-k="tb-pitch0"]'), null, "music has no pitch section"); await p.click('[data-k="tb-parts0"]'); await p.waitForSelector('[data-k="pt0n"]');
    /* Play stays on screen while the cards scroll by */
    await p.evaluate(() => document.querySelectorAll(".vf-card")[1].scrollIntoView({ block: "end" })); await p.waitForTimeout(200); await p.evaluate(() => scrollBy(0, 150)); await p.waitForTimeout(150); const y = await p.$eval("#vf-play", (e) => e.getBoundingClientRect().top); assert.ok(y >= 0 && y < 60, "Play at " + y); await p.click("#vf-play"); await p.waitForFunction(() => PMTEST.vf().VF.playing);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});
