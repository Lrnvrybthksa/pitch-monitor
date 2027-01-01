/* Per-line strength, vibrato, breaths and loudness; singing along with my own fixed voice; the ear game; and what the coach makes of it. */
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

const m0 = { time: 0.85, notes: 0.8 };

test("a strength per line changes that line and leaves the others alone", () => {
  const n = go(m0), s = n.info.secs, p = go({ ...m0, per: [[s[1].a, s[1].b, 1, 1, 0.6]] }), a = cen(n.v), b = cen(p.v); let inn = 0, out = 0; b.cen.forEach((x, i) => { const q = i * b.hs, d = Math.abs(x - a.cen[i]) > 0.1 ? 1 : 0; if (q > s[1].a && q < s[1].b) inn += d; else if (q < s[1].a - 0.4 || q > s[1].b + 0.6) out += d; }); assert.ok(inn > 30 && out < 8, inn + " in, " + out + " out");
});

const wob = (v) => { const c = ptCore({ V: v, sr, a4: 440, amt: "off", want: 1 }).pitch, o = []; for (let i = 40; i < c.length - 12; i++) { const w = c.slice(i - 9, i + 10); if (w.every((x) => x > 0)) o.push(Math.max(...w) - Math.min(...w)); } o.sort((a, b) => a - b); return o[o.length >> 1] * 50; };
test("vibrato: long notes get some, wide vibrato is calmed, and short notes stay as sung", () => {
  const L = [60, 62, 64].map((m) => ({ v: "a", m, d: 1.6, gap: 0.4 })), flat = sing(L), wide = sing(L, { vib: 0.8 }), f = (V, vibr) => ptCore({ V, sr, a4: 440, amt: "off", vibr }).v;
  const a = wob(flat), b = wob(f(flat, { add: 0.25 })), c = wob(f(flat, { add: 0.45 })), d = wob(wide), e = wob(f(wide, { cap: 0.3 })); assert.ok(a < 8 && b > 15 && b < 35 && c > b + 8, [a, b, c].join()); assert.ok(d > 55 && e < 42 && e > 15, d + " to " + e);
  const sh = sing([60, 62, 64, 62].map((m) => ({ v: "a", m, d: 0.3, gap: 0.3 }))); assert.deepStrictEqual(f(sh, { add: 0.45 }), ptCore({ V: sh, sr, a4: 440, amt: "off" }).v);
});

const lvl = (v, a, b) => { let s = 0; const i0 = Math.round(a * sr), i1 = Math.round(b * sr); for (let i = i0; i < i1; i++) s += v[i] * v[i]; return 10 * Math.log10(s / (i1 - i0) + 1e-12); };
test("breaths get softer, while the notes and the s sounds stay", () => {
  const L = [{ v: "a", m: 60, d: 0.8, gap: 0.8 }, { v: "e", m: 62, d: 0.8, gap: 0.9, c: "s" }], y = sing(L); let z1 = 0, z2 = 0, q = 0; for (let i = Math.round(0.3 * sr); i < 0.72 * sr; i++) { const x = rnd() * 0.12, r = Math.exp(-Math.PI * 900 / sr); q = x + 2 * r * Math.cos(2 * Math.PI * 1800 / sr) * z1 - r * r * z2; z2 = z1; z1 = q; y[i] += q * 0.05; }
  const o = ptCore({ V: y, sr, a4: 440, amt: "off", br: 9 }).v, br = lvl(o, 0.38, 0.62) - lvl(y, 0.38, 0.62); assert.ok(br < -7 && br > -11, "breath " + br); assert.ok(Math.abs(lvl(o, 0.9, 1.5) - lvl(y, 0.9, 1.5)) < 0.3); assert.ok(Math.abs(lvl(o, 2.51, 2.55) - lvl(y, 2.51, 2.55)) < 0.8, "s"); assert.ok(lvl(o, 2.51, 2.55) > -40);
});

