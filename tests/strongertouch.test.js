/* Stronger touch-up: closer matching, a score for every strength, and what needed fixing goes to the coach (as sung, never touched up). */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { HTML } = require("./helpers/app");
const { serve } = require("./helpers/server");


const src = fs.readFileSync(HTML, "utf8"), ptCore = new Function(src.slice(src.indexOf("  function ptCore("), src.indexOf("  /* runs vcCore, or ptCore")) + "; return ptCore;")(), sr = 22050;
let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
const VOW = { a: [750, 1200, 2600], i: [300, 2300, 3000], u: [320, 800, 2300], e: [500, 1850, 2500], o: [480, 900, 2400] };
/* a made-up singer that slides between notes, scoops into lines and drifts; e: off by this much (half steps) */
function sing(W, o = {}) {
  const y = new Float32Array(Math.round((W.reduce((s, w) => s + w.d + (w.gap || 0), 0) + 0.6) * sr)), z = [[0, 0], [0, 0], [0, 0]]; let ph = 0, p = 0, g0 = 0, pm = null;
  for (const w of W) {
    p += Math.round((w.gap || 0) * sr); if (w.gap) pm = null; const L = Math.round(w.d * sr), F = VOW[w.v].map((f) => f * (o.fs || 1)), nc = Math.round(0.06 * sr), M = w.m + (w.e || 0), from = pm == null ? M - (w.scoop || 0) : pm;
    for (let i = 0; i < L; i++, p++) {
      const t = i / sr, k = Math.min(1, t / (o.gl || 0.07)), m = from + (M - from) * (0.5 - 0.5 * Math.cos(Math.PI * k)) + (w.dr || 0) * (t / w.d - 0.5) + (o.vib || 0) * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t * 3); ph = (ph + 440 * 2 ** ((m - 69) / 12) / sr) % 1;
      const g = ph < 0.6 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.6)) : Math.cos(Math.PI * (ph - 0.6) / 0.8); let v = (g - g0) * 8 + 0.02 * rnd(), s = 0; g0 = g; if (w.c && i < nc) v = w.c === "s" ? rnd() * 1.2 : rnd() * (i > nc * 0.7 ? 1.5 : 0.02);
      F.forEach((f, q) => { const r = Math.exp(-Math.PI * (80 + q * 40) / sr), u = v + 2 * r * Math.cos(2 * Math.PI * f / sr) * z[q][0] - r * r * z[q][1]; z[q][1] = z[q][0]; z[q][0] = u; s += u * (1 - r) * (1 - q * 0.25); }); y[p] = s * 0.45 * Math.min(1, t / 0.015, (w.d - t) / 0.03) + rnd() * 0.0004;
    } pm = M;
  }
  return y;
}
seed = 99; const S = [0, 2, 4, 5, 7, 9, 11], W = []; let d = 4; for (let i = 0; i < 36; i++) { d = Math.max(0, Math.min(10, d + [-3, -2, -1, 1, 2, 3][Math.floor((rnd() + 1) * 3) % 6])); W.push({ v: "aieou"[Math.floor((rnd() + 1) * 2.5) % 5], m: 55 + S[d % 7] + 12 * Math.floor(d / 7), d: 0.25 + (rnd() + 1) * 0.3, c: ["s", "", "t", "", ""][i % 5], gap: i % 8 ? 0 : 0.8, scoop: i % 8 ? 0 : 1.5, dr: rnd() * 0.35 }); }
const ORIG = sing(W, { vib: 0.35 }), CNT = {}; W.forEach((w) => { CNT[w.m] = (CNT[w.m] || 0) + w.d; }); const FLAT = +Object.keys(CNT).sort((a, b) => CNT[b] - CNT[a])[0];
seed = 7; const MINE = sing(W.map((w, i) => ({ ...w, e: w.m === FLAT ? -0.42 : i % 9 === 4 ? 2 : rnd() * 0.3, dr: rnd() * 0.5, d: w.d * (1 + rnd() * 0.15) })), { fs: 1.08, vib: 0.2, gl: 0.12 });
const cen = (V) => ptCore({ V, sr, a4: 440, fn: "ref" }), REF = cen(ORIG);
function on(v) { const c = cen(v), P = (L, t) => L.cen[Math.round(t / L.hs)] || 0; let n = 0, b = 0; for (let t = 0; t < REF.cen.length * REF.hs; t += 0.02) { const z = P(REF, t); if (!(z > 0)) continue; n++; if (P(c, t) > 0 && Math.abs(P(c, t) - z) < 0.35) b++; } return b / n; }
const top = (v) => v.reduce((m, x) => Math.max(m, Math.abs(x)), 0), go = (match, o) => ptCore(Object.assign({ V: MINE, sr, a4: 440, amt: "off", ref: REF, rk: "", match, off: 0 }, o));

