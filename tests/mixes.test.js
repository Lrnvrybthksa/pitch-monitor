/* Vocal studio: undo, more than one mix, and the pitch chart (before and after matching). */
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
  const f = path.join(os.tmpdir(), "pmmix-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
const orig = wavFile("singer-vocals", sing(WORDS).y), mine = wavFile("mine-vocals", sing(loose(0.5, 1).map((w, i) => (i === 8 || i === 9 ? { ...w, m: w.m + 2, e: 0 } : w)), { fs: 1.12 }).y), short = wavFile("short-vocals", sing(WORDS.slice(0, 5)).y);
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), T = (f) => p.evaluate(f); await tab("vfx");
  return { p, errs, tab, T, add: async (f, n) => { await p.setInputFiles("#vf-file", f); await p.waitForFunction((k) => PMTEST.vf().VF.tracks.length === k && PMTEST.vf().VF.tracks.every((t) => !t.blob), n); await p.waitForTimeout(450); }, msg: (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("vf-msg").textContent), re, { timeout: 30000 }), shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}
const tr = () => PMTEST.vf().VF.tracks.map((t) => [t.name.slice(0, 8), t.vol, t.fx]), keys = (p) => p.evaluate(() => new Promise((ok) => { const q = indexedDB.open("pitchy-vocal"); q.onsuccess = () => { const d = q.result, k = d.transaction("kv").objectStore("kv").getAllKeys(); k.onsuccess = () => { d.close(); ok(k.result.filter((x) => /^a:/.test(x)).length); }; }; }));

test("undo and redo: settings, a removed track, and a changed recording, each one step at a time", async () => {
  const { p, errs, T, add, msg } = await open(); assert.ok(await p.isHidden("#vf-urow")); await add(short, 1); const st = async () => (await T(tr)).map((x) => x.join()).join(" / "), was = await st();
  await p.evaluate(() => { const e = document.querySelector('[data-k="vol0"]'); for (const v of [90, 70, 40]) { e.value = v; e.dispatchEvent(new Event("input")); } }); await p.waitForTimeout(400); await p.selectOption('[data-k="fx0"]', "warm"); await p.waitForTimeout(400);
  await p.click('#vf-list button:text-is("Mute")'); await p.waitForTimeout(400); await p.click('#vf-list button:text-is("Unmute")'); await p.waitForTimeout(400);
  await p.click("#vf-undo"); await msg("Undone: the effect on"); assert.match(await st(), /,40,natural$/); await p.click("#vf-undo"); await msg("Undone: the volume of"); assert.strictEqual(await st(), was, "a whole slider move is one step"); await p.click("#vf-redo"); await p.click("#vf-redo"); await msg("Done again: the effect"); assert.match(await st(), /,40,warm$/); assert.ok(await p.isDisabled("#vf-redo"));
  /* another recording under the same track, then back, and the sound really is the old one */
  const peak = () => p.evaluate(async () => { const X = PMTEST.vf(), t = X.VF.tracks[0]; t.clean = "off"; await X.vfReady([t]); const d = t.buf.getChannelData(0); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); return m; }); await p.evaluate(() => { PMTEST.vf().VF.tracks[0].clean = "off"; PMTEST.vf().vfSave(); }); await p.waitForTimeout(400); const p0 = await peak();
  await p.evaluate(async () => { const X = PMTEST.vf(), t = X.VF.tracks[0], c = PMTEST.master().context, b = c.createBuffer(1, t.buf.length, t.buf.sampleRate); b.getChannelData(0).fill(0.01); await X.vfxSet(t, X.bufToWav(b), b); }); await p.waitForTimeout(400); assert.ok(await peak() < 0.02); await p.click("#vf-undo"); await msg("Undone: the fixed line"); assert.ok(Math.abs(await peak() - p0) < 1e-3); await p.click("#vf-redo"); await p.waitForTimeout(100); assert.ok(await peak() < 0.02); await p.click("#vf-undo"); await p.waitForTimeout(400);
  /* remove the only track (with a harmony on it): the card list is empty, and Undo is still there */
  await p.click('[data-k="tb-pitch0"]'); await p.selectOption('[data-k="mk0"]', "2"); await msg("harmony is ready"); await p.waitForTimeout(400); const full = await st(); await p.click('[aria-label="Remove ' + (await p.inputValue('[aria-label="Track name"]')) + '"]'); await msg("Tap Undo to bring it back"); assert.strictEqual((await T(tr)).length, 1); await p.click("#vf-undo"); assert.strictEqual(await st(), full); assert.ok(await p.evaluate(() => PMTEST.vf().VF.tracks[1].src === PMTEST.vf().VF.tracks[0].id));
  assert.ok(Math.abs(await peak() - p0) < 1e-3); await p.waitForTimeout(500); await p.reload(); await p.evaluate(() => document.querySelector('button[data-mode="vfx"]').click()); await p.waitForFunction(() => PMTEST.vf().VF.tracks.length === 2); assert.ok(Math.abs(await peak() - p0) < 1e-3); assert.ok(await p.isHidden("#vf-urow")); assert.deepStrictEqual(errs, []);
});

