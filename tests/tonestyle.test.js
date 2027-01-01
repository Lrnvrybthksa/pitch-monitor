/* My tone and style: how a voice sounds and delivers in words, music that suits it, and what an effect does to the tone. */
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

test("the styles: every groove and effect is there, each style is its own nearest, and the words follow the numbers", async () => {
  const { p, errs } = await open(); const r = await p.evaluate(() => { const X = PMTEST.pw(), K = [["pr", -34, 0], ["hnr", 3, 24], ["ring", -30, -5], ["dyn", 2, 26], ["vib", 0, 1], ["sc", 0, 60], ["phr", 1.2, 6]], of = (T) => Object.fromEntries(K.map((k, i) => [k[0], k[1] + (k[2] - k[1]) * T[i]]));
    return { miss: X.MTY_G.filter((g) => !X.styleByName(g[2]) || !X.VF_FX[g[3]]).map((g) => g[0]), self: X.MTY_G.filter((g) => X.mtyFit(of(g.slice(4)))[0].n !== g[0]).map((g) => g[0]), s: X.mtyFit(of(X.MTY_G[0].slice(4)))[0].s, soft: X.mtyWords(of([0.2, 0.1, 0.2, 0.2, 0.1, 0.7, 0.4])), big: X.mtyWords(of([0.8, 0.9, 0.9, 0.9, 0.9, 0.1, 0.9])), belt: X.mtyFit(of([0.65, 0.9, 0.9, 0.95, 0.8, 0.4, 0.9])).map((f) => f.n), air: X.mtyFit(of([0.25, 0.1, 0.15, 0.2, 0.1, 0.5, 0.5]))[0], few: X.mtyFit({ pr: -10 }).length, none: X.mtyNow() }; });
  assert.deepStrictEqual([r.miss, r.self, r.s, r.few, r.none], [[], [], 100, 0, null]); assert.match(r.soft[0], /warm, airy and soft-edged/); assert.match(r.soft[1], /close and even.*lots of slides.*held straight/); assert.match(r.big[0], /bright, clear and ringing/); assert.match(r.big[1], /dramatic.*landed cleanly.*vibrato on most/);
  assert.strictEqual(r.belt[0], "Power ballad"); assert.strictEqual(r.air.n, "Dream pop"); assert.ok(r.air.why.length === 2, JSON.stringify(r.air)); assert.deepStrictEqual(errs, []);
});

