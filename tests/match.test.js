/* Match the original: a voice is moved to the original singer's timing and notes, in its own key, and only where the two are the same song. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { HTML } = require("./helpers/app");
const { serve } = require("./helpers/server");

const src = fs.readFileSync(HTML, "utf8"), ptCore = new Function(src.slice(src.indexOf("  function ptCore("), src.indexOf("  /* runs vcCore, or ptCore")) + "; return ptCore;")(), sr = 44100;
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
const ORIG = sing(WORDS), REF = ptCore({ fn: "ref", V: ORIG.y, sr, a4: 440 });
const match = (V, o) => ptCore(Object.assign({ fn: "tune", V, sr, a4: 440, amt: "off", ref: REF, match: { time: 1, notes: 1 }, off: 0 }, o));
/* how many moments have the original's note at the original's time (in the singer's own key) */
function right(v, key, lag) {
  const P = ptCore({ V: v, sr, a4: 440, amt: "light", want: 1 }).pitch; let ok = 0, n = 0;
  WORDS.forEach((w, i) => { for (const f of [0.25, 0.5, 0.75]) { const x = P[Math.round((ORIG.on[i] + w.d * f - (lag || 0)) * 100 - 1)], d = x - w.m - key; n++; if (x > 0 && Math.abs(d - 12 * Math.round(d / 12)) < 0.35) ok++; } });
  return ok / n;
}

test("a loose take lands on the original's timing and notes, in the singer's own key", () => {
  for (const [name, W, o] of [["loose", loose(0.5, 1), { fs: 1.12 }], ["an octave up", loose(0.5, 3), { tr: 12, fs: 1.2 }], ["another key", loose(0.5, 1), { tr: 3, fs: 1.1 }], ["wrong notes", loose(0.4, 2).map((w, i) => (i % 7 === 3 ? { ...w, m: w.m + 2 } : i % 11 === 5 ? { ...w, m: w.m - 3 } : w)), { fs: 1.1 }]]) {
    const U = sing(W, o), q = match(U.y), key = o.tr || 0, was = right(U.y, key), now = right(q.v, key);
    assert.strictEqual(q.info.key, key, name + " key"); assert.ok(was < 0.6 && now > 0.88, name + ": " + was.toFixed(2) + " -> " + now.toFixed(2)); assert.ok(!q.info.no && q.info.miss === 0);
    let a = 0, b = 0; for (const x of U.y) a += x * x; for (const x of q.v) b += x * x; assert.ok(Math.abs(10 * Math.log10(a / b)) < 1.5, name + " keeps its loudness");
  }
});

test("a recording that starts much later is found, and an ad-lib is left alone", () => {
  const W = loose(0.3, 1); W[0] = { ...W[0], gap: 5 }; const q = match(sing(W, { fs: 1.1 }).y); assert.ok(Math.abs(q.lag + 4.4) < 0.7, "lag " + q.lag); assert.ok(right(q.v, 0, q.lag) > 0.88);
  const A = loose(0.3, 2); A.splice(12, 0, { v: "o", m: 55, d: 0.3, gap: 0.6 }, { v: "u", m: 58, d: 0.4 }); const r = match(sing(A, { fs: 1.1 }).y); assert.strictEqual(r.info.miss, 1); assert.ok(right(r.v, 0) > 0.88);
});

test("a different song, silence and tiny sounds are not changed", () => {
  const U = sing([57, 59, 57, 64, 61, 56, 59, 66, 57, 61, 63, 56].map((m, i) => ({ v: "aoiue"[i % 5], m, d: 0.2 + 0.1 * (i % 4), c: "st"[i % 2], gap: i % 3 ? 0 : 0.5 }))), q = match(U.y); assert.ok(q.info.no); let d = 0; U.y.forEach((v, i) => { d = Math.max(d, Math.abs(v - q.v[i])); }); assert.ok(d < 0.001, "changed by " + d);
  for (const n of [0, 50, 3000, sr]) { const s = match(new Float32Array(n)); assert.strictEqual(s.v.length, n); assert.ok(s.v.every((x) => x === 0)); }
});

test("the report finds the weak line, and says what was wrong with it", () => {
  /* line 2 comes in 0.3 s late, line 3 has two wrong notes, line 4 is flat */
  const W = WORDS.map((w, i) => ({ ...w, gap: i === 6 ? 1 : i === 12 ? 0.4 : w.gap, m: w.m + (i === 13 || i === 15 ? 2 : 0), e: i >= 18 ? -0.3 : 0 })), S = match(sing(W, { fs: 1.1 }).y).info.secs;
  assert.strictEqual(S.length, 4); assert.ok(Math.abs(S[0].late) < 0.04 && S[0].wrong < 0.05 && Math.abs(S[0].cents) < 8, JSON.stringify(S[0]));
  assert.ok(Math.abs(S[1].late - 0.3) < 0.05, "late " + S[1].late); assert.ok(S[2].wrong > 0.2 && S[2].wrong < 0.6 && Math.abs(S[2].late) < 0.05, JSON.stringify(S[2])); assert.ok(Math.abs(S[3].cents + 30) < 10, "cents " + S[3].cents);
});

