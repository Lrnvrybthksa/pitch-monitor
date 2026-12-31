/* The practice plan with retakes, stray notes, partial covers, how sure, song progress, warm-up, shared patterns, strain and score. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");
const RULES = +/var SCRV = (\d+);/.exec(require("fs").readFileSync(require("./helpers/app").HTML, "utf8"))[1]; /* the app's current scoring rules */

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
/* a cover of the first two thirds only; the original with three strays in it (up there, down there, one alone in the pause) */
const partN = 24, two = LONG.concat(LONG.map((w) => ({ ...w }))), orig2 = wavFile("Long Song (vocals)", sing(two, { vib: 0.4 }).y), part = wavFile("part", sing(two.slice(0, partN).map((w) => ({ ...w, e: 0.12 })), V).y);
const SX = [], strays = []; LONG.forEach((w, i) => { if (i === 9) { SX.push({ ...w, d: 0.4 }, { v: "i", m: w.m + 19, d: 0.25, c: "", gap: 0 }, { ...w, gap: 0, c: "", d: 0.5 }); strays.push(SX.length - 2); } else if (i === 18) { SX.push({ v: "u", m: 84, d: 0.6, c: "", gap: 0.8 }, { ...w, gap: 0.8 }); strays.push(SX.length - 2); } else SX.push(w); });
const SO = sing(SX, { vib: 0.4 }), origS = wavFile("Stray Song (vocals)", SO.y), coverS = wavFile("stray cover", sing(SX.map((w, i) => (strays.includes(i) ? { ...w, m: i === strays[0] ? w.m - 19 : 60, ...(i === strays[1] ? { d: 0.02 } : {}), gap: w.gap + (i === strays[1] ? 0.58 : 0) } : { ...w, e: 0.12 })), V).y);
/* the good take with a hiss and echo on it */
const wet = (() => { const y = Float32Array.from(good), D = Math.round(0.11 * sr); for (let i = D; i < y.length; i++) y[i] += y[i - D] * 0.62; for (let i = 0; i < y.length; i++) y[i] = y[i] * 0.6 + rnd() * 0.02; return y; })(), noisy = wavFile("noisy", wet);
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

