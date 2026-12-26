/* Words: the vowel reader, which vowel to hold in a word, voice commands, and their screens (pm-words.js). */
const test = require("node:test"), assert = require("node:assert"), P = require("../pm-words.js"), { serve } = require("./helpers/server");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
/* a voice: pulses of air through the resonances of a mouth. F(t) gives the resonances at second t. */
function sing(f0, F, dur, sr) {
  sr = sr || 44100; const N = Math.round(dur * sr), y = new Float64Array(N), out = new Float32Array(N); let ph = 0, g = 1;
  for (let i = 0; i < N; i++) { ph += f0 * (1 + 0.008 * Math.sin(2 * Math.PI * 5.5 * i / sr)) / sr; ph %= 1; y[i] = ph < 0.4 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.4)) : ph < 0.56 ? Math.cos(Math.PI / 2 * (ph - 0.4) / 0.16) : 0; }
  for (let i = N - 1; i > 0; i--) y[i] -= y[i - 1];
  const st = [[0, 0], [0, 0], [0, 0], [0, 0]], bw = [70, 100, 150, 220];
  for (let i = 0; i < N; i++) { const f = F(i / sr), Q = [f[0], f[1], 2700 * f[2], 3500 * f[2]]; let v = y[i]; for (let k = 0; k < 4; k++) { const r = Math.exp(-Math.PI * bw[k] / sr), c = -r * r, b = 2 * r * Math.cos(2 * Math.PI * Q[k] / sr), o = (1 - b - c) * v + b * st[k][0] + c * st[k][1]; st[k][1] = st[k][0]; st[k][0] = o; v = o; } g = g * 16807 % 2147483647; out[i] = v; }
  let m = 0; for (const v of out) m = Math.max(m, Math.abs(v)); for (let i = 0; i < N; i++) { g = g * 16807 % 2147483647; out[i] = out[i] / m * 0.4 * Math.min(1, i / 800, (N - i) / 800) + (g / 2147483647 - 0.5) * 0.001; } return out;
}
const vow = (l, v, s) => [P.V[l][v][0] * s, P.V[l][v][1] * s, s], read = (x, f0, s, sr) => { const F = []; sr = sr || 44100; for (let i = 0; i + 4096 <= x.length; i += 3072) { const r = P.vowelRead(x.subarray(i, i + 4096), sr, f0, s); if (r) F.push({ t: (i + 4096) / sr * 1000, r }); } return F; };