function wavFile(name, x) {
  const f = path.join(os.tmpdir(), "pm-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
async function open() {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }), p = await br.newPage({ viewport: { width: 390, height: 844 } }), errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  return { p, errs, tab: (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), msg: (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("vf-msg").textContent), re, { timeout: 30000 }), close: async () => { await br.close(); srv.close(); } };
}
const mine = wavFile("my-vocals", sing(loose(0.5, 1), { fs: 1.12 }).y), orig = wavFile("singer-vocals", ORIG.y);
const pull = (p) => p.evaluate(async () => { const X = PMTEST.vf(), T = X.VF.tracks[0]; await X.vfReady([T]); return [...T.buf.getChannelData(0).filter((v, i) => i % 1 === 0)].map((v) => Math.round(v * 1e4) / 1e4); });

test("in the studio: pick the original, hear before and after, save, and it's all still there later", async () => {
  const { p, errs, tab, msg, close } = await open();
  try {
    await tab("vfx"); await p.setInputFiles("#vf-file", mine); await p.click('[data-k="tb-pitch0"]'); await p.waitForSelector('[data-k="match0"]');
    const ch = p.waitForEvent("filechooser"); await p.selectOption('[data-k="match0"]', "file"); await (await ch).setFiles(orig); await msg("^Matched");
    assert.deepStrictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks.map((t) => [t.guide || 0, t.mute, t.match ? t.match.time : 0])), [[0, false, 85], [1, true, 0]]);
    assert.match(await p.textContent("#vf-list"), /Matched 4 of 4 lines/);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "/match.png", fullPage: true });
    await p.evaluate(() => { const T = PMTEST.vf().VF.tracks[0]; T.clean = "off"; T.fx = "none"; T.match.time = T.match.notes = 100; }); const after = await pull(p); assert.ok(right(Float32Array.from(after), 0) > 0.85, "after " + right(Float32Array.from(after), 0));
    await p.click("text=Hear it before matching"); await p.waitForFunction(() => PMTEST.vf().VF.playing); const before = await pull(p); assert.ok(right(Float32Array.from(before), 0) < 0.6); assert.match(await p.textContent("#vf-list"), /before matching/);
    const t = await p.evaluate(async () => { document.getElementById("vf-play").click(); const t0 = performance.now(), X = PMTEST.vf(); X.VF.tracks[0].match.off = false; await X.vfReady([X.VF.tracks[0]]); return performance.now() - t0; }); assert.ok(t < 150, "switching back is instant: " + t);
    /* the silent guide isn't in the saved file */
    const len = await p.evaluate(async () => { const X = PMTEST.vf(), T = X.VF.tracks[0], b = await X.vfRender("all"); return b.duration - T.buf.duration; }); assert.ok(Math.abs(len) < 0.2, "length " + len);
    /* a harmony follows the matched timing */
    await p.selectOption('[data-k="mk0"]', "2"); await msg("harmony is ready"); assert.ok(await p.evaluate(() => { const V = PMTEST.vf().VF.tracks; return Math.abs(V[1].buf.duration - V[0].buf.duration) < 0.05; }));
    await p.waitForTimeout(700); await p.reload(); await tab("vfx"); await p.click('[data-k="tb-pitch0"]'); await p.waitForSelector('[data-k="match0"]'); assert.ok(right(Float32Array.from(await pull(p)), 0) > 0.85);
    /* fixing a line works on the voice as it was sung; removing the guide turns matching off */
    await p.click('#vf-list button:has-text("Fix one line")'); await p.waitForSelector("#vf-fix:not([hidden])"); assert.ok(right(Float32Array.from(await pull(p)), 0) < 0.6); await p.click("#vfx-x");
    await p.evaluate(() => { const X = PMTEST.vf(); X.vfRemove(X.VF.tracks.find((t) => t.guide)); }); assert.ok(await p.evaluate(() => !PMTEST.vf().VF.tracks[0].match)); assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("from Compare, one tap opens both in the studio, matched; a full song without the splitter says why", async () => {
  const { p, errs, tab, msg, close } = await open();
  try {
    await tab("compare"); await p.setInputFiles("#cp-f1", orig); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent), null, { timeout: 30000 }); await p.setInputFiles("#cp-f2", mine); await p.waitForSelector("#cp-tabs", { state: "visible", timeout: 30000 }); await p.click("#cptb-fix");
    await p.click("#cp-match"); await msg("^Matched"); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks.length), 2);
    await p.click('[data-k="tb-pitch0"]'); const ch = p.waitForEvent("filechooser"); await p.selectOption('[data-k="match0"]', "full"); await (await ch).setFiles(orig); await msg("Couldn't pull the voice out"); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks.length), 2); assert.ok(await p.evaluate(() => !!PMTEST.vf().VF.tracks[0].match)); assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("compare line by line: weakest first, instant switches, taking turns, and one-tap track buttons", async () => {
  const { p, errs, tab, msg, close } = await open();
  try {
    await tab("vfx"); await p.setInputFiles("#vf-file", mine); await p.click('[data-k="tb-pitch0"]'); await p.waitForSelector('[data-k="match0"]'); const ch = p.waitForEvent("filechooser"); await p.selectOption('[data-k="match0"]', "file"); await (await ch).setFiles(orig); await msg("^Matched");
    /* track buttons */
    await p.click("#vf-on button >> nth=1"); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks[1].mute), false); assert.ok(await p.evaluate(async () => { const X = PMTEST.vf(), b = await X.vfRender("all"); return b.duration < X.VF.tracks[0].buf.duration + 3; })); await p.click("#vf-on button >> nth=1");
    await p.click('#vf-list button:has-text("Compare line by line")'); await p.waitForSelector("#vf-cmp:not([hidden])", { timeout: 30000 }); await p.waitForTimeout(400);
    const o = await p.evaluate(() => { const X = PMTEST.vf(), C = X.VF.cmp; return C.O.map((i) => X.vfcBad(C.L[i])); }); assert.ok(o.length >= 4 && o.every((x, i) => !i || o[i - 1] >= x), "order " + o); assert.match(await p.textContent("#vfc-rep"), /This line: \d+ out of 100\. .*(late|early|on time)/i);
    const gains = () => p.evaluate(() => { const g = PMTEST.vf().VF.cmp.P.g; return ["orig", "raw", "fit"].map((k) => Math.round(g[k].gain.value)); }), tog = async (n) => { await p.click('#vfc-on button:has-text("' + n + '")'); await p.waitForTimeout(150); };
    await p.click("#vfc-play"); await p.waitForTimeout(300); assert.deepStrictEqual(await gains(), [0, 1, 0]); const t0 = await p.evaluate(() => PMTEST.vf().VF.cmp.P.t0);
    await tog("Original"); assert.deepStrictEqual(await gains(), [1, 0, 0]); await tog("Matched"); assert.deepStrictEqual(await gains(), [0, 0, 1]); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "/cmp.png", fullPage: true });
    await p.selectOption("#vfc-mode", "all"); await tog("Original"); await tog("My take"); assert.ok((await gains()).filter(Boolean).length >= 2);
    /* a short line, so the turns come round quickly */
    await p.selectOption("#vfc-mode", "turn"); await p.evaluate(() => { const C = PMTEST.vf().VF.cmp; C.on = { orig: true, raw: true, fit: false }; }); await p.selectOption("#vfc-mode", "one"); await p.selectOption("#vfc-mode", "turn");
    await p.waitForTimeout(150); /* the fade out of "together" */
    const on = await p.evaluate(() => { const C = PMTEST.vf().VF.cmp; return ["orig", "raw", "fit"].filter((k) => C.on[k]); }); assert.strictEqual(on.length, 2);
    const seen = await p.evaluate(async () => { const C = PMTEST.vf().VF.cmp, s = []; for (let i = 0; i < 140; i++) { const g = C.P.g, n = ["orig", "raw", "fit"].filter((k) => g[k].gain.value > 0.5).join("+"); if (n && s[s.length - 1] !== n) s.push(n); await new Promise((q) => setTimeout(q, 60)); } return s; });
    assert.ok(seen.length >= 2 && seen.every((x) => !x.includes("+")), "turns " + seen); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.cmp.P.t0), t0, "it never restarted");
    /* the matched line sits on the original in time, my own take doesn't have to */
    const al = await p.evaluate(() => { const X = PMTEST.vf(), l = X.vfcLine(); return [l.a, l.b, l.x.ra, l.x.rb]; }); assert.ok(al[0] <= al[2] && al[1] >= al[3]);
    await p.click("#vfc-next"); assert.ok(await p.evaluate(() => PMTEST.vf().VF.cmp.k === 1 && !!PMTEST.vf().VF.cmp.P)); await p.selectOption("#vfc-order", "song"); assert.deepStrictEqual(await p.evaluate(() => PMTEST.vf().VF.cmp.O.slice(0, 3)), [0, 1, 2]);
    const want = await p.evaluate(() => { const C = PMTEST.vf().VF.cmp; document.getElementById("vfc-next").click(); return C.L[C.O[C.k]].a; }); await p.click("#vfc-fix"); await p.waitForSelector("#vf-fix:not([hidden])"); assert.ok(await p.isHidden("#vf-cmp")); const got = await p.evaluate(() => [PMTEST.vf().VF.fix.a, PMTEST.vf().VF.fix.b]); assert.ok(got[0] <= want + 0.3 && got[1] > want, "fix " + got + " for " + want);
    assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});
