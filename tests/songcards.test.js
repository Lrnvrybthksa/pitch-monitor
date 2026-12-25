/* Song cards: an original with all its covers and their scores, and recent files in Vocal studio. */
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
/* three covers of the same song: a rough one, one with only the last line rough, and a good one that starts 1.5 s later and higher */
const WL = WORDS.concat(WORDS.map((w) => ({ ...w, m: w.m + 1 }))), rough = (w, i) => ({ ...w, m: w.m + (i % 3 === 1 ? 2 : 0), e: i % 2 ? -0.45 : 0.4 });
const orig = wavFile("My Song (vocals)", sing(WL).y), back = wavFile("My Song instrumental", sing(WL.map((w) => ({ ...w, m: w.m - 12 }))).y), c1 = wavFile("take one", sing(WL.map(rough), { fs: 1.1 }).y), c2 = wavFile("take two", sing(WL.map((w, i) => (i >= 42 ? rough(w, i) : { ...w, e: 0.12 })), { fs: 1.1 }).y), c3 = wavFile("take three", sing(WL.map((w, i) => (i ? w : { ...w, gap: 2.2 })), { fs: 1.1, tr: 2 }).y);
const other = wavFile("another vocals", sing([57, 59, 57, 64, 61, 56, 59, 66, 57, 61, 63, 56, 60, 62, 58, 65].map((m, i) => ({ v: "aoiue"[i % 5], m, d: 0.3 + 0.1 * (i % 4), c: "st"[i % 2], gap: i % 3 ? 0 : 0.5 }))).y);
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

test("each cover is scored on the song's card, with what got better, and opens again with one tap", async () => {
  const { p, errs, tab, covers, load, now, shot } = await open(); await load("#cp-f1", orig); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent)); await load("#cp-f2", c1); await now("Cover 1"); assert.match(await p.textContent("#sg-now"), /first scored cover/); await load("#cp-f2", c2); await now("Cover 2"); await load("#cp-f2", c3); await now("Cover 3");
  const C = await covers(); assert.strictEqual(C.length, 1); assert.strictEqual(C[0][1].length, 3); const [a, b, c] = C[0][1]; assert.ok(a < 65 && b > a + 8 && c > b && c > 88, "scores " + C[0][1]); assert.ok(/My Song/.test(C[0][0]) && !/vocals/i.test(C[0][0]), C[0][0]);
  const t = await p.textContent("#sg-now"); assert.match(t, new RegExp("Up " + (c - b) + " from Cover 2. Your best one yet")); assert.match(t, /Better than last time:/); await shot("#sg-now", "now");
  /* the better part is at the end, where cover 2 was rough */
  const at = await p.evaluate(() => { const b = [...document.querySelectorAll("#sg-now button")].find((x) => /–/.test(x.textContent)); b.click(); return [b.textContent, PMTEST.vf().CP.activeSpot.t]; }); assert.ok(at[1] >= 20, at.join());
  /* the page's settings and "follow my timing" don't change the score; moving the timing does, on the same cover */
  await p.evaluate(() => { const s = document.getElementById("cp-tol"); s.selectedIndex = 0; s.dispatchEvent(new Event("change")); }); await p.waitForTimeout(700); assert.deepStrictEqual((await covers())[0][1], [a, b, c]);
  await p.click("#cptb-results"); await p.click("text=All my covers of this song"); await p.waitForSelector(".sg-cov"); assert.strictEqual(await p.$$eval(".sg-cov", (x) => x.length), 3); assert.match(await p.textContent(".sg-card"), /3 covers · best \d+/); await shot("#sg-box", "card");
  /* the first one again: the same score, no new row, and the timing that was found is used */
  await p.click('.sg-cov >> nth=2 >> button:text-is("Compare")'); await now("Cover 1"); assert.match(await p.textContent("#cp-msg"), /song card/); assert.deepStrictEqual((await covers())[0][1], [a, b, c]); assert.match(await p.textContent("#sg-now"), /first scored/);
  /* after a reload it's all there, and the big button opens both files */
  await p.reload(); await tab("compare"); await p.waitForFunction(() => PMTEST.vf().SGC.rec.length === 4); await p.click("#sg-box > summary"); await p.click(".sg-card > summary"); await p.click("text=▶ Compare Cover 3"); await now("Cover 3"); assert.deepStrictEqual((await covers())[0][1], [a, b, c]);
  /* rename, remove */
  await p.evaluate(() => { document.getElementById("cp-f-files").open = true; }); await p.fill('[aria-label="Name of Cover 3"]', "Bathroom take"); await p.press('[aria-label="Name of Cover 3"]', "Enter"); assert.match(await p.textContent("#sg-now"), /Bathroom take/); await p.click('[aria-label="Remove Cover 2"]'); assert.strictEqual((await covers())[0][1].length, 2); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepStrictEqual(errs, []);
});

