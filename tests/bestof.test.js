/* Best-of take: the best line of each cover joined into one, against made-up covers whose good lines are known. */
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
function wavFile(name, x) {
  const f = path.join(os.tmpdir(), process.pid + "x-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
/* eight lines: take A has the first four right, take B the last four (quieter, and it starts 1.5 s later), take C is all right but two half steps up; nobody has line 3 */
const WL = WORDS.concat(WORDS.map((w) => ({ ...w, m: w.m + 1 }))), line = (i) => Math.floor(i / 6), bad = (w, i) => ({ ...w, m: w.m + (i % 2 ? 2 : 0), e: 0.3 }), take = (ok) => WL.map((w, i) => (ok(line(i)) ? { ...w, e: 0.08 } : bad(w, i)));
const orig = wavFile("My Song (vocals)", sing(WL).y), back = wavFile("My Song instrumental", sing(WL.map((w) => ({ ...w, m: w.m - 12 }))).y), c1 = wavFile("take one", sing(take((l) => l < 4 && l !== 2), { fs: 1.1 }).y), c2 = wavFile("take two", sing(take((l) => l > 3).map((w, i) => (i ? w : { ...w, gap: 2.2 })), { fs: 1.1 }).y.map((v) => v * 0.4)), c3 = wavFile("take three", sing(WL, { fs: 1.1, tr: 2 }).y);
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });

async function takes(L, o) { const X = await open(o); await X.load("#cp-f1", orig); await wait(X.p, "cp-msg", /Original ready/); for (let i = 0; i < L.length; i++) { await X.load("#cp-f2", L[i]); await X.now("Cover " + (i + 1)); } await X.p.click("#cptb-results"); await X.p.waitForSelector("#ca-best"); await X.p.waitForTimeout(500); return X; }
const built = (p) => p.waitForFunction(() => PMTEST.bo().BO.out && document.querySelector(".bo-row"), null, { timeout: 40000 });
test("best-of: covers in other keys: joins the ones that agree, and says so when none do", async () => {
  const X = await takes([c1, c3]), { p, errs, covers } = X, S = (await covers())[0][1]; const before = await p.evaluate(() => { const C = PMTEST.bo && PMTEST.ca().CP; return [C.key, C.lag, document.getElementById("cp-oct").checked, C.tb.length]; });
  /* the last loaded cover is the one in another key and has the top score: it can't be joined with the others */
  await p.click("#bo-go"); await wait(p, "ca-best", /different keys/);
  assert.match(await p.textContent("#ca-best"), /in the key of Cover 2/); const now2 = () => p.evaluate(() => { const C = PMTEST.ca().CP; return [C.key, C.lag, document.getElementById("cp-oct").checked, C.tb.length]; }); assert.deepStrictEqual(await now2(), before, "the page's own cover is untouched");
  /* a second one in the first key: those two are joined, though the odd one out has the top score */
  await X.load("#cp-f2", c2); await X.now("Cover 3"); await p.waitForTimeout(600); const b3 = await now2(); await p.click("#bo-go"); await built(p); assert.match(await p.textContent("#ca-best"), /Left out: Cover 2, sung in a different key/); assert.deepStrictEqual(await now2(), b3); assert.deepStrictEqual((await covers())[0][1].slice(0, 2), S); assert.deepStrictEqual(errs, []);
});
test("best-of: two takes in one key", async () => {
  const { p, errs, covers, shot } = await takes([c1, c2]), S = (await covers())[0][1]; await p.click("#bo-go"); await built(p);
  const R = await p.evaluate(() => { const B = PMTEST.bo().BO, y = B.out.getChannelData(0), sr = B.out.sampleRate, lv = (a, b) => { let e = 0, n = 0; for (let i = Math.round(a * sr); i < b * sr; i++) { e += y[i] * y[i]; n++; } return Math.sqrt(e / n); }; return { pick: B.pick, cut: B.cut, L: B.L.map((q) => [q.a, q.b]), r: B.T.map((t) => t.R.map((q) => +q.r.toFixed(2))), jump: B.cut.map((c) => { let m = 0; for (let i = Math.round((c - 0.03) * sr); i < (c + 0.03) * sr; i++) m = Math.max(m, Math.abs(y[i] - y[i - 1])); return m; }), lv: B.L.map((q) => lv(q[0] ?? q.a, q[1] ?? q.b)), dur: B.out.duration }; }); if (process.env.DBG) console.log(JSON.stringify(R));
  assert.strictEqual(R.pick.length, 8); [0, 1, 3].forEach((l) => assert.strictEqual(R.pick[l], 0, "line " + l)); [4, 5, 6, 7].forEach((l) => assert.strictEqual(R.pick[l], 1, "line " + l)); assert.ok(R.cut.length >= 1 && R.cut.every((c) => R.L.some((q, i) => R.L[i + 1] && c > q[1] - 0.05 && c < R.L[i + 1][0] + 0.05)), "cuts are between lines"); assert.ok(Math.max(...R.jump) < 0.01, "no clicks " + R.jump); const lo = Math.min(...R.lv), hi = Math.max(...R.lv); assert.ok(hi / lo < 1.6, "even volume " + R.lv);
  const t = await p.textContent("#ca-best"); const q = /It's (\d+)% on the notes\. Your closest single take, Cover \d, is (\d+)%/.exec(t); assert.ok(q && +q[1] > +q[2] + 15, t.slice(0, 200)); assert.match(t, /No take has this line yet/); await shot("#ca-best", "best");
  /* play, stop; another take for one line is heard and changes the sound */
  await p.click('[data-bo="all"]'); await p.waitForFunction(() => PMTEST.bo().BO.nodes && /Stop/.test(document.querySelector('[data-bo="all"]').textContent)); await p.click('[data-bo="all"]'); assert.strictEqual(await p.evaluate(() => PMTEST.bo().BO.nodes), null);
  const wav = () => p.evaluate(async () => { const B = PMTEST.bo(), u = new Uint8Array(await B.bufToWav(B.BO.out).arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }), one = await wav();
  await p.selectOption(".bo-row >> nth=0 >> select", "1"); await p.waitForFunction(() => PMTEST.bo().BO.nodes && PMTEST.bo().BO.nodes.id === 0 && PMTEST.bo().BO.pick[0] === 1); assert.notStrictEqual(await wav(), one); await p.selectOption(".bo-row >> nth=0 >> select", "0"); assert.strictEqual(await wav(), one, "and back again"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  /* the joined sound as if it were a cover: right on the original's clock, and better than both */
  const f = path.join(os.tmpdir(), process.pid + "x-joined.wav"); fs.writeFileSync(f, Buffer.from(one, "base64")); await p.setInputFiles("#cp-f2", f); await p.waitForFunction(() => /Cover 3/.test(document.getElementById("sg-now").textContent)); const N = (await covers())[0][1]; if (process.env.DBG) console.log(JSON.stringify(N)); assert.ok(N[2] > Math.max(N[0], N[1]) + 8, "scores " + N); assert.ok(Math.abs(await p.evaluate(() => PMTEST.ca().CP.lag)) < 0.1);
  /* a file named best-of gets no score */
  const g = path.join(os.tmpdir(), process.pid + "x-My Song best-of 1.wav"); fs.copyFileSync(f, g); await p.setInputFiles("#cp-f2", g); await p.waitForFunction(() => /best-of/.test(PMTEST.ca().CP.b.name)); await p.waitForTimeout(900); assert.strictEqual((await covers())[0][1].length, 3); assert.ok(await p.isHidden("#sg-now")); assert.deepStrictEqual(errs, []);
});
test("best-of: one cover says what's needed; save, Vocal studio, a new original closes it", async () => {
  const { p, errs, load, now } = await takes([c1], { acceptDownloads: true }); assert.match(await p.textContent("#ca-best"), /Once you have two covers/); assert.strictEqual(await p.$("#bo-go"), null);
  await load("#cp-f2", c2); await now("Cover 2"); await p.waitForSelector("#bo-go"); await p.waitForTimeout(500); await p.click("#bo-go"); await built(p);
  await p.click('#ca-best button:has-text("Save the MP3")'); await p.waitForFunction(() => { const b = [...document.querySelectorAll("#ca-best button")].find((x) => /Save the MP3/.test(x.textContent)); return b && !b.disabled; }, null, { timeout: 40000 });
  await p.click('[data-bo="all"]'); await p.waitForFunction(() => PMTEST.bo().BO.nodes); await p.click('#ca-best button:has-text("Vocal studio")'); await p.waitForFunction(() => PMTEST.bo().vf().tracks.some((t) => /Best-of 1/.test(t.name)), null, { timeout: 40000 }); assert.strictEqual(await p.evaluate(() => PMTEST.bo().BO.nodes), null, "leaving stops it"); assert.strictEqual(await p.evaluate(() => PMTEST.bo().BO.out), null, "and frees the memory");
  await p.evaluate(() => document.querySelector('button[data-mode="compare"]').click()); await p.waitForSelector("#bo-go"); await p.click("#bo-go"); await built(p); await load("#cp-f1", back); await p.waitForFunction(() => !PMTEST.bo().BO.C, null, { timeout: 40000 }); assert.deepStrictEqual(errs, []);
});