test("closer matching reaches more of the original's notes, up to about 95%, without breaking the sound", () => {
  const was = on(MINE), nat = go({ time: 0.85, notes: 0.8 }), st = go({ time: 1, notes: 1 }), cl = go({ time: 1, notes: 1, tight: 0.6 }), a = on(nat.v), b = on(st.v), c = on(cl.v), msg = [was, a, b, c].map((x) => x.toFixed(2)).join(" ");
  assert.ok(was < 0.6 && a > was + 0.15 && b > a && c > b && c > 0.92, msg); assert.ok(cl.v.every(Number.isFinite) && top(cl.v) < 1.2 * top(MINE)); let e0 = 0, e1 = 0; MINE.forEach((x) => { e0 += x * x; }); cl.v.forEach((x) => { e1 += x * x; }); assert.ok(e1 / e0 > 0.7 && e1 / e0 < 1.4, "loudness " + e1 / e0);
});

test("it reports how each note was sung before the fix, the same at every strength", () => {
  const A = go({ time: 0.5, notes: 0.5 }).nts, B = go({ time: 1, notes: 1, tight: 1 }).nts, x = A[FLAT]; assert.ok(x && x[0] > 0.8, JSON.stringify(A)); assert.ok(x[3] < -30 && x[3] > -55 && x[1] / x[0] > 0.6, JSON.stringify(x)); assert.deepStrictEqual(A, B);
  assert.deepStrictEqual(ptCore({ V: MINE, sr, a4: 440, amt: "off" }).nts, {});
});

test("strongest without an original lands closer than strong, and leaves silence alone", () => {
  const off = (v) => { const c = cen(v); let s = 0, n = 0; c.cen.forEach((x) => { if (x > 0) { s += Math.abs(x - Math.round(x)) < 0.2 ? 1 : 0; n++; } }); return s / n; }, k = ["light", "medium", "strong", "max"].map((amt) => off(ptCore({ V: MINE, sr, a4: 440, amt }).v)); assert.ok(k[3] > k[2] && k[2] > k[0], k.map((x) => x.toFixed(2)).join(" ")); assert.ok(ptCore({ V: new Float32Array(sr), sr, a4: 440, amt: "max" }).v.every((x) => x === 0));
});

test("a harmony on a closely matched voice still moves by whole steps of the scale", () => {
  const low = sing(W.map((w) => ({ ...w, m: w.m - 0.12 })), { vib: 0.2 }), r = cen(low), h = ptCore({ V: MINE, sr, a4: 440, amt: "off", ref: r, rk: "h", match: { time: 0, notes: 1, tight: 0.6 }, off: 0, harm: 2, root: 7, keys: S.map((x) => (x + 7) % 12).reduce((a, b) => { a[b] = 1; return a; }, new Array(12).fill(0)) }), l = ptCore({ V: MINE, sr, a4: 440, amt: "off", ref: r, rk: "h", match: { time: 0, notes: 1, tight: 0.6 }, off: 0 }), H = cen(h.v), L = cen(l.v), G = []; for (let i = 0; i < Math.min(H.cen.length, L.cen.length); i++) if (H.cen[i] > 0 && L.cen[i] > 0) G.push(H.cen[i] - L.cen[i]);
  const third = G.filter((x) => x > 2.6 && x < 4.4).length / G.length; assert.ok(third > 0.85, "thirds " + third);
});

function wavFile(name, x) {
  const f = path.join(os.tmpdir(), "pm-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
async function open(vp) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }), p = await br.newPage({ viewport: vp || { width: 390, height: 844 } }), errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  return { p, errs, tab: (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), msg: (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("vf-msg").textContent), re, { timeout: 30000 }), close: async () => { await br.close(); srv.close(); } };
}

const mine = wavFile("mine-vocals", MINE), orig = wavFile("orig-vocals", ORIG);