test("the wrong song isn't added unless I say so, and a cover against a cover isn't either", async () => {
  const { p, errs, covers, load, now } = await open(); await load("#cp-f1", orig); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent)); await load("#cp-f2", other); await now("don't sound like the same song"); assert.deepStrictEqual(await covers(), []); await load("#cp-f2", c1); await now("Cover 1"); await load("#cp-f1", c1); await p.waitForFunction(() => /Lined up/.test(document.getElementById("cp-msg").textContent)); await load("#cp-f2", c2); await p.waitForFunction(() => PMTEST.vf().CP.b.name.includes("two")); await p.waitForTimeout(900); assert.strictEqual((await covers()).length, 1); assert.strictEqual((await covers())[0][1].length, 1); assert.deepStrictEqual(errs, []);
});

test("Vocal studio: recent files with one tap, and a card opens lined up, with its backing, already matched", async () => {
  const { p, errs, tab, load, now, shot } = await open(); await load("#cp-f1", orig); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent)); await load("#cp-f2", c3); await now("Cover 1");
  await p.evaluate(async (d) => { const b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)); await PMTEST.vf().recentRemember(new File([b], "My Song instrumental.wav", { type: "audio/wav" })); }, fs.readFileSync(back).toString("base64"));
  await tab("vfx"); await p.click("#vf-recbox summary"); await p.click('#rc-vfx button:has-text("take three")'); await p.waitForFunction(() => PMTEST.vf().VF.tracks.length === 1 && !PMTEST.vf().VF.tracks[0].blob); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks[0].kind), "voice"); await shot("#vf-recbox", "recent"); await p.waitForTimeout(400);
  await tab("compare"); await p.click("#cptb-results"); await p.click("text=All my covers of this song"); await p.click('.sg-card summary:text-is("Files and name")'); await p.selectOption('.sg-card [data-k="b"]', { label: "🎸 My Song instrumental" }); await p.click('.sg-cov button:has-text("Open in studio")'); await p.waitForFunction(() => /^Matched/.test(document.getElementById("vf-msg").textContent), null, { timeout: 40000 });
  const r = await p.evaluate(() => { const X = PMTEST.vf(), V = X.VF; return { t: V.tracks.map((t) => [t.kind, !!t.guide, X.vfAt(t)]), info: V.tracks[0].minfo, n: V.mname, kept: V.mixes.length }; }); assert.strictEqual(r.t.length, 3); assert.deepStrictEqual(r.t.map((x) => x[0]), ["voice", "music", "voice"]); assert.ok(r.t[2][1]); assert.strictEqual(r.kept, 1, "the mix that was open is kept"); assert.match(r.n, /My Song · Cover 1/); assert.strictEqual(r.info.miss, 0);
  /* the cover starts 1.5 s later in its file, so the original and the backing wait for it */
  assert.ok(Math.abs(r.t[1][2] - r.t[2][2]) < 0.001 && r.t[1][2] > 1.2 && r.t[1][2] < 1.8, JSON.stringify(r.t)); assert.ok(Math.abs(r.t[0][2]) < 0.25, "the matched voice needs almost no moving: " + r.t[0][2]); assert.deepStrictEqual(errs, []);
  await tab("compare"); await p.click('.sg-card button:has-text("Sing it")'); await p.waitForFunction(() => !document.getElementById("song-player").hidden && /instrumental/.test(document.getElementById("panel-song").textContent), null, { timeout: 30000 });
});

