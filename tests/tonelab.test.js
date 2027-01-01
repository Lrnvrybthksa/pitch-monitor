/* Tone lab: tone map, best effects, songs that suit me, one line two ways, tone over time, style workouts, and opening a pair safely. */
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
  const f = path.join(os.tmpdir(), process.pid + "y-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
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


const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tall = async (p, f) => { await p.setViewportSize({ width: 390, height: 1900 }); await f(); await p.setViewportSize({ width: 390, height: 844 }); };

test("the rules: what a line is called, which effects win, which songs suit me, what changed between two ways, and a style's workout", async () => {
  const { p, errs } = await open(); const r = await p.evaluate(() => { const X = PMTEST.pw(), m = { hnr: 14, lo: -8, pr: -16, lv: -20 }, K = (o) => X.tlbKind({ ...m, ...o }, m), me = { lo: -8, pr: -16, ai: -35, hnr: 14, ring: -16, dyn: 12, sc: 20, phr: 3 }, my = X.mtyFit(me), C = { id: "a", s: 80 }, rg = { lo: 50, hi: 70 }, at = (n) => Array(300).fill(n), D = Date, mk = (d, pr) => ({ d: +new D(2026, d, 5), k: "z" + d, n: "S", v: { ...me, pr } });
    const CO = PMTEST.ca().CO, t0 = X.tovPts().length; CO.mty = [mk(8, -25), mk(9, -20), mk(10, -10)]; const T = X.tovPts();
    return { k: [K({}), K({ hnr: 8 }), K({ lo: -15 }), K({ lo: -1, pr: -21 }), K({ lv: -14 }), K({ hnr: 12.5, lv: -18.5 })], same: X.fxbRate(me, me, my, my[0].g[3]), off: X.fxbRate(me, { ...me, lo: -30, pr: -2, hnr: 5, ai: -16 }, my, "phone"), in: X.sutRate(C, null, [], rg, at(60)), out: X.sutRate(C, null, [], rg, at(70)), bare: X.sutRate(C, null, [], null, null).s, d: X.twoDiff({ lv: -30, hnr: 10 }, { lv: -20, hnr: 14 }).map((x) => x.t), none: X.twoDiff({ lv: -30 }, { lv: -29 }).length, t0, T: [T.u, T.length, T[0].v.br < T[2].v.br], W: X.MTY_G.map((g) => { const S = X.stwMake(g, null), Z = X.stwMake(g, { v: me }); return [S.length, Z.length, new Set(S.map((x) => x.n)).size]; }), pb: X.stwMake(X.MTY_G.find((g) => g[0] === "Power ballad"), { v: { ...me, dyn: 3 } }).map((x) => x.why).join(" ") }; });
  assert.deepStrictEqual(r.k, ["", "airy", "thin", "warm", "strong", ""]); assert.ok(r.same.me === 100 && r.same.by && r.same.s > r.off.s + 30, JSON.stringify([r.same, r.off])); assert.ok(r.in.s > r.out.s && /comfortable/.test(r.in.why.join()) && /edge of your range/.test(r.out.but), JSON.stringify([r.in, r.out])); assert.strictEqual(r.bare, 80); assert.deepStrictEqual([r.d, r.none], [["much louder", "clearer"], 0]); assert.deepStrictEqual([r.t0, r.T], [0, ["month", 3, true]]);
  r.W.forEach((w) => assert.ok(w[0] >= 3 && w[1] >= 3 && w[0] <= 4 && w[2] === w[0], JSON.stringify(r.W))); assert.match(r.pb, /soft to loud/); assert.deepStrictEqual(errs, []);
});

test("Compare maps a cover line by line, and My sound ranks my songs, charts my tone and starts a style workout", async () => {
  const { p, errs, tab, load, now, shot } = await open(); await load("#cp-f1", orig); await wait(p, "cp-msg", /Original ready/); await load("#cp-f2", mine); await now("Cover 1"); await p.click("#cptb-sound"); await p.click("#tmp-go"); await p.waitForSelector("#tmp-bar", { timeout: 60000 }); assert.ok(await p.locator(".tmp-l").count() >= 3); await p.locator(".tmp-l").first().click(); assert.ok(await fits(p)); await tall(p, () => shot("#tmp-box", "tmp"));
  const all = await p.locator(".tmp-l").count(); await p.locator("#tmp-box button[aria-pressed]").first().click(); assert.ok(await p.locator(".tmp-l").count() <= all); assert.strictEqual(await p.getAttribute("#tmp-box button[aria-pressed]", "aria-pressed"), "true");
  await p.evaluate(() => { const CO = PMTEST.ca().CO, v = { lo: -8, pr: -16, ai: -35, hnr: 14, ring: -16, dyn: 12, vib: 0.4, sc: 20, phr: 3 }; [0, 1, 2, 3].forEach((i) => CO.mty.push({ d: +new Date(2026, 6 + i, 3), k: "q" + i, n: "Song " + i, v: { ...v, pr: -24 + i * 4, hnr: 10 + i * 2 } })); }); await tab("coach"); await p.click('[data-cot="sound"]');
  await p.click("#tlb-suit summary"); await p.click("#sut-go"); await p.waitForSelector(".sut-r"); assert.match(await p.textContent(".sut-r"), /My Song.*%/); await p.click("#tlb-time summary"); await p.waitForSelector(".tov-r"); assert.ok(await p.locator(".tov-r").count() >= 6); assert.match(await p.textContent("#tlb-time"), /biggest change since/); await p.click("#tlb-style summary"); await p.waitForSelector("#stw-p"); await p.selectOption("#stw-p", "Bolero"); assert.match(await p.textContent("#stw-l"), /Lip trill fifth slide.*Bolero: tender rise/); assert.ok(await fits(p)); await p.setViewportSize({ width: 390, height: 3200 }); await shot("#tlb-box", "tlb"); await p.setViewportSize({ width: 390, height: 844 });
  await p.click("#stw-go"); await p.waitForSelector("#dp-bar, [role=dialog]"); assert.deepStrictEqual(errs, []);
});

test("one line sung two ways through the mic: it hears the second was louder, and tells the coach", async () => {
  const W = [60, 64, 62, 65, 64, 60].map((m, i) => ({ v: "aeiao"[i % 5], m, d: 0.55 })), a = sing(W).y, two = wavFile("two", Float32Array.from([...a, ...a].map((v) => v * 0.6))), { p, errs, tab, shot } = await open({ mic: two }); await tab("coach"); await p.click('[data-cot="sound"]'); await p.click("#tlb-two summary"); assert.ok(await p.isDisabled("#two-r1")); await p.click("#two-r0"); await p.waitForSelector("#two-end"); await p.waitForTimeout(5000); await p.click("#two-end"); await p.waitForFunction(() => { const W = PMTEST.pw().TLB.W; return W && W.T[0]; }, null, { timeout: 40000 }); await p.waitForSelector("#two-r1:not([disabled])");
  /* the second one is the same recording, four times as strong */
  await p.evaluate(() => { const X = PMTEST.pw(), b = X.TLB.W.T[0].b, c = new AudioBuffer({ length: b.length, numberOfChannels: 1, sampleRate: b.sampleRate }); c.copyToChannel(b.getChannelData(0).map((v) => v * 4), 0); return X.twoKeep(1, c); }); assert.match(await p.textContent("#two-out"), /The second time was much louder.*That's the change/); assert.match((await p.evaluate(() => PMTEST.pw().mtyTell())).join(" "), /soft, then powerful \(the change was clear\)/); assert.ok(await fits(p)); await shot("#tlb-two", "two"); assert.deepStrictEqual(errs, []);
});

test("Vocal studio ranks every effect on my voice, and a natural one beats the telephone", async () => {
  const { p, errs, tab, shot } = await open(); await tab("vfx"); await p.setInputFiles("#vf-file", mine); await p.waitForFunction(() => PMTEST.vf().VF.tracks.length === 1 && !PMTEST.vf().VF.busy); await p.click('[data-k="tb-sound0"]'); await p.click("text=🏆 Best effects for my voice"); await p.waitForFunction(() => PMTEST.pw().TLB.fx && PMTEST.pw().TLB.fx.L, null, { timeout: 90000 });
  const L = await p.evaluate(() => PMTEST.pw().TLB.fx.L.map((q) => [q.id, q.s, q.me])), at = (k) => L.findIndex((q) => q[0] === k); console.log(JSON.stringify(L)); assert.strictEqual(L.length, await p.evaluate(() => Object.keys(PMTEST.pw().VF_FX).length - 1)); assert.ok(at("phone") > 5 && at("natural") < at("phone")); assert.ok(await fits(p)); await tall(p, () => shot("#vf-best", "fxb"));
  await p.locator("#vf-best .fxb-r >> text=Hear it").first().click(); await p.locator("#vf-best .fxb-r >> text=Use it").first().click(); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks[0].fx), L[0][0]); assert.match((await p.evaluate(() => PMTEST.pw().mtyTell())).join(" "), /Effects that suit my voice best/); assert.deepStrictEqual(errs, []);
});