for (const [nm, vp] of [["phone", { width: 390, height: 844 }], ["tablet", { width: 890, height: 534 }]]) test("in the studio (" + nm + "): score every strength, pick one, and the coach learns the weak note once", async () => {
  const { p, errs, tab, msg, close } = await open(vp);
  try {
    await tab("vfx"); await p.setInputFiles("#vf-file", mine); await p.click('[data-k="tb-pitch0"]'); const ch = p.waitForEvent("filechooser"); await p.selectOption('[data-k="match0"]', "file"); await (await ch).setFiles(orig); await msg("^Matched"); await p.waitForSelector(".vf-lv");
    assert.match(await p.textContent('.vf-lv[aria-pressed="true"]'), /Natural/); await p.click("text=Score them all"); await msg("^Done\\. Tap"); await p.waitForFunction(() => document.querySelectorAll(".vf-lv").length === 5 && ![...document.querySelectorAll(".vf-lv")].some((b) => /tap/.test(b.textContent)));
    const v = await p.$$eval(".vf-lv", (L) => L.map((b) => +/(\d+)%/.exec(b.textContent)[1])); assert.ok(v[0] < v[1] && v[1] < v[3] && v[2] <= v[3] && v[3] >= 90 && v[4] >= v[1] - 2, v.join()); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks[0].match.time), 85, "scoring changes nothing"); assert.ok(!(await p.$("text=Score them all")));
    if (process.env.SHOT) await (await p.$("#vf-list .vf-card")).screenshot({ path: process.env.SHOT + "/tu-" + nm + ".png" });
    await p.click('.vf-lv:has-text("Closest")'); await p.waitForFunction(() => PMTEST.vf().VF.playing); assert.deepStrictEqual(await p.evaluate(() => { const m = PMTEST.vf().VF.tracks[0].match; return [m.time, m.notes, m.tight]; }), [100, 100, 60]); await p.click("#vf-play");
    /* the coach: one entry however many strengths were tried, about the voice as it was sung */
    const C = await p.evaluate(() => { const X = PMTEST.pw(); return { n: X.tuList().length, w: X.tuNotes()[0], r: X.tuReport()[0], rep: X.vpReport().join("\n") }; }); assert.strictEqual(C.n, 1); assert.strictEqual(C.w.m, FLAT, JSON.stringify(C.w)); assert.ok(C.w.c < -25); assert.match(C.r, /usually flat/); assert.ok(C.rep.includes(C.r)); assert.match(await p.textContent("#vf-list"), /Your coach will work on/);
    await p.waitForTimeout(700); await p.reload(); await tab("vfx"); await p.click('[data-k="tb-pitch0"]'); await p.waitForSelector(".vf-lv"); assert.match(await p.textContent('.vf-lv[aria-pressed="true"]'), /Closest\s*\d+%/); assert.strictEqual(await p.evaluate(() => PMTEST.pw().tuList().length), 1);
    await p.evaluate(() => { const h = document.createElement("div"); h.id = "tu-try"; h.style.cssText = "position:fixed;inset:0;overflow:auto;background:var(--bg);z-index:999;padding:12px"; document.body.appendChild(h); PMTEST.pw().tuBox(h); }); assert.ok((await p.$$("#tu-try .tu-n")).length >= 1); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "/tu-coach-" + nm + ".png" }); await p.evaluate(() => document.getElementById("tu-try").remove());
    /* the same recording in a copied mix isn't counted again; a backup brings the entry back once */
    assert.strictEqual(await p.evaluate(() => { const X = PMTEST.pw(), T = PMTEST.vf().VF.tracks[0]; X.tuSend(Object.assign({}, T, { id: "vcopy" })); return X.tuList().length; }), 1);
    const bk = await p.evaluate(() => { const f = PMTEST.pw().bkMix, e = (at, s) => ({ at, n: "x", r: 0, m: 1, L: { 60: [s, 1, 0, -30] } }); return JSON.parse(f("pm.coach", JSON.stringify({ tu: { a: e(5, 2), b: e(1, 2) } }), JSON.stringify({ tu: { a: e(3, 9), b: e(4, 9), c: e(2, 9) } }))).tu; }); assert.deepStrictEqual(Object.keys(bk).sort().map((k) => bk[k].L[60][0]), [2, 9, 9]);
    /* not my voice: nothing stays with the coach */
    await p.click('[data-k="tu0"]'); assert.strictEqual(await p.evaluate(() => PMTEST.pw().tuList().length), 0); await p.click('[data-k="tu0"]'); assert.strictEqual(await p.evaluate(() => PMTEST.pw().tuList().length), 1); assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});