test("files a card needs outlive the last 15, folders become cards, and backups join covers from two devices", async () => {
  const { p, errs, tab, load, now } = await open(); await load("#cp-f1", orig); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent)); await load("#cp-f2", c1); await now("Cover 1");
  const r = await p.evaluate(async () => { const X = PMTEST.vf(); for (let i = 0; i < 20; i++) await X.recentRemember(new File([new Uint8Array(100 + i)], "file" + i + ".wav")); await new Promise((q) => setTimeout(q, 300)); const C = Object.values(X.SGC.d)[0], ids = X.SGC.rec.map((x) => x.id); return [ids.length, ids.includes(C.o), ids.includes(C.c[0].id)]; }); assert.deepStrictEqual(r, [17, true, true]);
  await tab("vfx"); assert.ok(await p.evaluate(() => document.querySelectorAll("#rc-vfx > button").length <= 17)); await p.click("#vf-recbox summary"); await p.click('#rc-vfx button:has-text("Show 2 more")'); await p.waitForSelector('#rc-vfx button:has-text("Show fewer")');
  const T = await p.evaluate(() => ["Algo de mí (Vocals).mp3", "Camilo_Sesto_-_Perdoname_vocals.wav", "vocals.wav", "01 Hello - Lead Vocals.wav"].map(PMTEST.vf().sgcTidy)); assert.deepStrictEqual(T, ["Algo de mí", "Camilo Sesto - Perdoname", "vocals", "01 Hello"]);
  const m = await p.evaluate(() => { const f = PMTEST.me().bkMix; if (!f) return null; const A = { s1: { n: "X", o: "o", c: [{ id: "a", d: 1, u: 5, s: 60 }] } }, B = { s1: { n: "X", o: "o", b: "bk", c: [{ id: "a", d: 1, u: 9, s: 66 }, { id: "b", d: 2, u: 2, s: 70 }] }, s2: { n: "Y", c: [] } }; return JSON.parse(f("pm.cards", JSON.stringify(A), JSON.stringify(B))); }); if (m) { assert.deepStrictEqual(m.s1.c.map((x) => x.s), [66, 70]); assert.strictEqual(m.s1.b, "bk"); assert.ok(m.s2); } else assert.fail("bkMix isn't in the test hook");
  /* folders, once */
  await p.evaluate(async () => { const X = PMTEST.vf(), R = X.SGC.rec, put = (r, o) => new Promise((ok) => { const q = indexedDB.open("pitchy-files"); q.onsuccess = () => { const t = q.result.transaction("recent", "readwrite"); t.objectStore("recent").put(Object.assign({}, r, o)); t.oncomplete = () => { q.result.close(); ok(); }; }; }); const F = R.filter((x) => /^file/.test(x.name)); await put(F[0], { folder: "Bésame", kind: "vocals" }); await put(F[1], { folder: "Bésame", kind: "take" }); await put(F[2], { folder: "Bésame", kind: "backing" }); localStorage.removeItem("pmx-sgf"); });
  await p.reload(); await p.waitForFunction(() => Object.values(PMTEST.vf().SGC.d).length === 2); assert.ok(await p.evaluate(() => { const C = Object.values(PMTEST.vf().SGC.d).find((x) => x.n === "Bésame"); return C && !!C.b && C.c.length === 1 && C.c[0].s == null; })); assert.deepStrictEqual(errs, []);
});