test("what the app works out by itself after a change is no undo step: Undo takes back my change", async () => {
  const { p, errs, add, msg } = await open(); await add(short, 1); const n = () => p.evaluate(() => PMTEST.vf().VF.und.length); await p.selectOption('[data-k="fx0"]', "warm"); await p.waitForTimeout(400); const k = await n(); assert.ok(k >= 1);
  await p.evaluate(() => { const X = PMTEST.vf(), t = X.VF.tracks[0]; delete t.info; delete t.infoKey; delete t.nts; X.vfSave(); }); await p.waitForTimeout(400); await p.evaluate(() => { const X = PMTEST.vf(), t = X.VF.tracks[0]; t.info = 12; t.infoKey = "C"; t.nts = { r: 0, m: 0, L: [] }; X.vfSave(); }); await p.waitForTimeout(400);
  assert.strictEqual(await n(), k); await p.click("#vf-undo"); await msg("Undone: the effect on"); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks[0].fx), "natural"); assert.deepStrictEqual(errs, []);
});

test("more than one mix: each keeps its own tracks, a copy is separate, deleting frees the space, backups carry them all", async () => {
  const { p, errs, T, tab, add, msg, shot } = await open(); await add(short, 1); await p.click("#vf-mixes summary"); await p.fill("#vfm-name", "First song"); await p.press("#vfm-name", "Enter"); await p.waitForTimeout(400);
  await p.click("#vf-new"); await msg("^New mix"); assert.deepStrictEqual(await T(tr), []); await add(orig, 1); await add(short, 2); await p.waitForTimeout(400); await shot("#vf-mixes", "mixes"); assert.match(await p.textContent("#vfm-now"), /2 mixes/);
  await p.click('[aria-label="Open First song"]'); await msg("Opened “First song”"); assert.strictEqual((await T(tr)).length, 1); assert.ok(await p.evaluate(async () => (await PMTEST.vf().vfReady(PMTEST.vf().VF.tracks)).length === 1)); assert.strictEqual(await keys(p), 3);
  await p.click("text=Make a copy"); await msg("This is the copy"); assert.strictEqual(await keys(p), 4); await p.selectOption('[data-k="fx0"]', "warm"); await p.waitForTimeout(400); await p.click('[aria-label="Open First song"]'); await msg("Opened"); assert.strictEqual((await T(tr))[0][2], "natural");
  await p.reload(); await tab("vfx"); await p.waitForFunction(() => PMTEST.vf().VF.tracks.length === 1); assert.match(await p.textContent("#vfm-now"), /First song · 3 mixes/);
  const bk = await p.evaluate(async () => { const U = PMTEST.up(), R = await U.bkRecs(); window.__R = R; return [R.vocal.length, R.vmix.length]; }); assert.strictEqual(bk[1], 3); assert.ok(bk[0] >= 3);
  await p.click("#vf-mixes summary"); await p.click('[aria-label="Delete First song (copy)"]'); await msg("Deleted"); await p.waitForFunction(() => document.querySelectorAll(".vfm-row").length === 2); await p.waitForTimeout(200); assert.strictEqual(await keys(p), 3); await p.click('[aria-label="Delete First song"]'); await msg("Deleted “First song”"); assert.deepStrictEqual(await T(tr), []); await p.waitForTimeout(200); assert.strictEqual(await keys(p), 2);
  /* put the backup back: the deleted ones return as their own mixes, nothing is doubled */
  await p.evaluate(async () => { const z = {}; __R.files.forEach((f) => { z[f.name] = () => Promise.resolve(f.blob); }); await PMTEST.up().bkRestoreRecs({ rec: [], vocal: __R.vocal, vmix: __R.vmix }, z, ""); }); await p.reload(); await tab("vfx"); await p.waitForFunction(() => PMTEST.vf().VF.tracks.length > 0);
  const n = await p.evaluate(() => { const V = PMTEST.vf().VF, A = V.mixes.concat([{ name: V.mname, tracks: V.tracks }]), ids = A.flatMap((m) => m.tracks.map((t) => t.id)); return [A.map((m) => m.name + ":" + m.tracks.length).sort(), new Set(ids).size === ids.length]; }); assert.deepStrictEqual(n, [[":2", "First song (copy):1", "First song:1"], true]);
  /* sound nobody uses is cleaned up when the app opens, but not if it's new */
  await p.evaluate(async () => { const X = PMTEST.vf(), b = new Blob(["x"]), id = (t) => "a:v" + t.toString(36) + "zzzz"; await X.vfPut({ [id(Date.now() - 9e6)]: b, [id(Date.now())]: b }); }); const k0 = await keys(p); await p.reload(); await tab("vfx"); await p.waitForFunction(() => PMTEST.vf().VF.tracks.length > 0); await p.waitForTimeout(300); assert.strictEqual(await keys(p), k0 - 1); assert.deepStrictEqual(errs, []);
});

