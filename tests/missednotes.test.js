/* My missed notes, skipping a harmony part, updating old scores, and the vibrato trainer. */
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
const orig = wavFile("Four Song (vocals)", sing(LONG, { vib: 0.6 }).y);
/* mine: straight notes, two wrong ones and a few flat ones; two: the same with one of the wrong ones fixed */
const take = (bad) => sing(LONG.map((w, i) => ({ ...w, e: i % 7 === 3 ? -0.45 : 0.03, m: w.m + (bad.includes(i) ? 2 : 0) })), { fs: 1.06, vib: 0 }).y, mine = wavFile("take one", take([8, 13])), two = wavFile("take two", take([13]));
/* another singer takes over the original from 5 to 9 seconds with other notes */
const O2 = sing(LONG, { vib: 0.3 }), at0 = O2.on[6], at1 = O2.on[11] + LONG[11].d, harm = Float32Array.from(O2.y), hv = sing(LONG.slice(6, 12).map((w) => ({ ...w, m: w.m + 4, gap: 0 })), { fs: 0.9, vib: 0.1 }).y; for (let i = 0; i < hv.length && i < (at1 - at0) * sr; i++) harm[(at0 * sr | 0) + i] = hv[i];
const taken = wavFile("Taken Song (vocals)", harm), good = wavFile("good take", sing(LONG, { fs: 1.06, vib: 0 }).y);
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  await p.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const c = window.__mic = window.__mic || new AudioContext({ sampleRate: 44100 }); await c.resume(); window.__out = c.createMediaStreamDestination(); return window.__out.stream; }; window.__sing = (a) => { const b = __mic.createBuffer(1, a.length, 44100); b.getChannelData(0).set(a); const s = __mic.createBufferSource(); s.buffer = b; s.connect(__out); s.start(); }; }); p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });






