/* Word coach: remembers the words you struggle with, practices them, and brings them back later. */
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
  return { p, mic, vow: () => p.evaluate(() => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="skills"]').click(); document.querySelector('[data-sk="vow"]').click(); }), shot: async (n) => { if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + n + ".png", fullPage: true }); }, text: (s) => p.$eval(s, (e) => e.textContent), end: async () => { await b.close(); srv.close(); assert.deepStrictEqual(errors, []); } };
}
test("remembers words: added when they slip, got on two days, back after 3 days, and back on the list if they slip again", { skip }, async () => {
  const A = await open(), r = await A.p.evaluate((DAY) => {
    const W = PMTEST.wd(), t0 = Date.now() - 20 * DAY, bad = { pct: 30, good: false, fix: "open" }, ok = { pct: 90, good: true, fix: "" }, early = { pct: 90, good: true, fix: "", early: true }, o = {}, k = "en:love", D = () => W.CO.wd.words[k];
    o.first = W.wtLog(k, bad, t0); o.add = W.wtLog(k, bad, t0 + 1e3); o.was = D().was; o.day1 = [1, 2, 3].map((i) => W.wtLog(k, ok, t0 + 1e4 * i)); o.day2 = [1, 2, 3].map((i) => W.wtLog(k, ok, t0 + DAY + 1e4 * i)); o.dueNext = W.wtDue(t0 + 2 * DAY).length; o.due3 = W.wtDue(t0 + 4.1 * DAY).length;
    [1, 2, 3].forEach((i) => W.wtLog(k, ok, t0 + 4.2 * DAY + i)); o.lv = D().lv; o.gap = Math.round((D().next - t0) / DAY); W.wtLog(k, bad, t0 + 12 * DAY); o.once = !!D().got; o.back = W.wtLog(k, bad, t0 + 12 * DAY + 5); o.dueBack = W.wtDue(t0 + 13 * DAY).length;
    W.wtLog(k, bad, t0 + 13 * DAY); W.wtLog(k, bad, t0 + 13 * DAY + 1); W.wtLog(k, bad, t0 + 13 * DAY + 2); o.enough = W.wtDue(t0 + 13 * DAY + 3).length;
    W.wtDrop(k); W.wtLog(k, bad, Date.now()); o.no = W.wtLog(k, bad, Date.now()); o.early = [W.wtLog("en:night", early, 1e12), W.wtLog("en:night", early, 1e12 + 1)];
    ["heart", "love"].forEach((w) => { W.wtAdd(w); W.wtLog("en:" + w, bad, Date.now()); W.wtLog("en:" + w, bad, Date.now()); }); o.why = W.wtWhy(); return o; }, DAY);
  assert.deepStrictEqual([r.first, r.add, r.was], ["", "add", 30]); assert.deepStrictEqual(r.day1, ["", "", ""], "one good day isn't enough"); assert.ok(r.day2.includes("got")); assert.deepStrictEqual([r.dueNext, r.due3, r.lv, r.gap], [0, 1, 1, 11]); assert.deepStrictEqual([r.once, r.back, r.dueBack, r.enough], [true, "back", 1, 0]);
  assert.strictEqual(r.no, "", "a word you took off stays off"); assert.deepStrictEqual(r.early, ["", "add"]); assert.match(r.why.t, /“heart”.*jaw|“love”.*jaw/); await A.end();
});
test("a practice session: help when a word slips, only the vowel, then the next word and a debrief", { skip }, async () => {
  const A = await open(), p = A.p; await A.vow(); await p.evaluate(() => { document.querySelector("#ly-text").value = "[Chorus]\nMy heart, my heart is free\nLove me tonight"; }); await A.vow(); await p.click("#wt-ly summary"); await p.click('#wt-ly button:text-is("heart")'); await p.click('#wt-ly button:text-is("me")'); assert.strictEqual(await p.$$eval("[data-wt]", (e) => e.length), 2); await A.shot("wt-list");
  assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "fits a phone"); await p.click("#wt-go"); await p.waitForFunction(() => PMTEST.wd().WD.on === "word"); await p.waitForTimeout(500);
  const R = () => p.evaluate(() => { const r = PMTEST.wd().WT.run; return r && [r.i, r.t, r.only]; }), word = await p.evaluate(() => PMTEST.wd().WD.line), good = { heart: "ah", me: "ee" }, wrong = { heart: "ee", me: "ah" }, other = word === "heart" ? "me" : "heart", go = async (v) => { await A.mic(v); await p.waitForTimeout(650); };
  await go(wrong[word]); assert.deepStrictEqual(await R(), [0, 1, false]); await go(wrong[word]); assert.deepStrictEqual(await R(), [0, 2, true]); assert.match(await A.text("#wd-box"), /just the vowel/); await A.shot("wt-vowel"); const n = await p.evaluate((w) => PMTEST.wd().CO.wd.words["en:" + w].n, word);
  await go(good[word]); assert.deepStrictEqual(await R(), [0, 2, false]); assert.strictEqual(await p.evaluate((w) => PMTEST.wd().CO.wd.words["en:" + w].n, word), n, "the vowel alone isn't a try of the word"); await go(good[word]); await go(good[word]); assert.strictEqual((await R())[0], 1); assert.strictEqual(await p.evaluate(() => PMTEST.wd().WD.line), other);
  await go(good[other]); await go(good[other]); assert.strictEqual(await R(), null); assert.strictEqual(await p.evaluate(() => PMTEST.wd().WD.on), ""); const d = await p.evaluate(() => PMTEST.wd().CO.db.slice(-1)[0]); assert.match(d.title, /Debrief · Words/); assert.match(d.good, new RegExp("“" + word + "” went from")); await A.end();
});
test("in the plan, guided practice, weekly letter and Claude check-in", { skip }, async () => {
  const A = await open(), p = A.p; const r = await p.evaluate((DAY) => {
    const W = PMTEST.wd(), o = {}, S = () => [{ k: "ex", n: "Lip trill fifth slide", why: "Warm up: air and voice together.", s: 90 }, { k: "song", n: "x", why: "y", s: 240 }], sum = (L) => L.reduce((a, x) => a + x.s, 0); o.none = W.wtInto(S()).length; W.wtAdd("love"); const L = W.wtInto(S()); o.L = L.map((x) => x.n); o.sum = sum(L); const P = S(); P.plan = true; o.plan = W.wtInto(P).length;
    const t = Date.now() - 6 * DAY; W.wtLog("en:love", { pct: 30, good: false, fix: "open" }, t); [1, 2, 3, 4].forEach((i) => W.wtLog("en:love", { pct: 90, good: true }, t + i * DAY)); o.letter = W.letWrite({ days: 1 }, { days: 1 }, null, {}, { pats: [], weak: [], str: [] }).words; o.cl = W.clText(); o.news = W.wtNews(Date.now())[0].t; W.wtAdd("heart"); return o; }, DAY);
  assert.strictEqual(r.none, 2); assert.deepStrictEqual(r.L, ["Lip trill fifth slide", "Tricky words · love", "x"]); assert.strictEqual(r.sum, 330, "not longer overall"); assert.strictEqual(r.plan, 2, "a plan you made is left alone"); assert.match(r.news, /you've got it.*30% → 90%/); assert.match(r.letter, /love/); assert.match(r.cl, /struggle to pronounce.*love 90% \(got it\)/);
  await p.evaluate(() => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="over"]').click(); PMTEST.wd().coRender(); }); assert.match(await A.text("#wt-plan"), /Tricky words: heart/); assert.match(await A.text("#co-tk"), /love/); await A.shot("wt-over"); await p.click("#wt-plan button"); await p.waitForFunction(() => PMTEST.wd().WT.run && PMTEST.wd().WD.on === "word"); await p.click('[data-mode="free"]'); await p.waitForFunction(() => !PMTEST.wd().WT.run, null, { timeout: 5000 }); await A.end();
});