test("the pitch chart shows the voice as sung, matched, and the original, and follows along", async () => {
  const { p, errs, add, msg, shot } = await open(); await add(mine, 1); await p.click('[data-k="tb-pitch0"]'); const ch = p.waitForEvent("filechooser"); await p.selectOption('[data-k="match0"]', "file"); await (await ch).setFiles(orig); await msg("^Matched"); assert.ok(await p.evaluate(() => document.getElementById("vf-pit").open), "it opens by itself after matching");
  const ready = () => p.waitForFunction(() => { const X = PMTEST.vf(), D = X.PIT.d[X.VF.tracks[0].id]; return D && D.st && D.orig && !X.PIT.run && /→/.test(document.getElementById("vfp-sum").textContent); }, null, { timeout: 30000 }); await ready(); const S = await p.evaluate(() => PMTEST.vf().PIT.d[PMTEST.vf().VF.tracks[0].id].st); assert.ok(S.o && S.a < 65 && S.b > S.a + 20, JSON.stringify(S));
  assert.strictEqual(await p.$$eval("#vfp-on button", (b) => b.length), 3);
  /* the biggest change is one of the two wrong notes, and the three numbers there say so */
  await p.click("#vfp-big"); assert.match(await p.textContent("#vfp-msg"), /Change 1 of \d+/); const at = await p.textContent("#vfp-at"); assert.match(at, /you sang|now|original/); await shot("#vf-pit", "chart");
  const px = () => p.evaluate(() => { const c = document.getElementById("vfp-cv"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let o = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 230 && d[i + 1] > 150 && d[i + 1] < 200 && d[i + 2] < 110) o++; return o; }); await p.evaluate(() => { const e = document.getElementById("vf-pos"); e.value = 1; e.dispatchEvent(new Event("input")); }); assert.ok(await px() > 100); await p.click('#vfp-on button:has-text("My take")'); assert.strictEqual(await px(), 0); await p.click('#vfp-on button:has-text("My take")');
  /* drag, tap, zoom */
  await p.locator("#vfp-cv").scrollIntoViewIfNeeded(); const b = await (await p.$("#vfp-cv")).boundingBox(), pos = () => p.evaluate(() => PMTEST.vf().vfNow()); await p.evaluate(() => { const e = document.getElementById("vf-pos"); e.value = 6; e.dispatchEvent(new Event("input")); }); await p.mouse.move(b.x + 250, b.y + 80); await p.mouse.down(); await p.mouse.move(b.x + 150, b.y + 80, { steps: 4 }); await p.mouse.up(); assert.ok(await pos() > 7.5, "dragged to " + await pos()); const q0 = await pos(); await p.mouse.click(b.x + b.width - 20, b.y + 80); assert.ok(await pos() > q0 + 1); await p.mouse.click(b.x + 5, b.y + 224); assert.ok(await pos() < 0.6, "the strip jumps");
  const w = () => p.evaluate(() => { const X = PMTEST.vf(), v = X.vfpWin(X.VF.tracks[0]); return v[1] - v[0]; }); const w0 = await w(); await p.click("#vfp-in"); assert.ok(await w() < w0); await p.click("#vfp-out"); await p.click("#vfp-out"); await p.click("#vfp-out"); await p.click("#vfp-out"); await shot("#vf-pit", "chart-all"); assert.ok(await p.isDisabled("#vfp-out")); await p.click("#vfp-in"); await p.click("#vfp-in"); await p.click("#vfp-in");
  /* less matching: the chart follows by itself. While it plays, it moves */
  await p.evaluate(() => { const T = PMTEST.vf().VF.tracks[0]; window.__b = PMTEST.vf().PIT.d[T.id].st.b; }); await p.evaluate(() => { const T = PMTEST.vf().VF.tracks[0]; T.match.notes = 0; T.match.time = 0; document.querySelector('[data-k="tb-more0"]').click(); const e = document.querySelector('[data-k="nudge0"]'); e.dispatchEvent(new Event("change")); }); await p.waitForFunction(() => { const X = PMTEST.vf(), D = X.PIT.d[X.VF.tracks[0].id]; return !X.PIT.run && D.st.b < __b - 15; }, null, { timeout: 20000 });
  await p.click("#vf-undo"); await ready(); await p.click("#vf-play"); await p.waitForFunction(() => PMTEST.vf().VF.playing); const t0 = await p.textContent("#vfp-at"); await p.waitForTimeout(1500); assert.notStrictEqual(await p.textContent("#vfp-at"), t0); await p.click("#vf-play");
  /* closed stays closed; a different song says so */
  await p.click("#vf-pit summary"); await p.waitForTimeout(50); assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem("pm.prefs")).vfPit), 0); assert.deepStrictEqual(errs, []);
});

test("the chart works with only the touch-up too, on a tablet and a computer, and nothing is wider than the page", async () => {
  for (const [w, h] of [[1334, 800], [1440, 900]]) { const { p, errs, add, shot } = await open({ viewport: { width: w, height: h } }); await add(mine, 1); await p.click('[data-k="tb-pitch0"]'); await p.selectOption('[data-k="tune0"]', "strong"); await p.click("#vf-pit summary"); await p.waitForFunction(() => /on a note: \d+% → \d+%/.test(document.getElementById("vfp-sum").textContent), null, { timeout: 30000 }); const S = await p.evaluate(() => PMTEST.vf().PIT.d[PMTEST.vf().VF.tracks[0].id].st); assert.ok(S.b > S.a + 15, JSON.stringify(S)); await shot("#panel-vfx", "pc" + w); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepStrictEqual(errs, []); await live.pop()(); }
});
