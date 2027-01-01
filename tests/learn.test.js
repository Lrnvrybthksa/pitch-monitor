/* After a song: one exercise for what went wrong, and back. How to reach the next score. Learning from another singer's version. Weak notes of covers reach the coach. */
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
/* mine: the melody with every third note wrong, straight tone. Theirs: closer, with a big vibrato, soft to loud, and fewer breaths */
const WL = WORDS.concat(WORDS.map((w) => ({ ...w, m: w.m + 1 }))), rough = (w, i) => ({ ...w, m: w.m + (i % 3 === 1 ? 2 : 0), e: i % 2 ? -0.45 : 0.4 });
const swell = (r) => { const n = r.y.length; for (let i = 0; i < n; i++) r.y[i] *= 0.12 + 0.88 * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / sr / 4)); return r; };
const orig = wavFile("My Song (vocals)", sing(WL).y), c1 = wavFile("take one", sing(WL.map(rough), { fs: 1.1 }).y), other = wavFile("someone else", swell(sing(WL.map((w) => ({ ...w, e: 0.1 })), { fs: 0.9 })).y);
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });

test("the way to the next score uses the score's own rules", async () => {
  const { p, errs } = await open();
  const r = await p.evaluate(() => { const T = PMTEST.pw(), P = { pitch: 82, notes: 61, timing: 74, steady: 88 }, s = Math.round(T.lvRaw(P)), of = s - T.lvRaw(P), L = T.lvList(s); return { s, L, Q: L.map((x) => T.lvPath(P, x, of)), got: L.map((x) => Math.round(T.lvRaw(T.lvPath(P, x, of)) + of)), P, inv: [T.lvInv("pitch", 80), T.lvInv("notes", 84), T.lvInv("timing", 85), T.lvInv("steady", 100)], one: T.lvRaw({ pitch: 90 }), hi: T.lvList(94), top: T.lvList(95) }; });
  assert.deepStrictEqual(r.L, [75, 80, 85, 90, 95]); assert.deepStrictEqual(r.got, r.L); assert.deepStrictEqual([r.hi, r.top], [[95], []]); assert.deepStrictEqual(await p.evaluate(() => PMTEST.pw().lvList(56)), [60, 65, 70, 75, 80, 85, 90, 95]); assert.ok(Math.abs(r.one - 90) < 0.01);
  r.inv.forEach((x, i) => assert.ok(Math.abs(x - [20, 0.1, 0.1, 5][i]) < 1e-6, String(x)));
  let was = r.P; r.Q.forEach((q) => { Object.keys(q).forEach((k) => assert.ok(q[k] >= was[k] && q[k] <= 100)); was = q; }); assert.ok(r.Q[0].notes > r.P.notes, "the weakest part goes up first"); assert.deepStrictEqual(errs, []);
});

