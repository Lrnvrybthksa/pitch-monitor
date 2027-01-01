/* Key changes, what I adjusted for, how sure, was I fair, me then and now, the five-minute fix, and a score to aim for. */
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

const long = [0, 1, 2].flatMap((k) => LONG.map((w) => ({ ...w, m: w.m + [0, 2, -1][k] }))), songL = wavFile("Key Song (vocals)", sing(long, { vib: 0.4 }).y), half = Math.round(long.length * 2 / 3);
const box = (p, id) => p.evaluate((i) => { const d = document.querySelector(i); d.open = true; d.scrollIntoView(); }, id);
for (const [name, v] of [["phone", {}], ["tablet", { viewport: { width: 890, height: 534 }, deviceScaleFactor: 1.5 }]]) test("the music changes key: asked, counted, listed, and undone (" + name + ")", async () => {
  const o = await start(songL, wavFile("up " + name, sing(own(long, (w, i) => ({ m: w.m + (i >= half ? 2 : 0) })), V).y), v), { p, errs } = o, s0 = (await x0(o)).s; await p.click("#cptb-results"); await p.waitForSelector("#kc-ask"); assert.match(await p.textContent("#kc-ask"), /From \d:\d\d on you sing 2 half steps higher/); await o.shot("#kc-ask", "kc-" + name);
  await p.click("#kc-ask button >> nth=0"); await p.waitForSelector("#kc-on"); await p.waitForFunction((s) => Object.values(PMTEST.vf().SGC.d)[0].c[0].s >= s + 8, s0); const x = await x0(o); console.log("key change " + s0 + " to " + x.s + " " + JSON.stringify(x.kc)); assert.ok(x.s >= 90 && x.kc.length === 1 && x.kc[0][2] === 2, JSON.stringify(x)); await idle(o);
  assert.ok(await p.evaluate(() => PMTEST.nw().CA.ph.flatMap((q) => q.X).filter((z) => z.kind === "note").length < 4), "the coach's lines follow it too"); await box(p, "#adj-box"); assert.match(await p.textContent("#adj-box"), /higher than the original/); await o.shot("#sg-now", "res-" + name); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click("#kc-on button"); await p.waitForFunction((s) => Math.abs(Object.values(PMTEST.vf().SGC.d)[0].c[0].s - s) <= 1, s0); assert.strictEqual(await p.$("#kc-ask"), null); assert.deepStrictEqual(errs, []);
});
test("wrong notes here and there aren't taken for a key change", async () => {
  const o = await start(songL, wavFile("odd", sing(own(long, (w, i) => ({ m: w.m + (i % 4 === 1 ? 2 : i % 7 === 3 ? -2 : 0) })), V).y)), { p, errs } = o; await p.click("#cptb-results"); await idle(o); await p.waitForTimeout(600); assert.strictEqual(await p.$("#kc-ask"), null); assert.deepStrictEqual(errs, []);
});
test("another speed is listed, and switching it off and on scores again", async () => {
  const o = await start(songL, wavFile("slow", sing(own(long, (w) => ({ d: w.d * 1.08, gap: w.gap * 1.08 })), V).y)), { p, errs } = o, s0 = (await x0(o)).s; assert.ok(s0 >= 88, "followed: " + s0); await p.click("#cptb-results"); await box(p, "#adj-box"); assert.match(await p.textContent("#adj-box"), /% slower/); await box(p, "#sure-box"); assert.match(await p.textContent("#sure-box"), /line it up by ear/); assert.ok((await x0(o)).su < 2);
  await p.click("#adj-sl"); await p.waitForFunction((s) => Object.values(PMTEST.vf().SGC.d)[0].c[0].s < s - 15, s0); assert.strictEqual((await x0(o)).nf, 1); await p.waitForFunction(() => /Turn on/.test((document.getElementById("adj-sl") || {}).textContent)); await p.click("#adj-sl"); await p.waitForFunction((s) => Object.values(PMTEST.vf().SGC.d)[0].c[0].s === s, s0); assert.strictEqual((await x0(o)).nf, undefined); assert.deepStrictEqual(errs, []);
});
test("was I fair: six lines by ear, side by side, kept, told to the coach, and the score stays", async () => {
  const o = await start(songL, wavFile("mixed", sing(own(long, (w, i) => ({ m: w.m + (i % 24 < 6 ? 3 : 0) })), V).y)), { p, errs } = o, s0 = (await x0(o)).s; await p.click("#cptb-results"); await idle(o); await box(p, "#rvc-box"); await p.click("#rvc-go"); await o.shot("#rvc-box", "rvc-ask"); const n = +/of (\d)/.exec(await p.textContent("#rvc-in b"))[1]; assert.ok(n >= 3); assert.doesNotMatch(await p.textContent("#rvc-in"), /Me:/);
  for (let i = 0; i < n; i++) { await p.click(".rvc-a >> nth=2"); } await p.waitForSelector("#rvc-out"); await o.shot("#rvc-box", "rvc-out"); const L = await p.evaluate(() => PMTEST.vf().CO ? PMTEST.vf().CO.rvc : JSON.parse(localStorage.getItem("pm.coach")).rvc); assert.strictEqual(L.length, 1); assert.ok(L[0].L.some((z) => z[3] === 0) && L[0].L.some((z) => z[3] === 2), JSON.stringify(L)); assert.match(await p.textContent("#rvc-out"), /I was stricter/); assert.strictEqual((await x0(o)).s, s0);
  const M = await p.evaluate(() => { const X = PMTEST.nw(), a = JSON.stringify({ rvc: [{ d: 1, c: "a", L: [] }], fxs: [{ d: 5, a: 1, b: 2 }], eh: [1] }), b = JSON.stringify({ rvc: [{ d: 2, c: "b", L: [] }], fxs: [{ d: 5, a: 1, b: 2 }, { d: 6 }], eh: [1] }); try { const r = X.bkMix("pm.coach", a, b), q = typeof r === "string" ? JSON.parse(r) : r; return [q.rvc.length, q.fxs.length]; } catch (e) { return String(e); } }); assert.deepStrictEqual(M, [2, 2]); assert.deepStrictEqual(errs, []);
});
test("the five-minute fix: the weakest lines, sung again, before and after", async () => {
  const good = sing(own(two), V).y, o = await start(song2, wavFile("bad lines", sing(own(two, (w, i) => ({ m: w.m + (i >= 6 && i < 12 ? 3 : i >= 30 && i < 36 ? -3 : 0) })), V).y)), { p, errs } = o; await mic(p); await voices(p, { good }); await p.click("#cptb-results"); await idle(o); await p.click("#fxs-go"); await p.waitForSelector("#rtk-rec"); assert.match(await p.textContent("#rtk-box"), /of 5 min/); const n = await p.evaluate(() => PMTEST.nw().RTK.L.length); assert.ok(n >= 1 && n <= 3);
  for (let i = 0; i < n; i++) { const s = singIn(p, "good"); await p.click("#rtk-rec"); await s; await p.waitForSelector("#rtk-res", { timeout: 40000 }); if (i < n - 1) await p.click("#rtk-next"); } await p.waitForSelector("#fxs-end"); assert.match(await p.textContent("#fxs-end"), /\d+ → \d+/); await o.shot("#rtk-box", "fxs"); const F = await p.evaluate(() => JSON.parse(localStorage.getItem("pm.coach")).fxs); assert.ok(F.length === 1 && F[0].b > F[0].a + 3, JSON.stringify(F)); assert.deepStrictEqual(errs, []);
});
test("a score to aim for: one tap sets the goal and plans seven days", async () => {
  const o = await start(song2, wavFile("so so", sing(own(two, (w, i) => ({ m: w.m + (i % 6 === 2 ? 3 : 0) })), V).y)), { p, errs } = o, s0 = (await x0(o)).s; await p.click("#cptb-results"); await p.waitForSelector("#aim-box"); await o.shot("#aim-box", "aim-ask"); await p.click(".aim-b >> nth=0"); await p.waitForFunction(() => /is the goal/.test(document.getElementById("aim-box").textContent)); await o.shot("#aim-box", "aim-on");
  const C = await p.evaluate(() => JSON.parse(localStorage.getItem("pm.coach"))); assert.strictEqual(C.tgt.length, 1); assert.ok(C.tgt[0].goal > s0 && C.tgt[0].goal % 5 === 0); assert.strictEqual(Object.values(C.plans).filter((x) => x.src === "song").length, 7); assert.match(await p.textContent("#aim-box"), /7 days left/); assert.deepStrictEqual(errs, []);
});
test("me then and now: the oldest and the newest cover play, equally loud", async () => {
  const o = await start(song2, wavFile("then", sing(own(two), V).y)), { p, errs } = o; await cover(o, wavFile("now", sing(own(two, () => ({ e: 0.1 })), V).y.map((v) => v * 0.3)), 2);
  await p.evaluate(() => { const C = Object.values(PMTEST.vf().SGC.d)[0], K = JSON.parse(localStorage.getItem("pm.coach") || "{}"); C.c[0].d = Date.now() - 60 * 864e5; localStorage.setItem("pm.cards", JSON.stringify(PMTEST.vf().SGC.d)); K.mty = C.c.map((x) => ({ d: x.d, k: x.id, n: x.n, v: { lo: 1, pr: 1, hnr: 12, dyn: 6 } })); localStorage.setItem("pm.coach", JSON.stringify(K)); }); await p.reload(); await o.tab("coach"); await p.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => /My sound/.test(x.textContent)); if (b) b.click(); }); await p.waitForSelector("#tlb-time", { state: "attached" }); await go(o, "#tlb-time summary"); await p.waitForSelector("#tov-two");
  for (const i of [0, 1]) { await p.click("#tov-two button >> nth=" + i); await p.waitForFunction((n) => document.querySelector("#tlb-time [role=status]").textContent.includes("▶ Cover " + n), i + 1); } await o.shot("#tov-two", "tov"); assert.deepStrictEqual(errs, []);
});