test("hears the five plain vowels, low and high voices, up to E4", () => {
  let n = 0, ok = 0; for (const f0 of [100, 150, 220, 290, 330]) for (const s of [0.95, 1.08, 1.18]) for (const v in P.V.es) { const F = read(sing(f0, () => vow("es", v, s), 0.35), f0, s); n++; ok += P.vowelRank(F[1].r, "es", s)[0].v === v; }
  assert.ok(ok / n > 0.93, ok + " of " + n);
});
test("learns the size of a voice from five vowels", () => { for (const s of [0.95, 1.2]) { const got = P.voiceSize(["ee", "eh", "ah", "oh", "oo"].map((v) => ({ v, r: read(sing(170, () => vow("en", v, s), 0.3), 170, 1.08)[1].r })), "en"); assert.ok(Math.abs(got / s - 1) < 0.09, s + " read as " + got); } });
test("brightness goes up with a brighter voice", () => { const x = sing(160, () => vow("en", "ah", 1), 0.4), y = x.slice(); let l = 0; for (let i = 0; i < y.length; i++) { l += (x[i] - l) * 0.12; y[i] = l; } assert.ok(read(x, 160, 1)[1].r.tilt > read(y, 160, 1)[1].r.tilt + 2); });
test("words: a right vowel passes, a wrong one gets the right advice, an early slide is caught", () => {
  const J = (w, F, l) => P.judge(read(sing(165, F, 1.6), 165, 1.05), P.wordVowel(w, l || "en"), l || "en", 1.05), mix = (a, b, at) => (t) => { const k = Math.max(0, Math.min(1, (t - at) / 0.12)), A = vow("en", a, 1.05), B = vow("en", b, 1.05); return A.map((x, i) => x + (B[i] - x) * k); };
  let r = J("heart", () => vow("en", "ah", 1.05)); assert.ok(r.good && r.pct > 85, JSON.stringify(r));
  r = J("heart", () => vow("en", "ee", 1.05)); assert.ok(!r.good && r.fix === "open", JSON.stringify(r));
  r = J("me", () => vow("en", "oo", 1.05)); assert.ok(!r.good && r.fix === "front", JSON.stringify(r));
  r = J("luz", () => vow("es", "ee", 1.05), "es"); assert.ok(!r.good && r.fix === "round", JSON.stringify(r));
  r = J("night", mix("ah", "ee", 1.35)); assert.ok(r.good && !r.early, JSON.stringify(r)); r = J("night", mix("ah", "ee", 0.6)); assert.ok(r.early, JSON.stringify(r));
});
test("which vowel to hold, Spanish by its rules and English by the list", () => {
  const es = { "corazón": "oh", cielo: "eh", noche: "oh", amor: "oh", "día": "ee", guitarra: "ah", quiero: "eh", "país": "ee", ciudad: "ah", siempre: "eh", muy: "ee", "vergüenza": "eh", hoy: "oh>ee", causa: "ah>oo", y: "ee" }, en = { Love: "uh", night: "ah>ee", "dreamin’": "ee", loved: "uh", now: "ah>oo", you: "oo", world: "uh", constructor: "?" }, f = (w, l) => { const r = P.wordVowel(w, l); return r ? r.v + (r.to ? ">" + r.to : "") : "?"; };
  for (const w in es) assert.strictEqual(f(w, "es"), es[w], w); for (const w in en) assert.strictEqual(f(w, "en"), en[w], w); assert.strictEqual(P.wordVowel("world", "en").r, true);
});
/* four made-up "words", each a different glide, said a little differently every time */
const SAY = { again: ["uh", "eh"], next: ["eh", "oo"], slow: ["oh", "ah"], fast: ["ee", "ah"], why: ["ah", "ee"], show: ["oo", "oh"] }, say = (k, i, sr) => { const a = vow("en", SAY[k][0], 1.05), b = vow("en", SAY[k][1], 1.05), d = 0.55 + 0.05 * (i % 3), at = d * (0.4 + 0.04 * (i % 4)); return sing(120 + 9 * (i % 5), (t) => { const z = Math.max(0, Math.min(1, (t - at) / 0.1)); return a.map((x, j) => x + (b[j] - x) * z); }, d, sr); };
test("voice commands: knows its own words, ignores others, and drops long singing", () => {
  const T = {}; for (const k in SAY) T[k] = [0, 1, 2].map((i) => P.cmdFeat(say(k, i), 44100)); const fit = P.cmdFit(T); for (const k in SAY) for (const i of [4, 5, 7]) { const r = P.cmdMatch(P.cmdFeat(say(k, i), 44100), T, fit); assert.strictEqual(r.k, k); assert.ok(r.ok, k + " " + r.d + " / " + r.lim); }
  const other = P.cmdMatch(P.cmdFeat(sing(130, (t) => vow("en", t < 0.2 ? "oo" : t < 0.4 ? "ee" : "oo", 1.05), 0.6), 44100), T, fit); assert.ok(!other || !other.ok, JSON.stringify(other));
  let got = []; const W = P.Words(44100, (x) => got.push(x.length / 44100)), feed = (x) => { for (let i = 0; i + 512 <= x.length; i += 512) W.push(x.subarray(i, i + 512), 0.01); }, q = new Float32Array(44100);
  feed(q); feed(say("again", 0)); feed(q); assert.strictEqual(got.length, 1); assert.ok(got[0] > 0.5 && got[0] < 1.3, got[0]); feed(sing(150, () => vow("en", "ah", 1), 4)); feed(q); assert.strictEqual(got.length, 1, "a long note is not a word");
});