test("a cover: steps to the next score, weak notes for the coach, and another singer to learn from", async () => {
  const { p, errs, load, now, shot } = await open(); await load("#cp-f1", orig); await wait(p, "cp-msg", /Original ready/); await load("#cp-f2", c1); await now("Cover 1"); await p.click("#cptb-results"); await p.waitForSelector("#sg-now .lv");
  /* the formula here is the one that made the score */
  const F = await p.evaluate(() => { const C = Object.values(PMTEST.vf().SGC.d)[0], x = C.c[0]; return { s: x.s, f: PMTEST.pw().lvRaw(x.p), nt: x.nt, pn: PMTEST.pw().patNotes(), w: PMTEST.pw().coFindings().weak.map((z) => z.text) }; });
  assert.ok(Math.abs(F.s - F.f) <= 1.01, F.s + " " + F.f); const lv = await p.textContent("#sg-now .lv"); assert.match(lv, /How to get to \d+/); assert.match(lv, /→/); assert.match(lv, /▶ Practice: /); assert.match(lv, /🔁 0:/); if (process.env.SHOT) { await p.setViewportSize({ width: 390, height: 2400 }); await shot("#sg-now", "steps"); await p.setViewportSize({ width: 390, height: 844 }); }
  await p.waitForFunction(() => PMTEST.pw().patNotes().length > 0); assert.match((await p.evaluate(() => PMTEST.pw().coFindings().weak.map((z) => z.text))).join(" "), /in your covers: off \d+ of \d+ times/);
  await p.click("#sg-now .lv summary"); assert.match(await p.textContent("#sg-now .lv details"), /95/);
  /* someone else's version, from the song's card */
  await p.click("text=All my covers of this song"); const before = await p.evaluate(() => JSON.stringify([PMTEST.pw().patFind(), PMTEST.pw().patNotes()])); await p.fill('[data-k="by"]', "Ana"); await p.setInputFiles('.sg-by input[type="file"]', other); await now("sung by Ana");
  const D = await p.evaluate(() => { const C = Object.values(PMTEST.vf().SGC.d)[0]; return { c: C.c.map((x) => [x.n, x.by || "", x.s, !!x.pt]), best: PMTEST.pw().sgcBest(C).n }; }); assert.strictEqual(D.c.length, 2); assert.deepStrictEqual([D.c[1][0], D.c[1][1], D.c[1][3]], ["Ana", "Ana", false]); assert.ok(D.c[1][2] > D.c[0][2]); assert.strictEqual(D.best, "Cover 1", "theirs is never my best");
  assert.strictEqual(await p.evaluate(() => JSON.stringify([PMTEST.pw().patFind(), PMTEST.pw().patNotes()])), before, "their mistakes aren't mine"); assert.match(await p.textContent("#ca-sum"), /about Ana's version/); assert.strictEqual(await p.locator("#sg-now .lv").count(), 0);
  await p.click('#sg-now button:has-text("Learn from it")'); await p.waitForSelector("#vs-learn", { timeout: 40000 }); await p.waitForTimeout(200); const t = await p.textContent("#vs-learn"); assert.match(t, /Vibrato on long notes/); assert.match(t, /Try this from Ana/); assert.match(t, /soft to loud more than you/); assert.ok(await p.locator(".vs-tip").count() <= 3); if (process.env.SHOT) { await p.setViewportSize({ width: 890, height: 1500 }); await p.waitForTimeout(300); await shot("#vs-box", "learnall"); await p.setViewportSize({ width: 390, height: 1500 }); await shot("#vs-learn", "learn"); await p.setViewportSize({ width: 390, height: 844 }); }
  const tr = await p.evaluate(() => ["x", "y", "o"].map((k) => PMTEST.pw().vsTraits(k))); assert.ok(tr[1].dyn - tr[0].dyn > 4, JSON.stringify(tr)); assert.ok(tr[0].own > tr[1].own);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.click('#vs-box button:has-text("Close")');
  /* the card: theirs in its own part; reload keeps it */
  await p.reload(); await p.evaluate(() => document.querySelector('button[data-mode="compare"]').click()); await p.waitForFunction(() => PMTEST.vf().SGC.rec.length === 3); await p.click("#sg-box > summary"); assert.match(await p.textContent(".sg-card > summary"), /1 cover · best/); await p.click(".sg-card > summary"); await p.waitForSelector(".sg-oth"); assert.strictEqual(await p.locator(".sg-cov").count(), 1); assert.match(await p.textContent(".sg-oth"), /Ana · \d+/); if (process.env.SHOT) { await p.setViewportSize({ width: 390, height: 1900 }); await shot(".sg-card", "card"); await p.setViewportSize({ width: 390, height: 844 }); }
  /* a brand-new file of mine, straight from the card */
  await p.setInputFiles('.sg-card input[type="file"] >> nth=0', wavFile("take two", sing(WL.map((w) => ({ ...w, e: 0.12 })), { fs: 1.1 }).y)); await now("Cover 2"); assert.match(await p.textContent("#sg-now"), /Up \d+ from Cover 1/, "Ana is skipped"); assert.strictEqual(await p.locator(".sg-cov").count(), 2);
  await p.click("#cptb-results"); await p.click("text=All my covers of this song");
  await p.click('.sg-oth button[aria-label="Remove Ana"]'); assert.strictEqual(await p.locator(".sg-oth").count(), 0); assert.deepStrictEqual(errs, []);
});

test("after a song: why it went wrong, one exercise, and back to that part", async () => {
  const { p, errs, tab, shot } = await open(); await tab("song"); await p.setInputFiles("#song-file", orig); await p.waitForFunction(() => PMTEST.sm().song.track, null, { timeout: 60000 }); await p.waitForTimeout(400);
  /* a pretend singer, an octave down, who misses what follows a big jump up */
  const sung = (f) => p.evaluate((f) => { const T = PMTEST.sm(), W = PMTEST.pw(), g0 = []; T.LR.rec = []; const w = Date.now(); let last = null, k = -99; for (let x = 0; x < T.song.dur; x += 0.03) { const g = T.trackAt(x); if (g == null) { last = null; continue; } const q = Math.round(g); if (last != null && q - last >= 4) k = q; else if (Math.abs(q - k) > 1) k = -99; last = q; const bad = f === "jump" ? k > 0 : f === "note" ? q === 64 : false; T.LR.rec.push({ st: x, m: g - 12 + (bad ? -0.5 : 0), ok: !bad, w }); g0.push(q); } return W.soWhy(); }, f);
  assert.strictEqual(await sung("good"), null, "nothing wrong: no exercise"); const j = await sung("jump"); assert.match(j.t, /mostly on/); assert.ok(await p.evaluate((n) => PMTEST.pw().coEx(n) >= 0, j.ex)); const n = await sung("note"); if (n && n.root != null) assert.strictEqual(n.root, 52, "in the octave it was sung"); await sung("jump");
  const D = await p.evaluate(() => { const T = PMTEST.pw(), SS = T.SS; SS.N = 40; SS.n = 20000; SS.ct = new Array(40).fill(0); SS.cok = new Array(40).fill(0); for (let i = 0; i < 40; i++) { SS.ct[i] = 500; SS.cok[i] = i < 10 ? 100 : 480; } T.COS.ses = { mode: "song", title: "x", db: [], t: {}, m: { 64: { t: 9000, ok: 6000, b: 0, a: 9000, j: 0, jt: 0 }, 67: { t: 9000, ok: 8000, b: 0, a: 9000, j: 0, jt: 0 } } }; T.coAfterSession("song"); return 1; }); assert.ok(D);
  await p.waitForSelector('#co-card button:has-text("▶ Practice")', { timeout: 15000 }); const c = await p.textContent("#co-card"); assert.match(c, /Your misses were mostly on/); assert.match(c, /Loop /); await shot("#co-card", "after"); if (process.env.SHOT) { await p.setViewportSize({ width: 890, height: 534 }); await p.screenshot({ path: process.env.SHOT + "after-tab.png" }); await p.setViewportSize({ width: 390, height: 844 }); }
  /* the full list, best to worst, no part twice, and the pop-up fits the screen */
  const L = await p.evaluate(() => PMTEST.pw().CO.db.slice(-1)[0].parts), all = [].concat(L.best, L.good, L.bad); assert.ok(L.best.length && L.good.length && L.bad.length, JSON.stringify(L)); assert.strictEqual(new Set(all.map((x) => x[0])).size, all.length); assert.ok(L.bad.every((x) => x[2] < 70) && L.best[0][2] >= L.good[0][2]); assert.match(c, /Best ★.*Good ✓.*Bad ✗/); assert.ok((await (await p.$("#co-card")).boundingBox()).y >= 0);
  await p.locator("#co-last .co-parts button").last().scrollIntoViewIfNeeded(); assert.strictEqual(await p.locator("#co-last .co-parts button").count(), all.length); if (process.env.SHOT) { await p.setViewportSize({ width: 390, height: 1500 }); await p.evaluate(() => { document.getElementById("co-card").style.visibility = "hidden"; }); await shot("#co-last", "last2"); await p.setViewportSize({ width: 390, height: 844 }); await p.evaluate(() => { document.getElementById("co-card").style.visibility = ""; }); }
  await p.click('#co-card button:has-text("▶ Practice")'); await p.waitForFunction(() => !document.getElementById("ex-back").hidden); assert.match(await p.textContent("#ex-back"), /Back to .+ at 0:/); assert.strictEqual(await p.evaluate(() => document.getElementById("ex-sel").selectedOptions[0].textContent.length > 0), true); await p.waitForTimeout(400); assert.ok(await p.isVisible("#ex-back")); await shot("#card", "back"); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "back2.png" });
  await p.click("#ex-back"); await p.waitForFunction(() => PMTEST.sm().song.loopOn && PMTEST.sm().song.playing); assert.ok(await p.isHidden("#ex-back")); await p.evaluate(() => document.getElementById("song-play").click()); await p.waitForFunction(() => !PMTEST.sm().song.playing);
  /* tap a part in the copy on the page: that part repeats */
  await p.evaluate(() => { const c = document.getElementById("co-card"); if (c) c.remove(); }); await p.locator("#co-last .co-parts button").first().click(); await p.waitForFunction((x) => { const s = PMTEST.sm().song; return s.playing && s.loopOn && Math.abs(s.loopA - Math.max(0, x[0] - 0.5)) < 0.01; }, L.best[0]); assert.deepStrictEqual(errs, []);
});