const card = (p) => p.evaluate(() => Object.values(PMTEST.vf().SGC.d)[0]), two2 = async (o, a, b) => { await o.load("#cp-f1", a); await wait(o.p, "cp-msg", /Original ready/); await o.load("#cp-f2", b); await o.now("Cover 1"); await o.p.waitForSelector("#cvs-kept", { state: "attached" }); };
const voice = (p, m, d, vib, vr) => p.evaluate((a) => __sing(a), Array.from(sing([{ v: "a", m, d }], { vib, vr }).y, (v) => +v.toFixed(4)));
const page = async (o, sel, n) => { if (!process.env.SHOT) return; await o.p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), sel); await o.p.waitForTimeout(150); await o.p.screenshot({ path: process.env.SHOT + n + ".png" }); };
test("my missed notes: saved with the spot, sung back, checked off, and back when a newer cover misses it", async () => {
  const o = await open(), { p, errs } = o; await two2(o, orig, mine); let C = await card(p); const L = C.c[0].ms, S = JSON.stringify(L); assert.ok(L.length >= 3 && L.filter((z) => z[3] === "note").length === 2, S); assert.ok(L.some((z) => z[3] === "flat" && z[4] < -25), S);
  await p.evaluate(() => { document.getElementById("cp-f-files").open = true; document.getElementById("msd-box").open = true; }); assert.strictEqual(await p.textContent("#msd-sum"), L.length + " to practice"); await page(o, "#msd-box", "msd");
  /* tap the second wrong one: it opens there, I sing it, and it's off the list */
  const z = L.filter((q) => q[3] === "note")[1], i = L.indexOf(z); await p.click(".msd-row >> nth=" + i + " >> button >> nth=0"); await p.waitForFunction(() => PMTEST.ca().PP.P); assert.deepStrictEqual(await p.evaluate(() => { const P = PMTEST.ca().PP, x = P.L[P.k]; return [+x.a.toFixed(2), x.want, P.L.length]; }), [z[0], z[2], L.length]);
  await p.click("#fx-go"); await p.waitForFunction(() => PMTEST.ca().FX.st === "sing", null, { timeout: 15000 }); await voice(p, z[2], 1.4, 0); await p.waitForFunction((n) => document.getElementById("msd-sum").textContent === n + " to practice", L.length - 1, { timeout: 8000 }); await p.click("#fx-stop");
  await p.evaluate(() => { document.getElementById("cp-f-files").open = true; }); await p.click(".msd-row >> nth=0 >> button >> nth=1"); assert.strictEqual(await p.textContent("#msd-sum"), L.length - 2 + " to practice"); assert.match(await p.evaluate(() => PMTEST.vf().cvsTell()[0]), new RegExp("still to practice: " + (L.length - 2) + " of " + L.length));
  /* a newer cover: its own list, and the one I sang back is there again because it was missed again */
  await p.waitForTimeout(30); await o.load("#cp-f2", two); await o.now("Cover 2"); await p.waitForFunction(() => { const C = Object.values(PMTEST.vf().SGC.d)[0]; return C.c[1] && C.c[1].ms; }); const m = await p.evaluate(() => { const C = Object.values(PMTEST.vf().SGC.d)[0], q = PMTEST.vf().msdOpen(C); return { old: C.c[0].ms, name: q.x.n, L: q.L.map((z) => [z[2], z[3]]) }; }); assert.strictEqual(m.old, undefined); assert.strictEqual(m.name, "Cover 2"); assert.strictEqual(m.L.filter((q) => q[1] === "note").length, 1, JSON.stringify(m)); assert.deepStrictEqual(errs, []);
});
test("a harmony part can be skipped by dragging on the chart, and it comes back", async () => {
  const o = await open(), { p, errs } = o; await two2(o, taken, good); const s0 = (await card(p)).c[0].s; await p.evaluate(() => { const z = document.getElementById("cp-zoom"); z.value = "0"; z.dispatchEvent(new Event("change")); }); await p.click("#hmp-go"); await p.evaluate(() => document.querySelector("#cp-canvas").scrollIntoView({ block: "center" }));
  const b = await (await p.$("#cp-canvas")).boundingBox(), D = await p.evaluate(() => PMTEST.vf().CP.ta.length * PMTEST.vf().CP.hop), x = (t) => b.x + 34 + t / D * (b.width - 34); await p.mouse.move(x(at0 - 0.1), b.y + 100); await p.mouse.down(); await p.mouse.move(x((at0 + at1) / 2), b.y + 100, { steps: 4 }); await p.mouse.move(x(at1 + 0.1), b.y + 100, { steps: 4 }); await p.mouse.up();
  await p.waitForSelector(".hmp-x"); await p.waitForFunction((s) => Object.values(PMTEST.vf().SGC.d)[0].c[0].s > s, s0, { timeout: 8000 }); const s1 = (await card(p)).c[0].s; assert.ok(s0 < 85 && s1 >= 95, s0 + " to " + s1); assert.ok(await p.evaluate(([a, c]) => PMTEST.ca().CA.ph.every((q) => q.X.every((z) => z.b <= a + 0.3 || z.a >= c - 0.3)), [at0, at1])); await p.waitForTimeout(400); await page(o, "#cp-canvas", "hmp");
  await p.evaluate(() => document.querySelector("#cp-coachgo").click()); await p.waitForFunction(() => PMTEST.vf().PGC.S, null, { timeout: 40000 }); assert.ok(await p.evaluate(([a, c]) => PMTEST.vf().PGC.S.L.every((l) => Math.min(l.rb, c) - Math.max(l.ra, a) < (l.rb - l.ra) * 0.5), [at0, at1]), "the coach leaves the part alone too");
  /* kept for next time, and one tap counts it again */
  await p.reload(); assert.strictEqual(await p.evaluate(() => Object.values(PMTEST.vf().HMP.d)[0].length), 1); await o.tab("compare"); await o.load("#cp-f1", taken); await o.load("#cp-f2", good); await p.waitForSelector(".hmp-x"); await p.click(".hmp-x"); await p.waitForFunction((s) => Object.values(PMTEST.vf().SGC.d)[0].c[0].s === s, s0, { timeout: 8000 }); assert.deepStrictEqual(errs, []);
});
test("old scores are updated in one go, without touching the takes that are current", async () => {
  const o = await open(), { p, errs } = o; await two2(o, orig, mine); await o.load("#cp-f2", good); await o.now("Cover 2"); await p.waitForFunction(() => Object.values(PMTEST.vf().SGC.d)[0].c.length === 2 && Object.values(PMTEST.vf().SGC.d)[0].c[1].s); const was = (await card(p)).c.map((x) => x.s);
  await p.evaluate(() => { const C = Object.values(PMTEST.vf().SGC.d)[0]; C.c[0].s = 31; delete C.c[0].v; C.c.push({ id: "gone.wav|5", n: "Old one", s: 40, d: 5, l: 0, k: 0 }); localStorage.setItem("pm.cards", JSON.stringify(PMTEST.vf().SGC.d)); }); await p.reload(); await o.tab("compare"); await p.evaluate(() => { document.getElementById("cp-f-files").open = true; document.getElementById("sg-box").open = true; });
  await p.waitForSelector("#rsc-go"); assert.match(await p.textContent("#rsc-box"), /1 older cover was scored.*1 more can't be updated/); await page(o, "#rsc-box", "rsc"); await p.click("#rsc-go"); await p.waitForFunction(() => /Updated 1 score/.test(document.getElementById("rsc-box").textContent), null, { timeout: 30000 }); const now = (await card(p)).c; assert.deepStrictEqual(now.map((x) => x.s), [was[0], was[1], 40]); assert.strictEqual(now[0].v, RULES); assert.strictEqual(await p.$("#rsc-go"), null); assert.deepStrictEqual(errs, []);
});
test("the vibrato trainer shows both waves, listens, and says when mine matches", async () => {
  const o = await open(), { p, errs } = o; await two2(o, orig, good); await p.click("#cptb-fix"); await p.click("#vbt-box summary"); assert.match(await p.textContent("#vbt-sum"), /^0 of \d+ like theirs/); assert.match(await p.textContent("#vbt-say"), /You hold this one straight/); const T = await p.evaluate(() => { const q = PMTEST.vf().VBT.L[0]; return q.A; }); assert.ok(Math.abs(T.rate - 5.5) < 0.6 && Math.abs(T.amp - 60) < 15, JSON.stringify(T)); await page(o, "#vbt-wave", "vbt1");
  const tuner = await p.isVisible("#card"); const turn = async () => { await p.click("#vbt-go"); await p.waitForFunction(() => PMTEST.vf().VBT.st === "sing", null, { timeout: 15000 }); }; await turn(); await voice(p, 57, 2.4, 0); await p.waitForFunction(() => /straight note/.test(document.getElementById("vbt-say").textContent), null, { timeout: 6000 }); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VBT.on), true, "a straight note doesn't pass");
  await p.waitForTimeout(1500); await voice(p, 57, 3.5, 0.6, 5.4); await p.waitForTimeout(1200); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "vbt2.png" }); assert.ok(await p.evaluate(() => { const r = document.getElementById("vbt-say").getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && !!e.closest("#vbt-in"); }), "the live tip isn't covered"); await p.waitForFunction(() => /You matched their vibrato/.test(document.getElementById("vbt-say").textContent), null, { timeout: 8000 }); assert.match(await p.textContent("#vbt-sum"), /^1 of/); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VBT.on), false); assert.strictEqual(await p.isVisible("#card"), tuner, "the live tuner doesn't pop up"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepStrictEqual(errs, []);
});
