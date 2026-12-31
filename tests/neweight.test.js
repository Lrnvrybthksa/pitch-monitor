/* The 8 after that: tuning and skipped parts asked about, one penalty per slip, what changed in a score, Play both in step, the take check, what to sing next, my best lines. */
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
      const t = i / sr; ph = (ph + 440 * 2 ** ((w.m + (w.e || 0) + (o.tr || 0) + (o.vib == null ? 0.25 : o.vib) * Math.sin(2 * Math.PI * (o.vr || 5.5) * t) * Math.min(1, t * 4) - 69) / 12) / sr) % 1;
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
const LONG = WORDS.map((w, i) => ({ ...w, d: i % 6 === 5 ? 1.4 : i % 3 === 2 ? 0.95 : 0.4 }));
const O = sing(LONG, { vib: 0.4 }), orig = wavFile("Nine Song (vocals)", O.y), a0 = O.on[6], a1 = O.on[11] + LONG[11].d;
const take = (f) => LONG.map((w, i) => ({ ...w, e: 0.12, ...(f(w, i) || {}) })), V = { fs: 1.06, vib: 0.2 };
const good = sing(take(() => null), V).y, bad = sing(take((w, i) => (i >= 6 && i < 12 ? { m: w.m + (i % 2 ? 3 : -2) } : null)), V).y, changed = wavFile("changed", bad), fixed = wavFile("fixed", good);
const two = LONG.concat(LONG.map((w) => ({ ...w }))), three = two.concat(LONG.map((w) => ({ ...w }))), song2 = wavFile("Two Song (vocals)", sing(two, { vib: 0.4 }).y), O3 = sing(three, { vib: 0.4 }), song3 = wavFile("Three Song (vocals)", O3.y);
const own = (L, f) => L.map((w, i) => ({ ...w, e: 0.05, ...(f ? f(w, i) : {}) }));
/* one verse of three left out, in the middle; the same line sung 0.3 s late */
const gapY = (() => { const y = sing(own(three), V).y, a = Math.round((O3.on[24] - 0.3) * sr), b = Math.round((O3.on[48] - 0.3) * sr); for (let i = a; i < b; i++) y[i] = 0; return y; })();
const lateY = (() => { const y = sing(own(two), V).y, z = new Float32Array(y.length), S = sing(two, V).on, g = Math.round(0.28 * sr), a = Math.round((S[6] - 0.35) * sr), b = Math.round((S[18] - 0.7) * sr); z.set(y); z.fill(0, a, b + g); z.set(y.subarray(a, b), a + g); return z; })();
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });
const cover = async (o, f, n) => { await o.load("#cp-f2", f); await o.now("Cover " + n); await o.p.waitForSelector("#cvs-kept", { state: "attached" }); await o.p.waitForTimeout(150); }, card = (p) => p.evaluate(() => Object.values(PMTEST.vf().SGC.d)[0]);
const start = async (a, f, v) => { const o = await open(v); await o.load("#cp-f1", a); await wait(o.p, "cp-msg", /Original ready/); await cover(o, f, 1); return o; };
/* a pretend microphone, on the app's own clock */
const mic = (p) => p.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { const ac = PMTEST.cn().ac(); window.MICD = window.MICD || ac.createMediaStreamDestination(); return MICD.stream.clone(); }; });
/* sing the line from a take into it, right when the app says so. The sound is handed over before, so it can't come late */
const voices = (p, o) => p.evaluate((o) => { window.VOICES = {}; for (const k in o) VOICES[k] = Float32Array.from(o[k]); }, Object.fromEntries(Object.entries(o).map(([k, y]) => [k, Array.from(y)])));
const singIn = (p, v, late) => p.evaluate(async ([v, late]) => {
  const y = VOICES[v];
  const X = PMTEST.nw(), ac = PMTEST.cn().ac(), t = Date.now(); while (!X.RTK.rec) { if (Date.now() - t > 8000) throw new Error("no recording: " + X.RTK.msg); await new Promise((r) => setTimeout(r, 20)); }
  const R = X.RTK.rec, q = X.RTK.L[X.RTK.k].q, b = ac.createBuffer(1, y.length, 44100); b.copyToChannel(y, 0); const s = ac.createBufferSource(); s.buffer = b; s.connect(MICD); s.start(R.T0 - 0.2 + late, q.a - 0.2 + PMTEST.vf().CP.lag, q.b - q.a + 0.4);
}, [v, late || 0]);