test("evening out the volume lifts a lost line, and follows the original's louds and softs", () => {
  const L = [60, 62, 64, 62].map((m) => ({ v: "a", m, d: 1.2, gap: 0.5 })), y = sing(L), g = (v, k) => { const o = v.slice(), a = Math.round((0.4 + k * 1.7) * sr); for (let i = a; i < a + 1.4 * sr && i < o.length; i++) o[i] *= 0.4; return o; }, at = (v, k) => lvl(v, 0.7 + k * 1.7, 1.5 + k * 1.7), low = g(y, 1), a = ptCore({ V: low, sr, a4: 440, amt: "off", lev: 0.85 }).v;
  const d0 = at(low, 0) - at(low, 1), d1 = at(a, 0) - at(a, 1); assert.ok(d0 > 7 && d1 < d0 - 3 && d1 > -1, d0 + " to " + d1); assert.ok(top(a) <= 1);
  const ref = cen(g(ORIG, 2)), f = go({ time: 0, notes: 0 }, { ref, lev: 0.85, rk: "lev" }).v; let s = 0; f.forEach((x, i) => { s = Math.max(s, Math.abs(x)); }); assert.ok(Number.isFinite(s) && s <= 1);
});

function wavFile(name, x) {
  const f = path.join(os.tmpdir(), "pm-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
async function open(vp) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }), p = await br.newPage({ viewport: vp || { width: 390, height: 844 } }), errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  return { p, errs, tab: (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), msg: (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("vf-msg").textContent), re, { timeout: 30000 }), close: async () => { await br.close(); srv.close(); } };
}

const mine = wavFile("mine-vocals", MINE), orig = wavFile("orig-vocals", ORIG);