test("the screens", { skip: chromium ? false : "Playwright not installed" }, async (t) => {
  const srv = await serve(), br = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] }), ctx = await br.newContext({ permissions: ["microphone"], viewport: { width: 412, height: 900 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  /* the mic is a tap we can play any sound into */
  await p.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const c = window.__mic = window.__mic || new AudioContext({ sampleRate: 44100 }); await c.resume(); window.__out = c.createMediaStreamDestination(); return window.__out.stream; }; window.__sing = (a) => new Promise((ok) => { const b = __mic.createBuffer(1, a.length, 44100); b.getChannelData(0).set(a); const s = __mic.createBufferSource(); s.buffer = b; s.connect(__out); s.onended = ok; s.start(); }); });
  const mic = (x) => p.evaluate((s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return __sing(new Float32Array(u.buffer)); }, Buffer.from(x.buffer).toString("base64")), shot = async (n) => { if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + n + ".png", fullPage: true }); };
  const text = (s) => p.$eval(s, (e) => e.textContent), vowTab = () => p.evaluate(() => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="skills"]').click(); document.querySelector('[data-sk="vow"]').click(); });
  try {
    await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(800); assert.strictEqual(await p.evaluate(() => !!window.PMW), false, "not loaded until needed");
    await t.test("teach it my voice", async () => {
      await vowTab(); assert.strictEqual(await p.$("#wd-line"), null); await p.click("#wd-cal"); await p.waitForFunction(() => PMTEST.wd().WD.on === "cal"); await p.waitForTimeout(500);
      for (const v of ["ee", "eh", "ah", "oh", "oo"]) { await mic(sing(165, () => vow("en", v, 1.1), 2.3)); await p.waitForTimeout(1100); }
      const c = await p.evaluate(() => PMTEST.wd().CO.wd); assert.ok(c && Math.abs(c.s - 1.1) < 0.12, JSON.stringify(c)); assert.ok(await p.$("#wd-line"));
    });
    await t.test("a word sung right, then wrong", async () => {
      await p.fill("#wd-line", "My heart tonight"); await p.press("#wd-line", "Tab"); await p.click('#wd-box button:text-is("heart")'); assert.match(await text("#wd-box"), /heart: hold “ah”/); await p.click("#wd-go"); await p.waitForTimeout(500);
      await mic(sing(165, () => vow("en", "ah", 1.1), 1.8)); await p.waitForSelector("#wd-res"); assert.match(await text("#wd-res"), /On the right vowel \d+%/); await shot("word-right");
      await mic(sing(165, () => vow("en", "ee", 1.1), 1.8)); await p.waitForFunction(() => /sounded more like/.test(document.querySelector("#wd-res").textContent)); assert.match(await text("#wd-res"), /jaw drop/); await shot("word-wrong");
      await p.click("#wd-go"); assert.strictEqual(await p.evaluate(() => PMTEST.wd().WD.on), "");
    });
    await t.test("a word it doesn't know asks for the vowel", async () => { await p.fill("#wd-line", "xylophonic"); await p.press("#wd-line", "Tab"); await p.selectOption("#wd-pick", "ih"); assert.match(await text("#wd-box"), /xylophonic: hold “ih”/); });
    await t.test("live view, too high, and Spanish", async () => {
      await p.click("#wd-live summary"); await p.click("#wd-lgo"); await p.waitForTimeout(400); const s = mic(sing(165, () => vow("en", "oo", 1.1), 2.5)); await p.waitForTimeout(1500); assert.match(await text("#wd-say"), /moon|good/); await shot("live"); await s;
      const h = mic(sing(520, () => vow("en", "ah", 1.1), 1.2)); await p.waitForTimeout(800); assert.match(await text("#wd-say"), /too high/); await h;
      assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "fits a phone");
      await p.selectOption("#wd-lang", "es"); await p.fill("#wd-line", "corazón"); await p.press("#wd-line", "Tab"); assert.match(await text("#wd-box"), /corazón: hold “o” de amor/); await shot("spanish");
    });
    await t.test("record the commands, then use them on an exercise", async () => {
      await p.evaluate(() => document.querySelector('[data-cot="vox"], [data-cot="speak"]').click()); await p.click("#vc-rec"); await p.waitForSelector("#vc-say"); await p.waitForTimeout(400);
      for (const k of ["again", "next", "slow", "fast", "why", "show"]) for (const i of [0, 1, 2]) { await mic(say(k, i)); await p.waitForTimeout(650); }
      await p.waitForSelector("#vc-on"); assert.strictEqual(await p.$eval("#vc-on", (e) => e.checked), true); assert.match(await text("#vc-body"), /Ready\./); await shot("commands");
      await p.evaluate(() => document.querySelector('[data-mode="exercise"]').click()); await p.waitForSelector("#vc-pill"); await p.waitForTimeout(500); const was = await p.$eval("#ex-sel", (e) => +e.value);
      await mic(say("next", 4)); await p.waitForFunction(() => PMTEST.wd().ex.state === "running", null, { timeout: 5000 }); assert.notStrictEqual(await p.$eval("#ex-sel", (e) => +e.value), was); await p.waitForTimeout(200); assert.strictEqual(await p.$("#vc-pill"), null, "not listening during an exercise");
      const now = await p.$eval("#ex-sel", (e) => +e.value); await mic(say("next", 5)); await p.waitForTimeout(700); assert.strictEqual(await p.$eval("#ex-sel", (e) => +e.value), now, "ignored while it's running");
      await p.click("#ex-start"); await p.waitForSelector("#vc-pill"); await p.waitForTimeout(2200); await mic(say("slow", 4)); await p.waitForFunction(() => document.querySelector("#ex-mode").value === "long", null, { timeout: 5000 });
    });
    await t.test("remembered after a reload", async () => { await p.reload(); await p.waitForTimeout(800); assert.strictEqual(await p.evaluate(() => { const w = PMTEST.wd(); w.vcRender(); return !!w.CO.wd.s && w.CO.vcmd.on && !!document.querySelector("#vc-on"); }), true); });
    assert.deepStrictEqual(errors, []);
  } finally { await br.close(); srv.close(); }
});