for (const [name, v] of [["phone", {}], ["tablet", { viewport: { width: 890, height: 534 } }]]) test("practice plan: the weak line, sung again, gains what was promised and lands in the cover (" + name + ")", async () => {
  const o = await start(orig, changed, v), { p, errs } = o; await mic(p); await voices(p, { good, bad }); const s0 = (await card(p)).c[0].s; await p.click("#cptb-fix"); await p.click("#rtk-plan"); await p.waitForFunction(() => PMTEST.nw().RTK.L); const P = await p.evaluate(() => { const L = PMTEST.nw().RTK.L; return [L.length, L[0].q.a, L[0].v]; });
  assert.ok(Math.abs(P[1] - a0) < 0.4 && P[2] > 5, JSON.stringify([P, a0])); await p.click("#rtk-slow"); await p.waitForFunction(() => /Listen/.test(document.getElementById("rtk-msg").textContent)); await o.shot("#rtk-box", "plan1-" + name); await p.click("#rtk-slow"); await p.waitForFunction(() => !PMTEST.nw().RTK.busy);
  await p.click("#rtk-rec"); await singIn(p, "good", 0.12); await p.waitForSelector("#rtk-res", { timeout: 60000 }); const g = await p.evaluate(() => PMTEST.nw().RTK.L[0].T.g); assert.ok(g > P[2] * 0.7 && g <= P[2] + 2, "gained " + g + " of " + P[2]); await o.shot("#rtk-box", "plan2-" + name);
  const said = await p.evaluate(() => PMTEST.nw().rtkAll().s); await p.click("#rtk-save"); await p.waitForFunction(() => { const C = Object.values(PMTEST.vf().SGC.d)[0], x = C.c.find((y) => y.fx); return x && x.p; }, null, { timeout: 60000 }); const C = await card(p), x = C.c.find((y) => y.fx);
  assert.ok(Math.abs(x.s - said) <= 3 && x.s > s0 + 4, JSON.stringify([s0, said, x.s])); assert.strictEqual(C.c[0].s, s0); assert.match(x.n, /Cover 1 \+ 1 new line$/); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepStrictEqual(errs, []);
});
test("one line again: stopping changes nothing, silence is told, a worse take isn't used", async () => {
  const o = await start(orig, fixed), { p, errs } = o; await mic(p); await voices(p, { good, bad }); await p.click("#cptb-fix"); await p.click("#rtk-one"); await p.selectOption("#rtk-line", "1"); await p.click("#rtk-rec"); await p.waitForFunction(() => PMTEST.nw().RTK.rec); await p.click("#rtk-rec"); await wait(p, "rtk-msg", /Nothing was changed/);
  await p.click("#rtk-rec"); await wait(p, "rtk-msg", /couldn't hear you/); await p.click("#rtk-rec"); await singIn(p, "bad"); await p.waitForSelector("#rtk-res", { timeout: 60000 }); assert.strictEqual(await p.isChecked("#rtk-keep"), false); assert.strictEqual(await p.$("#rtk-save"), null);
  await p.evaluate(() => document.querySelector('button[data-mode="song"]').click()); assert.strictEqual(await p.evaluate(() => !!PMTEST.nw().RTK.rec), false); assert.deepStrictEqual(errs, []);
});
test("stray notes: found, told, not scored, put back and remembered", async () => {
  const o = await open(), { p, errs } = o; await o.load("#cp-f1", origS); await wait(p, "cp-msg", /Original ready/); await cover(o, coverS, 1); assert.match(await p.textContent("#pm-toast"), /took out 2 notes/);
  const L = await p.evaluate(() => PMTEST.vf().CP.da.s.map((x) => [x.a, x.b])), on = strays.map((i) => SO.on[i]); assert.ok(L.length === 2 && L.every((x, i) => Math.abs(x[0] - on[i]) < 0.15), JSON.stringify([L, on])); const s1 = (await card(p)).c[0].s;
  await p.click("#str-cp summary"); assert.strictEqual(await p.locator(".str-row").count(), 2); await o.shot("#str-cp", "stray"); await o.shot("#cp-top", "stray-chart"); await p.click(".str-row button:last-child"); await p.waitForFunction(() => /1 note/.test(document.querySelector("#str-cp summary").textContent)); await p.waitForTimeout(900);
  await p.click("#str-cp >> text=Take them all out").catch(() => {}); const k = await p.evaluate(() => JSON.parse(localStorage.getItem("pm.stray"))); await p.evaluate(() => { const X = PMTEST.nw(), id = Object.keys(X.STR.d)[0]; X.strPut(id, PMTEST.vf().CP.da.s, true); document.getElementById("cp-bits").click(); document.getElementById("cp-bits").click(); }); await p.waitForTimeout(1100);
  const s2 = (await card(p)).c[0].s; assert.ok(s1 > s2, "with strays out " + s1 + ", with them in " + s2); assert.ok(k);
  /* the same file in the Song tab */
  await p.evaluate(() => { PMTEST.nw().STR.d = {}; }); await o.tab("song"); await o.load("#song-file", origS); await p.waitForFunction(() => !document.getElementById("str-song").hidden); const N = await p.evaluate(() => { const S = PMTEST.nw(), g = S.song, x = S.STR.S.L[0], i = Math.round((x.a + x.b) / 2 / g.hop); return [S.STR.S.L.length, g.track[i], S.STR.S.T[i]]; }); assert.ok(N[0] === 2 && N[1] === null && N[2] > 70, JSON.stringify(N));
  await p.click("#str-song summary"); await o.shot("#str-song", "stray-song"); await p.click("#str-song .str-row button:last-child"); assert.ok(await p.evaluate(() => { const S = PMTEST.nw(), g = S.song, x = S.STR.S.L[0]; return g.track[Math.round((x.a + x.b) / 2 / g.hop)] > 70; })); assert.deepStrictEqual(errs, []);
});
test("a cover of part of the song is scored on that part, and says so", async () => {
  const o = await start(orig2, part), { p, errs } = o, x = (await card(p)).c[0]; assert.ok(x.s >= 88 && x.pc > 40 && x.pc < 60, JSON.stringify([x.s, x.pc])); await p.click("#cptb-results"); assert.match(await p.textContent("#sg-part"), /about \d+% of the song/); assert.strictEqual(x.ms ? x.ms.length : 0, 0, "no missed notes from the part I didn't sing"); assert.deepStrictEqual(errs, []);
});
test("updating old scores cleans the missed notes and patterns too, even for a score that's already current", async () => {
  for (const [a, b, open2] of [[orig2, part, true], [orig, changed, false]]) {
    const o = await start(a, b), { p, errs } = o; await p.waitForFunction((v) => Object.values(PMTEST.vf().SGC.d)[0].c[0].mv === v, RULES); const pick = (x) => [x.s, x.pc, x.ms || [], x.pt, x.nt], was = pick((await card(p)).c[0]);
    await p.evaluate(() => { const C = Object.values(PMTEST.vf().SGC.d)[0], x = C.c[0]; delete x.mv; x.ms = Array.from({ length: 30 }, (_, i) => [15 + i, 15.5 + i, 60, "miss", 0, null]); x.pt = { all: [60, 45], high: [20, 18] }; x.nt = { 60: [30, 30, 0] }; localStorage.setItem("pm.cards", JSON.stringify(PMTEST.vf().SGC.d)); });
    await p.reload(); await o.tab("compare"); await p.evaluate(() => { document.getElementById("cp-f-files").open = true; document.getElementById("sg-box").open = true; }); await p.waitForSelector("#rsc-go"); assert.match(await p.textContent("#rsc-box"), /1 cover has a missed-notes list from before/); await o.shot("#rsc-box", "rsc2");
    const cp = () => p.evaluate(() => { const C = PMTEST.vf().CP; return JSON.stringify([C.hop, C.lag, C.key, !!C.ta, !!C.tb, C._held, C._oid]); }), c0 = await cp(); await p.click("#rsc-go"); await p.waitForFunction(() => /Updated 1 score, with the missed notes/.test(document.getElementById("rsc-box").textContent), null, { timeout: 30000 });
    assert.deepStrictEqual(pick((await card(p)).c[0]), was, "the same lists as Compare finds"); assert.strictEqual(await cp(), c0, "Compare is as it was"); assert.strictEqual(await p.$("#rsc-go"), null); if (open2) assert.strictEqual(was[2].length, 0); else assert.ok(was[2].length > 0); assert.deepStrictEqual(errs, []);
  }
});
test("a backing track that runs slower isn't bad timing, and it's said", async () => {
  const st = (k) => wavFile("speed" + k, sing(two.map((w) => ({ ...w, e: 0.12, d: w.d * k, gap: w.gap * k })), V).y);
  const o = await start(orig2, st(1.04)), { p, errs } = o; await cover(o, st(1), 2); const [x, y] = (await card(p)).c; console.log("4% slower " + JSON.stringify([x.s, x.sl, x.p]) + " same speed " + JSON.stringify([y.s, y.sl, y.p]));
  assert.ok(Math.abs(x.sl - 4) < 0.6, "speed " + x.sl); assert.ok(x.s >= 88 && Math.abs(x.s - y.s) <= 4, x.s + " " + y.s); assert.strictEqual(y.sl, undefined); await cover(o, st(1.04), 1); assert.ok(((await card(p)).c[0].ms || []).filter((z) => z[3] !== "ok").length <= 2, JSON.stringify((await card(p)).c[0].ms));
  await p.click("#cptb-results"); assert.match(await p.textContent("#sg-slow"), /runs about [\d.]+% slower/); await o.shot("#sg-now", "slow"); assert.deepStrictEqual(errs, []);
});
test("how sure: clean files are sure, noise and echo aren't", async () => {
  const o = await start(orig, fixed), { p, errs } = o; await p.click("#cptb-results"); const a = await p.evaluate(() => PMTEST.nw().sureFind()); await cover(o, noisy, 2); await p.click("#cptb-results"); const b = await p.evaluate(() => PMTEST.nw().sureFind()); console.log("clean " + JSON.stringify([a.n, a.A, a.B]) + " noisy " + JSON.stringify([b.n, b.B]));
  assert.strictEqual(a.n, 2, JSON.stringify(a)); assert.ok(b.n < 2 && b.L.length, JSON.stringify(b)); await p.click("#sure-box summary"); await o.shot("#sure-box", "sure"); assert.deepStrictEqual(errs, []);
});
test("song progress, warm-up, shared patterns", async () => {
  const o = await start(orig, changed), { p, errs } = o; await p.click("#cptb-fix"); await p.click("#rtk-warm"); const W = await p.evaluate(() => PMTEST.nw().EX.find((e) => e.songWarm)); assert.ok(W.steps.length > 20 && /hardest jumps.*missed/.test(W.tip), W.tip); assert.ok(W.steps.every((x) => Number.isFinite(x) && x >= 0 && x < 36), JSON.stringify(W.steps)); await o.tab("compare");
  await cover(o, fixed, 2); await p.click("#cptb-results"); await p.click("#sg-now >> text=Song progress"); await p.waitForSelector("#spg-fix"); await o.shot("#spg-box", "progress"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.click("#spg-fix button"); await p.waitForFunction((a) => { const l = PMTEST.vf().CP.loop; return l && Math.abs(l.a - a) < 6; }, a0);
  const F = await p.evaluate(() => { const f = PMTEST.nw().spgFind, x = (w) => ({ w }); return [f([x("zz0"), x("zz0"), x("zz5")]), f([x("zzz"), x("z0z")]), f([x("0zz"), x("zzz")])]; }); assert.deepStrictEqual(F.map((q) => [q.fix.length, q.stay.length, q.back.length]), [[0, 1, 0], [0, 0, 1], [1, 0, 0]]);
  await p.evaluate(() => { const C = Object.values(PMTEST.vf().SGC.d)[0]; C.c[1].pt = { all: [60, 14], high: [12, 9], up: [10, 4] }; const h = document.createElement("div"); h.id = "tst"; document.getElementById("cp-f-files").open = true; document.getElementById("msd-box").after(h); PMTEST.nw().patShare(h); }); assert.match(await p.textContent("#pat-share"), /9 of 14/); await o.shot("#pat-share", "share"); assert.deepStrictEqual(errs, []);
});
test("strain and score: finds when the scores slip, and stays quiet without enough of them", async () => {
  const o = await open(), { p, errs } = o; const R = await p.evaluate(() => {
    const X = PMTEST.nw(), CO = PMTEST.ca().CO, H = {}, now = Date.now(), none = X.ssnPair(); CO.ss = []; for (let d = 1; d <= 5; d++) { const s = now - d * 864e5; CO.ss.push({ s, e: s + 40 * 6e4, v: 1500, u: 20, hi: 300, ld: 0, st: 0, kb: 1 }); [["A", 4, 86], ["B", 10, 82], ["A", 20, 85], ["B", 34, 71], ["A", 38, 76]].forEach(([k, m, sc]) => { (H["song:" + k] = H["song:" + k] || []).push({ d: s + m * 6e4, s: sc, p: {} }); }); }
    localStorage.setItem("pm-score2", JSON.stringify(H)); const h = document.createElement("div"); h.id = "tst"; document.getElementById("cp-f-files").after(h); X.ssnBox(h); return [none.B.length, X.ssnPair()];
  }); assert.strictEqual(R[0], 0); assert.strictEqual(R[1].rest, 30, JSON.stringify(R[1])); assert.match(await p.textContent("#ssn-tired"), /After about 30 minutes/); await o.shot("#ssn-tired", "tired"); assert.deepStrictEqual(errs, []);
});
