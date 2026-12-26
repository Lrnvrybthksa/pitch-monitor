/* Consonants (S, SH, CH, and T, K, P at the end), the pause before song feedback, and the daily log. */
const test = require("node:test"), assert = require("node:assert"), P = require("../pm-words.js"), { serve } = require("./helpers/server");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed";
/* a voice: pulses of air through the resonances of a mouth. F(t) gives the resonances at second t. */
function sing(f0, F, dur, sr) {
  sr = sr || 44100; const N = Math.round(dur * sr), y = new Float64Array(N), out = new Float32Array(N); let ph = 0, g = 1;
  for (let i = 0; i < N; i++) { ph += f0 * (1 + 0.008 * Math.sin(2 * Math.PI * 5.5 * i / sr)) / sr; ph %= 1; y[i] = ph < 0.4 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.4)) : ph < 0.56 ? Math.cos(Math.PI / 2 * (ph - 0.4) / 0.16) : 0; }
  for (let i = N - 1; i > 0; i--) y[i] -= y[i - 1];
  const st = [[0, 0], [0, 0], [0, 0], [0, 0]], bw = [70, 100, 150, 220];
  for (let i = 0; i < N; i++) { const f = F(i / sr), Q = [f[0], f[1], 2700 * f[2], 3500 * f[2]]; let v = y[i]; for (let k = 0; k < 4; k++) { const r = Math.exp(-Math.PI * bw[k] / sr), c = -r * r, b = 2 * r * Math.cos(2 * Math.PI * Q[k] / sr), o = (1 - b - c) * v + b * st[k][0] + c * st[k][1]; st[k][1] = st[k][0]; st[k][0] = o; v = o; } g = g * 16807 % 2147483647; out[i] = v; }
  let m = 0; for (const v of out) m = Math.max(m, Math.abs(v)); for (let i = 0; i < N; i++) { g = g * 16807 % 2147483647; out[i] = out[i] / m * 0.4 * Math.min(1, i / 800, (N - i) / 800) + (g / 2147483647 - 0.5) * 0.001; } return out;
}
const vow = (l, v, s) => [P.V[l][v][0] * s, P.V[l][v][1] * s, s];
const DAY = 864e5;
async function open() {
  const srv = await serve(), b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] }), c = await b.newContext({ permissions: ["microphone"], viewport: { width: 412, height: 900 }, deviceScaleFactor: 2 }), p = await c.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const c = window.__mic = window.__mic || new AudioContext({ sampleRate: 44100 }); await c.resume(); window.__out = c.createMediaStreamDestination(); return window.__out.stream; }; window.__sing = (a) => new Promise((ok) => { const b = __mic.createBuffer(1, a.length, 44100); b.getChannelData(0).set(a); const s = __mic.createBufferSource(); s.buffer = b; s.connect(__out); s.onended = ok; s.start(); }); });
  await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(700); await p.evaluate(() => { const C = PMTEST.wd().CO; C.wd = { lang: "en", s: 1.1, br: {} }; C.set.say = "off"; });
  const mic = (v, d) => p.evaluate((s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return __sing(new Float32Array(u.buffer)); }, Buffer.from(sing(165, () => vow("en", v, 1.1), d || 1.3).buffer).toString("base64"));
  const raw = (x) => p.evaluate((s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return __sing(new Float32Array(u.buffer)); }, Buffer.from(x.buffer).toString("base64"));
  return { p, raw, mic, vow: () => p.evaluate(() => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="skills"]').click(); document.querySelector('[data-sk="vow"]').click(); }), shot: async (n) => { if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + n + ".png", fullPage: true }); }, text: (s) => p.$eval(s, (e) => e.textContent), end: async () => { await b.close(); srv.close(); assert.deepStrictEqual(errors, []); } };
}
/* hiss: noise around one height */
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
function hiss(f, d, lev) { const n = Math.round(d * 44100), x = new Float32Array(n), R = 0.88, B = 2 * R * Math.cos(2 * Math.PI * f / 44100), C = -R * R; let p = 0, q = 0, m = 0; for (let i = 0; i < n; i++) { const v = rnd() + B * p + C * q; q = p; p = v; x[i] = v; m = Math.max(m, Math.abs(v)); } for (let i = 0; i < n; i++) x[i] *= (lev || 0.12) / m * Math.min(1, i / 300, (n - i) / 300); return x; }
const quiet = (d) => { const x = new Float32Array(Math.round(d * 44100)); for (let i = 0; i < x.length; i++) x[i] = rnd() * 0.0006; return x; }, join = (...a) => { const o = new Float32Array(a.reduce((n, x) => n + x.length, 0)); let n = 0; a.forEach((x) => { o.set(x, n); n += x.length; }); return o; };
const S = 6500, SH = 3000, cal = { s: 6400, sh: 3400 }, ah = (d) => sing(165, () => vow("en", "ah", 1.1), d || 1), t = () => join(quiet(0.08), hiss(4500, 0.03, 0.1));
test("which consonants a word starts and ends with", () => {
  const E = (w, l) => { const e = P.wordEnds(w, l || "en"); return e.a + "-" + e.z; };
  assert.deepStrictEqual(["night", "light", "stop", "shine", "voice", "wish", "church", "love", "through", "though", "enough", "me", "day", "walked", "back", "Christmas", "once", "don't"].map((w) => E(w)), ["n-t", "l-t", "s-p", "sh-n", "v-s", "w-sh", "ch-ch", "l-v", "th-", "th-", "-f", "m-", "d-", "w-t", "b-k", "k-z", "w-s", "d-t"]);
  assert.deepStrictEqual(["luz", "cielo", "corazón", "noche", "dios"].map((w) => E(w, "es")), ["-s", "s-", "-n", "-", "-s"]);
});
test("hears a dropped, long or swapped consonant, and says nothing when it can't tell", () => {
  const J = (x, a, z, c) => { const r = P.consJudge(x, 44100, { a, z }, c === undefined ? cal : c); return [r.a.st, r.z.st]; }, w = (a, z) => join(quiet(0.4), a, ah(), z, quiet(0.5)), no = quiet(0.01);
  assert.deepStrictEqual(J(w(no, t()), "", "t"), ["", "ok"]); assert.deepStrictEqual(J(w(no, no), "", "t"), ["", "miss"]); assert.deepStrictEqual(J(w(no, hiss(S, 0.2)), "", "s"), ["", "ok"]); assert.deepStrictEqual(J(w(no, no), "", "s"), ["", "miss"]); assert.deepStrictEqual(J(w(no, hiss(S, 0.6)), "", "s"), ["", "long"]);
  assert.deepStrictEqual(J(w(hiss(SH, 0.15), no), "sh", ""), ["ok", ""]); assert.deepStrictEqual(J(w(hiss(S, 0.15), no), "sh", ""), ["as", ""]); assert.deepStrictEqual(J(w(no, no), "sh", ""), ["miss", ""]); assert.deepStrictEqual(J(w(hiss(SH, 0.15), no), "s", ""), ["as", ""]);
  assert.deepStrictEqual(J(w(no, no), "l", "th"), ["", ""], "sounds it can't judge"); assert.deepStrictEqual(J(w(no, no), "", "z"), ["", ""], "a Z can be sung without hiss"); const x = w(no, no); for (let i = 0; i < x.length; i++) x[i] += rnd() * 0.02; assert.deepStrictEqual(J(x, "", "t"), ["", ""], "a noisy room");
});
test("learns your S and SH, then coaches the T at the end of a word", { skip }, async () => {
  const A = await open(), p = A.p; await A.vow(); await p.click("#wd-hiss"); await p.waitForFunction(() => /long “sssss”/.test(document.querySelector("#wd-box").textContent)); await A.shot("c-hiss"); await A.raw(hiss(S, 1.7)); await p.waitForFunction(() => /“shhhh”/.test(document.querySelector("#wd-box").textContent)); await p.waitForTimeout(1100); await A.raw(hiss(SH, 1.7)); await p.waitForFunction(() => PMTEST.wd().CO.wd.c && !PMTEST.wd().WD.on); const c = await p.evaluate(() => PMTEST.wd().CO.wd.c); assert.ok(c.s > c.sh * 1.2, JSON.stringify(c));
  await p.fill("#wd-line", "heart"); await p.press("#wd-line", "Tab"); await p.waitForSelector("#wd-go"); await p.click("#wd-go"); await p.waitForTimeout(500); const go = async (x) => { await A.raw(join(quiet(0.3), ah(1.2), x, quiet(0.1))); await p.waitForTimeout(1000); return A.text("#wd-res"); };
  let r = await go(quiet(0.01)); assert.match(r, /right vowel/); assert.match(r, /didn't hear the T at the end/); await A.shot("c-miss"); r = await go(quiet(0.01)); assert.strictEqual(await p.evaluate(() => !!PMTEST.wd().CO.wd.words["en:heart"].mine), true, "two dropped endings put it on the list");
  r = await go(t()); assert.match(r, /I heard your T/); assert.doesNotMatch(r, /didn't hear/); assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "fits a phone"); await p.click("#wd-hear"); await p.waitForTimeout(300); assert.strictEqual(await p.evaluate(() => PMTEST.wd().WD.F.length), 0, "its own playback isn't a try");
  const s = await p.evaluate(() => { const W = PMTEST.wd(), now = Date.now(); ["night", "heart"].forEach((w) => { W.wtAdd(w); for (let i = 0; i < 2; i++) W.wtLog("en:" + w, { pct: 90, good: true, fix: "", c: [{ at: "z", s: "t", st: "miss" }] }, now); }); return W.wtWhy().t; }); assert.match(s, /same fix: I didn't hear the T at the end/); await A.end();
});
test("after a song the coach thinks for a few seconds, and the feedback is saved right away in the daily log", { skip }, async () => {
  const A = await open(), p = A.p; const r = await p.evaluate(async () => {
    const W = PMTEST.wd(), C = W.CO, o = {}, wait = (ms) => new Promise((q) => setTimeout(q, ms)), D = (g, d) => ({ title: "Debrief · " + g + " · 80% on pitch", good: "Nice.", next: "Again.", k: "song", sg: g }); C.db.length = 0;
    W.coThink(D("One")); o.saved = JSON.parse(localStorage.getItem("pm.coach")).db.length; o.think = document.querySelector("#co-card").textContent; await wait(1500); o.still = /think about/.test(document.querySelector("#co-card").textContent); await wait(2600); o.card = document.querySelector("#co-card").textContent;
    W.coThink(D("One")); o.same = C.db.length; W.song.playing = true; await wait(3800); o.busy = !document.querySelector("#co-card"); W.song.playing = false;
    const S = W.SS; S.ct = new Float32Array(S.N).fill(1); S.cok = new Float32Array(S.N).fill(0.9); S.n = 60000; S.ok = 48000; W.song.gname = "Two"; W.song.dur = 60; W.COS.ses = { st: Date.now() - 6e4, m: { 57: { t: 30000, ok: 24000, c: 0, n: 100 } }, mode: "song" }; W.songAfter(); await wait(1000); o.stop = C.db.map((x) => x.sg);
    for (let i = 0; i < 60; i++) W.coKeep({ title: "Debrief · Exercise " + i, good: "ok", next: "" }); o.kept = C.db.filter((x) => x.k === "song").length; o.n = C.db.length; W.coKeep(D("Old")); C.db[0].d -= 3 * 864e5; W.coRender(); return o; });
  assert.strictEqual(r.saved, 1); assert.match(r.think, /think about that one/); assert.ok(r.still); assert.match(r.card, /One.*Nice/); assert.strictEqual(r.same, 1, "one entry when you pause and go on"); assert.ok(r.busy, "quiet when another song is on"); assert.deepStrictEqual(r.stop, ["One", "Two"]); assert.strictEqual(r.kept, 2, "exercises don't push songs out"); assert.strictEqual(r.n, 42);
  await p.evaluate(() => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="over"]').click(); PMTEST.wd().coRender(); const c = document.querySelector("#co-card"); if (c) c.remove(); }); await p.click("#co-logbox summary"); assert.strictEqual(await p.$$eval(".co-day", (e) => e.length), 2); assert.match(await A.text("#co-log"), /Two.*80% on pitch/); assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true); if (process.env.SHOT) await (await p.$("#co-logbox")).screenshot({ path: process.env.SHOT + "c-log.png" }); await A.end();
});
test("L, R, TH, M, N: stays quiet when there's nothing to go on", () => {
  const E = { a: "l", z: "n" }, st = (x, e) => { const r = P.softJudge(x, S_, e || E); return [r.a.st, r.z.st]; }, S_ = 44100;
  assert.deepStrictEqual(st(new Float32Array(9)), ["", ""], "too short"); assert.deepStrictEqual(st(new Float32Array(S_)), ["", ""], "silence"); const n = new Float32Array(S_ * 2); for (let i = 0; i < n.length; i++) n[i] = Math.random() * 0.1 - 0.05; assert.deepStrictEqual(st(n), ["", ""], "only noise");
  assert.strictEqual(P.softJudge(n, S_, { a: "", z: "r" }).z.st, "", "an R at the end is never judged");
});
test("L, R, TH, M, N on the word screen: the right tip for each, and nothing in Spanish", { skip }, async () => {
  const A = await open(), p = A.p; await A.vow(); await p.evaluate(() => PMTEST.wd().wdGo("word")); await p.waitForFunction(() => PMTEST.wd().WD.lib && PMTEST.wd().WD.on === "word");
  const tip = (soft, w, lang) => p.evaluate(([soft, w, lang]) => { const T = PMTEST.wd(), L = T.WD.lib; T.CO.wd.c = T.CO.wd.c || { s: 6000, sh: 3500 }; T.CO.wd.lang = lang || "en"; T.WD.A = [new Float32Array(4410)]; T.WD.take = new Float32Array(44100); const o = L.softJudge; L.softJudge = (x, sr, E) => ({ a: Object.assign({ s: E.a, st: "" }, soft.a), z: Object.assign({ s: E.z, st: "" }, soft.z) }); const r = T.wdCons({ w }); L.softJudge = o; return { bad: r.bad.map((q) => T.wdConsTip(q)), ok: r.ok }; }, [soft, w, lang]);
  let r = await tip({ a: { st: "miss" } }, "love"); assert.match(r.bad[0], /didn't hear the L at the start\. Touch the tip of your tongue/); r = await tip({ a: { st: "as", as: "w" } }, "rain"); assert.match(r.bad[0], /Your R sounded like W\. Pull your tongue back/); r = await tip({ a: { st: "as", as: "t" } }, "think"); assert.match(r.bad[0], /Your TH sounded like T\./); r = await tip({ z: { st: "miss" } }, "home"); assert.match(r.bad[0], /didn't hear the M at the end\. Hold the vowel, then close your lips/); r = await tip({ a: { st: "ok" } }, "moon"); assert.deepStrictEqual(r.bad, []); assert.ok(r.ok.join().includes("M"));
  r = await tip({ a: { st: "miss" }, z: { st: "miss" } }, "luna", "es"); assert.deepStrictEqual(r.bad, []); await A.end();
});
/* sound pictures (no audio) of single words by people the nets never trained on: Google Speech Commands, CC BY 4.0. [side, sound, 576 numbers x 50] */
test("L, R, TH, M, N on real people it never heard: mostly right, and hardly ever calls a good one missing", () => {
  const N = ["", "l", "r", "th", "hum"], R = {}; require("./helpers/soft-consonants.json").forEach(([k, s, d]) => { const f = Float32Array.from(new Int8Array(Uint8Array.from(Buffer.from(d, "base64")).buffer), (v) => v / 50), p = P.softRun(k, f), c = s === "-" ? 0 : N.indexOf(s), r = R[k + s] = R[k + s] || { n: 0, ok: 0, none: 0 }; r.n++; if (p.indexOf(Math.max(...p)) === c) r.ok++; if (c && p[0] / (p[0] + p[c]) > P.softT[k][s].miss && p[0] > 0.5) r.none++; });
  if (process.env.DBG) console.log(JSON.stringify(R)); for (const k in R) { assert.ok(R[k].ok / R[k].n >= 0.55, k + JSON.stringify(R[k])); assert.ok(R[k].none <= Math.max(2, R[k].n * 0.05), k + JSON.stringify(R[k])); }
});