for (const [nm, vp] of [["phone", { width: 390, height: 844 }], ["tablet", { width: 890, height: 534 }]]) test("in the studio (" + nm + "): by line, sing along, the ear game and the warm-up", async () => {
  const { p, errs, tab, msg, close } = await open(vp), pic = async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + "/8-" + n + "-" + nm + ".png" }); };
  try {
    await tab("vfx"); await p.setInputFiles("#vf-file", mine); await p.click('[data-k="tb-pitch0"]'); const ch = p.waitForEvent("filechooser"); await p.selectOption('[data-k="match0"]', "file"); await (await ch).setFiles(orig); await msg("^Matched"); await p.waitForSelector('.vf-lv:has-text("By line")');
    await p.click('.vf-lv:has-text("By line")'); await p.waitForFunction(() => PMTEST.vf().VF.playing); await p.click("#vf-play"); const per = await p.evaluate(() => PMTEST.vf().VF.tracks[0].match.per); assert.ok(per.length >= 4 && per.every((q) => q[2] >= 0 && q[2] <= 3), JSON.stringify(per)); assert.match(await p.textContent("#vf-list"), /By line: \d+ on/);
    /* the other settings are kept and heard */
    await p.selectOption('[data-k="vib0"]', "add"); await p.click('[data-k="tb-sound0"]'); await p.selectOption('[data-k="brs0"]', "9"); await p.selectOption('[data-k="lev0"]', "0.5"); await p.click('[data-k="tb-sound0"]'); assert.match(await p.textContent(".vf-ons"), /vibrato: add a little.*breaths: softer.*evened out/); await p.evaluate(async () => { const X = PMTEST.vf(); await X.vfReady(X.VF.tracks); }); await p.click('[data-k="tb-pitch0"]');
    /* sing along: the "mic" hears the original singer, right on time */
    await p.click("text=Sing along with my fixed voice"); await p.waitForSelector("#sal-go"); await p.waitForFunction(() => !PMTEST.vf().VF.busy);
    const before = await p.evaluate(() => { const C = PMTEST.vf().VF.cmp; return Math.round(C.L[C.O[C.k]].sco.score); }); await p.evaluate(async () => {
      const X = PMTEST.vf(), V = X.VF, ac = PMTEST.master().context, md = ac.createMediaStreamDestination(), wait = (ms) => new Promise((q) => setTimeout(q, ms)); navigator.mediaDevices.getUserMedia = () => Promise.resolve(md.stream.clone()); const R = V.cmp.R.buf; document.getElementById("sal-go").click(); for (let i = 0; i < 500 && !(V.rec && V.rec.t0); i++) await wait(10); const s = ac.createBufferSource(); s.buffer = R; s.connect(md); s.start(Math.max(ac.currentTime, V.rec.t0), V.rec.from + Math.max(0, ac.currentTime - V.rec.t0));
    }); await msg("^Your try: \\d+"); const tr = await p.evaluate(() => PMTEST.pw().CO.sa); assert.strictEqual(tr.length, 1); assert.strictEqual(tr[0].w, before); assert.ok(tr[0].s > before + 5 && tr[0].s > 75, JSON.stringify(tr)); assert.match(await p.textContent("#vfc-along"), /Try 1/); await p.click("text=Hear my try"); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks[0].rev || 0), 0, "the take isn't touched"); await pic("#vf-cmp", "cmp");
    /* one line on another strength */
    await p.selectOption("#vfc-lv", "3"); await msg("^This line is now on Closest"); assert.ok(await p.evaluate(() => { const V = PMTEST.vf().VF, x = V.cmp.L[V.cmp.O[V.cmp.k]]; return V.tracks[0].match.per.some((q) => Math.abs(q[0] - x.a) < 0.06 && q[2] === 3); })); await p.click("#vfc-play");
    /* the ear game */
    await p.click("#gw-go"); for (;;) { const ok = await p.evaluate(() => { const G = PMTEST.vf().VF.cmp.gw; return G.none ? "" : G.Q[G.i].ok; }); assert.ok(ok, "there are lines to compare"); await p.click("#gw-o"); await p.click(ok === "a" ? "#gw-pa" : "#gw-pb"); assert.match(await p.textContent("#vfc-ear"), /✓ Yes!/); if (!(await p.$("#gw-n"))) break; await p.click("#gw-n"); }
    const gw = await p.evaluate(() => PMTEST.pw().CO.gw); assert.strictEqual(gw.length, 1); assert.strictEqual(gw[0].ok, gw[0].n); await pic("#vfc-ear", "ear"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await p.click("#vfc-x");
    /* how much is really me, and the coach's side */
    await p.waitForFunction(() => { const x = PMTEST.pw().tuList()[0]; return x && x.b != null; }, null, { timeout: 40000 }); const y = await p.evaluate(() => { const X = PMTEST.pw(), U = X.CO.tu, k = Object.keys(U)[0]; const x = { ...U[k] }; U.old1 = { ...x, at: Date.now() - 70 * 864e5, n: "June song", a: 31, b: 80 }; const h = document.createElement("div"); h.id = "tu-try"; h.style.cssText = "position:fixed;inset:0;overflow:auto;background:var(--bg);z-index:999;padding:12px"; document.body.appendChild(h); X.tuBox(h); return { x, t: h.textContent, r: X.tuReport().join("\n") }; });
    assert.ok(y.x.a < y.x.b, JSON.stringify(y.x)); assert.match(y.t, /How much is really you\?/); assert.match(y.t, /Month by month/); assert.match(y.t, /You need less help than before/); assert.match(y.t, /Good ear/); assert.match(y.t, /Singing along with your fixed voice/); assert.match(y.r, /really me/); if (process.env.SHOT) { await p.evaluate(() => { document.getElementById("tu-try").style.position = "absolute"; document.getElementById("tu-try").style.bottom = "auto"; }); await pic("#tu-try", "coach"); }
    const S = await p.evaluate(() => { const X = PMTEST.pw(); document.getElementById("tu-try").remove(); return X.tuWarmMake(X.tuNotes()); }); assert.strictEqual(S[0].n, "Lip trill fifth slide"); assert.ok(S.some((q) => q.n === "Long tone" && q.root === FLAT) && S.some((q) => q.n === "Siren slide" && q.root === FLAT - 7), JSON.stringify(S)); assert.ok(S.length <= 7);
    await p.click("#vf-list >> text=Warm up these notes"); await p.waitForSelector("#rtn-full"); assert.deepStrictEqual(errs, []);
    /* a backup: the better try wins, and nothing doubles */
    const bk = await p.evaluate(() => JSON.parse(PMTEST.pw().bkMix("pm.coach", JSON.stringify({ tu: { a: { at: 1, L: {} } }, sa: [{ d: 1, k: "v", a: 2, w: 40, s: 50 }], gw: [{ d: 5, ok: 3, n: 5 }] }), JSON.stringify({ sa: [{ d: 3, k: "v", a: 2, w: 40, s: 70 }, { d: 2, k: "v", a: 9, w: 40, s: 60 }], gw: [{ d: 5, ok: 3, n: 5 }, { d: 6, ok: 4, n: 5 }] })))); assert.deepStrictEqual(bk.sa.map((x) => x.s), [60, 70]); assert.strictEqual(bk.gw.length, 2);
  } finally { await close(); }
});