const go = (o, sel) => o.p.evaluate((s) => { const e = document.querySelector(s); e.closest("details") && (e.closest("details").open = true); }, sel), idle = (o) => o.p.waitForFunction(() => { const c = PMTEST.nw().CA; return c.ph && c.tb === PMTEST.vf().CP.tb; }), x0 = async (o, i) => (await card(o.p)).c[i || 0];
for (const [name, v] of [["phone", {}], ["tablet", { viewport: { width: 890, height: 534 }, deviceScaleFactor: 1.5 }]]) test("a track tuned differently: asked, counted, explained, and undone (" + name + ")", async () => {
  const o = await start(song2, wavFile("low " + name, sing(own(two, () => ({ e: -0.32 })), V).y), v), { p, errs } = o, s0 = (await x0(o)).s; await p.click("#cptb-results"); await p.waitForSelector("#tun-ask"); assert.match(await p.textContent("#tun-ask"), /about 3\d¢ lower/); await o.shot("#tun-ask", "tun-" + name); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click("#tun-ask button >> nth=0"); await p.waitForSelector("#tun-on"); await p.waitForFunction((s) => Object.values(PMTEST.vf().SGC.d)[0].c[0].s >= s + 8, s0); const x = await x0(o); console.log("tuning " + s0 + " to " + x.s + " " + x.tn); assert.ok(x.s >= 93 && Math.abs(x.tn + 32) <= 5, JSON.stringify([s0, x.s, x.tn])); assert.match(await p.textContent("#was-box"), new RegExp("from " + s0 + " to " + x.s + ".*tuning is counted")); await o.shot("#sg-now", "was-" + name);
  /* opened again, it's still counted; undone, the old score is back */
  await cover(o, fixed, 2); await cover(o, wavFile("low " + name, sing(own(two, () => ({ e: -0.32 })), V).y), 1); assert.strictEqual((await x0(o)).s, x.s); await p.click("#cptb-results"); await p.click("#tun-on button"); await p.waitForFunction((s) => Math.abs(Object.values(PMTEST.vf().SGC.d)[0].c[0].s - s) <= 1, s0); assert.strictEqual(await p.$("#tun-ask"), null); assert.deepStrictEqual(errs, []);
});
test("singing flat here and there isn't taken for another tuning", async () => {
  const o = await start(song2, wavFile("uneven", sing(own(two, (w, i) => ({ e: [-0.45, 0.05, -0.3, 0.1, -0.5, -0.1, 0.2][i % 7] })), V).y)), { p, errs } = o; await p.click("#cptb-results"); await idle(o); await p.waitForTimeout(700); assert.strictEqual(await p.$("#tun-ask"), null); assert.strictEqual(await p.$("#skp-ask"), null); assert.deepStrictEqual(errs, []);
});
test("a verse left out in the middle: asked, and not counted when it was on purpose", async () => {
  const o = await start(song3, wavFile("gap", gapY)), { p, errs } = o, s0 = (await x0(o)).s; await p.click("#cptb-results"); await p.waitForSelector("#skp-ask"); await o.shot("#skp-ask", "skip"); await p.click("#skp-ask button >> nth=0"); await p.waitForSelector("#skp-on"); await p.waitForFunction((s) => Object.values(PMTEST.vf().SGC.d)[0].c[0].s >= s + 8, s0); const x = await x0(o); console.log("skipped " + s0 + " to " + x.s + " " + JSON.stringify([x.sk, x.skp, x.pc]));
  assert.ok(x.s >= 93 && x.sk.length === 1 && x.pc > 55 && x.pc < 78, JSON.stringify([x.s, x.sk, x.pc])); await idle(o); assert.strictEqual(((await x0(o)).ms || []).length, 0, "nothing from that verse in my missed notes"); assert.match(await p.textContent("#sg-part"), /about \d+% of the song/); await p.click("#skp-on button"); await p.waitForFunction((s) => Math.abs(Object.values(PMTEST.vf().SGC.d)[0].c[0].s - s) <= 1, s0); assert.strictEqual((await x0(o)).pc, undefined); assert.deepStrictEqual(errs, []);
});
test("a late line costs timing, not its notes too, and a wrong note still costs", async () => {
  const o = await start(song2, wavFile("late", lateY)), { p, errs } = o; await cover(o, wavFile("wrong", sing(own(two, (w, i) => (i % 8 === 3 ? { m: w.m + 2 } : {})), V).y), 2); const [a, b] = (await card(p)).c; console.log("late " + JSON.stringify([a.s, a.p]) + " wrong " + JSON.stringify([b.s, b.p])); assert.ok(a.p.notes >= 95 && a.p.timing < 95, JSON.stringify(a.p)); assert.ok(b.p.notes < 92 && b.p.timing >= 95, JSON.stringify(b.p)); assert.deepStrictEqual(errs, []);
});
test("Play both stays in step with a slower track, and the chart follows it", async () => {
  const o = await start(song2, wavFile("slow", sing(own(two, (w) => ({ d: w.d * 1.04, gap: w.gap * 1.04 })), V).y)), { p, errs } = o; const T = await p.evaluate(() => { const c = PMTEST.nw().cpTempo(), C = PMTEST.vf().CP; let e = 0, n = 0; for (let i = 0; i < C.ta.length; i += 5) { const j = PMTEST.nw().cpJ(i); if (C.ta[i] != null) { n++; if (C.tb[j] == null || Math.abs(C.tb[j] - C.key - C.ta[i]) > 0.8) e++; } } return [c && c.s, e / n]; }); assert.ok(Math.abs(T[0] - 0.04) < 0.006 && T[1] < 0.15, JSON.stringify(T));
  await p.evaluate(() => { document.getElementById("cp-zoom").value = "0"; window.ST = []; const f = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (t, a) { ST.push([t, a, this.buffer.duration]); return f.apply(this, arguments); }; }); await p.click("#cp-play"); await p.waitForFunction(() => PMTEST.vf().CP.playing, null, { timeout: 30000 }); const S = (await p.evaluate(() => ST)).slice(0, 2); assert.ok(Math.abs((S[0][2] - S[0][1]) - (S[1][2] - S[1][1]) - (S[1][0] - S[0][0])) < 0.6, JSON.stringify(S)); assert.match(await p.textContent("#cp-msg"), /in step.*slower/); await p.click("#cp-play"); assert.deepStrictEqual(errs, []);
});
test("the take check speaks up before the score: quiet, distorted, noisy, the same file, and stays calm when it's fine", async () => {
  const w = (f) => { const y = Float32Array.from(good); for (let i = 0; i < y.length; i++) y[i] = f(y[i]); return y; }, o = await open(), { p, errs } = o, T = () => p.textContent("#tkc-box"), ld = async (n, y) => { await o.load("#cp-f2", wavFile(n, y)); await p.waitForFunction((x) => { const C = PMTEST.vf().CP; return C.b && C.b.name.endsWith("x-" + x) && PMTEST.nw().TKC.b === C.rb; }, n); };
  await ld("fine", good); assert.match(await T(), /clear, loud enough/); assert.ok(await p.isVisible("#tkc-box")); await ld("quiet", w((v) => v * 0.008)); assert.match(await T(), /very quiet/); await ld("loud", w((v) => Math.max(-0.9, Math.min(0.9, v * 9)))); assert.match(await T(), /distorted/); await o.shot("#tkc-box", "check"); await ld("hiss", w((v) => v * 0.6 + rnd() * 0.05)); assert.match(await T(), /noise or music/);
  await o.load("#cp-f1", orig); await o.load("#cp-f2", orig); await p.waitForFunction(() => /same file/.test(document.getElementById("tkc-box").textContent)); await p.click("#tkc-box button"); assert.ok(!(await p.isVisible("#tkc-box"))); assert.deepStrictEqual(errs, []);
});
test("what to sing next: the line worth the most, straight to practice, done for today", async () => {
  const o = await start(orig, changed), { p, errs } = o; await idle(o); await p.waitForTimeout(300); await p.evaluate(() => { document.getElementById("cp-f-files").open = true; }); await p.waitForSelector("#nxt-go"); const P = await p.evaluate(() => PMTEST.nw().NXT.p); assert.ok(P.b > a0 - 0.5 && P.a < a1 + 0.5, JSON.stringify([P, a0, a1])); await o.shot("#nxt-box", "next"); await mic(p); await voices(p, { good });
  await p.reload(); await o.tab("compare"); await p.waitForSelector("#nxt-go"); assert.strictEqual((await p.evaluate(() => PMTEST.nw().NXT.p)).a, P.a, "the same one all day"); await mic(p); await voices(p, { good }); await p.click("#nxt-go"); await p.waitForFunction(() => PMTEST.nw().RTK.L, null, { timeout: 30000 }); assert.ok(await p.evaluate(([a, b]) => { const q = PMTEST.nw().RTK.L[0].q; return q.b > a && q.a < b; }, [a0, a1]));
  /* like a singer would: if a hiccup on the test machine spoils a take, the app says so (or shows no gain) and it's sung again */
  const said = []; for (let i = 0; i < 3; i++) { await p.click("#rtk-rec"); await singIn(p, "good", 0.1); await p.waitForFunction(() => { const R = PMTEST.nw().RTK, o = R.L[R.k]; return !R.busy && (o.st === 3 || R.msg); }, null, { timeout: 30000 }); const x = await p.evaluate(() => { const R = PMTEST.nw().RTK, o = R.L[R.k]; return { done: PMTEST.nw().NXT.p.done || 0, msg: R.msg, gain: o.T && o.T.g }; }); said.push(x); if (x.done > 0) break; }
  assert.ok(said[said.length - 1].done > 0, "a better take counts: " + JSON.stringify(said)); assert.match(await p.textContent("#nxt-box"), /Today's line is done: \+/); assert.deepStrictEqual(errs, []);
});
test("my best lines: kept by themselves with their sound, a better one takes over, star, take off, undo, and one file", async () => {
  const o = await start(orig, changed), { p, errs } = o; await p.waitForFunction(() => PMTEST.nw().BSL.d.L.length); const L = () => p.evaluate(() => PMTEST.nw().BSL.d.L); let A = await L(); assert.ok(A.length <= 3 && A.every((z) => z.ok === 1 && z.s >= 88 && (z.b < a0 + 0.3 || z.a > a1 - 0.3)), JSON.stringify(A)); await p.waitForSelector("#pm-toast"); assert.match(await p.textContent("#pm-toast"), /best line/); await p.click("#pm-toast button >> nth=0"); assert.ok(await p.isVisible("#bsl-all"));
  /* the clip really is that line: its notes are the original's */
  const N = await p.evaluate(async () => { const z = PMTEST.nw().BSL.d.L[0], b = await PMTEST.nw().bslGet(z), r = await PMTEST.pw().analyzeBuffer(b, () => {}), C = PMTEST.vf().CP, i0 = Math.round(z.a / C.hop), i1 = Math.round(z.b / C.hop); let best = 0; for (let k = 0; k < 90; k++) { let n = 0, ok = 0; for (let i = i0; i < i1; i++) { const a = C.ta[i], v = r.track[i - i0 + k]; if (a == null) continue; n++; if (v != null && Math.abs(v - a) < 0.6) ok++; } best = Math.max(best, ok / n); } return [best, b.duration, z.b - z.a]; }); assert.ok(N[0] > 0.8 && N[1] > N[2] && N[1] < N[2] + 1, JSON.stringify(N));
  await cover(o, fixed, 2); await p.waitForFunction(() => PMTEST.nw().BSL.d.L.some((z) => z.cn === "Cover 2") || PMTEST.nw().BSL.d.L.length <= 3); A = await L(); assert.ok(A.length <= 3 && new Set(A.map((z) => Math.round(z.a))).size === A.length, "no line twice"); await p.click("#cptb-fix"); await p.click("#rtk-star"); await p.waitForFunction(() => PMTEST.nw().BSL.d.L.some((z) => z.star)); const n = (await L()).length;
  await p.evaluate(() => { document.getElementById("cp-f-files").open = true; document.getElementById("bsl-box").open = true; }); await p.waitForSelector("#bsl-all"); await o.shot("#bsl-box", "best"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.click("#bsl-all"); await p.waitForFunction(() => /^1 of/.test(document.getElementById("bsl-msg").textContent)); await p.click("#bsl-all"); assert.strictEqual(await p.evaluate(() => PMTEST.nw().BSL.on), null);
  await p.click(".bsl-row >> nth=0 >> button >> nth=1"); await p.waitForFunction(() => /the original/.test(document.getElementById("bsl-msg").textContent)); await p.click(".bsl-row >> nth=0 >> button >> nth=1"); await p.click(".bsl-row >> nth=0 >> button:last-child"); assert.strictEqual((await L()).length, n - 1); await p.click("#pm-toast button >> nth=0"); assert.strictEqual((await L()).length, n);
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click("#bsl-file")]); assert.match(dl.suggestedFilename(), /best-lines/); await p.reload(); await o.tab("compare"); assert.strictEqual((await L()).length, n, "still there after closing the app"); assert.ok(await p.evaluate(async () => !!(await PMTEST.nw().bslGet(PMTEST.nw().BSL.d.L[0]))));
  const M = await p.evaluate(() => { const f = PMTEST.nw().bkMix, a = { L: [{ id: "a", d: 1 }], X: { b: 1 } }, b = { L: [{ id: "a", d: 1 }, { id: "b", d: 2 }, { id: "c", d: 3 }], X: {} }; return JSON.parse(f("pm.best", JSON.stringify(a), JSON.stringify(b))).L.map((x) => x.id); }); assert.deepStrictEqual(M, ["a", "c"], "a backup adds lines, not ones I took off"); assert.deepStrictEqual(errs, []);
});
test("old scores updated: each one says what it was and why it moved", async () => {
  const o = await start(song2, wavFile("slow2", sing(own(two, (w) => ({ d: w.d * 1.04, gap: w.gap * 1.04 })), V).y)), { p, errs } = o, s = (await x0(o)).s; await p.evaluate(() => { const x = Object.values(PMTEST.vf().SGC.d)[0].c[0]; x.s = 44; x.v = 4; delete x.sl; x.p = { pitch: 80, notes: 30, steady: 95, timing: 35 }; localStorage.setItem("pm.cards", JSON.stringify(PMTEST.vf().SGC.d)); }); await p.reload(); await o.tab("compare"); await p.evaluate(() => { document.getElementById("cp-f-files").open = true; document.getElementById("sg-box").open = true; });
  await p.click("#rsc-go"); await p.waitForSelector("#was-list", { timeout: 30000 }); assert.match(await p.textContent("#was-list"), new RegExp("44 → " + s + ".*runs [\\d.]+% slower.*right notes 30 →")); await o.shot("#rsc-box", "changed"); assert.deepStrictEqual(errs, []);
});