test("opening a pair that gets stuck tries again by itself, and says where it stopped if it still can't", async () => {
  const { p, errs, load, now } = await open(); await load("#cp-f1", orig); await wait(p, "cp-msg", /Original ready/); await load("#cp-f2", mine); await now("Cover 1");
  const go = (n) => p.evaluate((n) => { const X = PMTEST.pw(), A = AudioContext.prototype, d = window.__d || (window.__d = BaseAudioContext.prototype.decodeAudioData); X.OPN.wait = 2500; let k = 0; BaseAudioContext.prototype.decodeAudioData = function (...a) { if (k++ < n) return new Promise(() => {}); return d.apply(this, a); }; X.CP.a = X.CP.ta = null; const C = Object.values(X.SGC.d)[0]; X.sgcCompare(C, C.c[0]); }, n);
  await go(1); await p.waitForFunction(() => /Trying once more/.test(document.body.textContent)); await p.waitForFunction(() => { const X = PMTEST.pw(); return X.CP.ta && X.CP.tb && X.SGC.cur; }, null, { timeout: 40000 }); await p.waitForSelector("#cp-main", { state: "visible" });
  await go(99); await p.waitForSelector("#opn-again", { timeout: 20000 }); assert.match(await p.textContent("#cp-msg"), /Couldn't open “.*My Song”. It stopped at: Reading .*Try again/); await p.evaluate(() => { BaseAudioContext.prototype.decodeAudioData = window.__d; }); await p.click("#opn-again"); await p.waitForFunction(() => { const X = PMTEST.pw(); return X.CP.ta && X.CP.tb && X.SGC.cur; }, null, { timeout: 40000 }); assert.deepStrictEqual(errs, []);
});