test("my covers are listened to, my profile says what fits, Compare sets me next to the singer, and it travels in the backup", async () => {
  const { p, errs, tab, load, now, shot } = await open(); await load("#cp-f1", orig); await wait(p, "cp-msg", /Original ready/); await load("#cp-f2", mine); await now("Cover 1");
  await tab("coach"); await p.click('[data-cot="sound"]'); assert.match(await p.textContent("#mty-box"), /I listen to your covers/); await p.click("#mty-go"); await p.waitForFunction(() => PMTEST.ca().CO.mty.length === 1 && !PMTEST.pw().MTY.on, null, { timeout: 60000 }); const v = await p.evaluate(() => PMTEST.ca().CO.mty[0].v); ["pr", "hnr", "ring", "dyn", "sc", "phr"].forEach((k) => assert.ok(Number.isFinite(v[k]), k + JSON.stringify(v)));
  const T = await p.textContent("#mty-box"); assert.match(T, /Your tone: .*How you tell it: .*Music that fits you now.*Think of/); assert.strictEqual(await p.locator("#mty-box .mty-g").count(), 4); assert.strictEqual(await p.$("#mty-go"), null, "nothing left to listen to"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.setViewportSize({ width: 390, height: 2200 }); await shot("#mty-box", "mty"); await p.setViewportSize({ width: 390, height: 844 });
  assert.match((await p.evaluate(() => PMTEST.pw().mtyTell()))[0], /My tone and style \(from 1 recording, estimates\): tone .*Styles nearest/);
  /* the same reading from Compare replaces this one instead of counting twice */
  await tab("compare"); await p.click("#cptb-sound"); await p.click("#sdx-go"); await p.waitForSelector("#mty-cmp", { timeout: 60000 }); assert.match(await p.textContent("#mty-cmp"), /The originalTone: .*Delivery: .*YouTone: /); assert.strictEqual(await p.evaluate(() => PMTEST.ca().CO.mty.length), 1); await shot("#mty-cmp", "mtycmp"); await p.click("#mty-cmp button"); assert.ok(await p.isVisible("#mty-box"));
  const M = await p.evaluate(() => { const a = { eh: [{ d: 1 }], mty: [{ d: 5, k: "x", n: "X", v: {} }], snt: [{ d: 3, v: { hnr: 9 } }] }, b = { eh: [{ d: 1 }], mty: [{ d: 4, k: "x", n: "X", v: {} }, { d: 2, k: "y", n: "Y", v: {} }], snt: [{ d: 3, v: { hnr: 9 } }, { d: 7, v: { hnr: 11 } }] }, r = JSON.parse(JSON.stringify(PMTEST.pw().bkMix("pm.coach", JSON.stringify(a), JSON.stringify(b)))), q = typeof r === "string" ? JSON.parse(r) : r; return [q.mty.map((x) => x.k), q.snt.map((x) => x.d)]; }); assert.deepStrictEqual(M, [["y", "x"], [3, 7]]);
  await p.click("#mty-box .mty-g button"); assert.strictEqual(await p.evaluate(() => document.querySelector('button[data-mode="jam"]').getAttribute("aria-pressed") || document.querySelector('button[data-mode="jam"]').className.includes("on") + ""), "true"); assert.deepStrictEqual(errs, []);
});

test("Vocal studio: a natural sound stays mine, a telephone doesn't, and a change asks to listen again", async () => {
  const { p, errs, tab, shot } = await open(); await tab("vfx"); await p.setInputFiles("#vf-file", mine); await p.waitForFunction(() => PMTEST.vf().VF.tracks.length === 1 && !PMTEST.vf().VF.busy); await p.click('[data-k="tb-sound0"]');
  const hear = async () => { await p.waitForFunction(() => PMTEST.pw().MTY.r, null, { timeout: 60000 }); return p.evaluate(() => ({ r: PMTEST.pw().MTY.r, you: +/(\d+)%/.exec(document.getElementById("mtt-you").textContent)[1], t: document.getElementById("vf-tone").textContent })); };
  await p.click("text=🎨 What this does to my tone"); const a = await hear(); assert.ok(a.you >= 60, "natural " + a.you); assert.match(a.t, /As you recorded it: .*Now: .*Brightness/); await p.setViewportSize({ width: 390, height: 1500 }); await shot("#vf-tone", "mtt"); await p.setViewportSize({ width: 390, height: 844 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.evaluate(() => { PMTEST.vf().VF.tracks[0].fx = "phone"; PMTEST.vf().vfCards(); }); assert.match(await p.textContent("#vf-tone"), /You changed this voice since I listened/); await p.click("#vf-tone >> text=Listen again"); const b = await hear(); assert.ok(b.you < a.you - 10, a.you + " " + b.you); assert.ok(b.r.c.pr > b.r.a.pr + 2 && b.r.c.lo < b.r.a.lo - 6, JSON.stringify(b.r));
  await p.evaluate(() => { const T = PMTEST.vf().VF.tracks[0]; T.fx = "none"; T.clean = "off"; PMTEST.vf().vfCards(); }); await p.click("#vf-tone >> text=Listen again"); assert.strictEqual((await hear()).you, 100, "nothing changed, nothing lost"); await p.click("#vf-tone >> text=Close"); assert.ok(await p.isHidden("#vf-tone")); assert.deepStrictEqual(errs, []);
});
