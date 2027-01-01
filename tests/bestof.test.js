/* Best-of cover, goals with a bar, a day-by-day plan for one song, and practice reminders. */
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
/* two covers of one song: the first is out of tune in the second half, the second in the first half, and starts 0.4 s later */
const H = 12, off = (a, b) => WORDS.map((w, i) => ({ ...w, e: i >= a && i < b ? (i % 2 ? 0.75 : -0.75) : 0.05 })), lead = (x, s) => { const y = new Float32Array(x.length + Math.round(s * sr)); y.set(x, Math.round(s * sr)); return y; };
const orig = wavFile("My Song (vocals)", sing(WORDS).y), c1 = wavFile("take one", sing(off(H, 24), { fs: 1.06 }).y), c2 = wavFile("take two", lead(sing(off(0, H), { fs: 1.06 }).y.map((v) => v * 0.5), 0.4));
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });




test("best-of, goals, the song plan and reminders", async () => {
  const { p, errs, load, now, shot, tab, covers } = await open(); const Q = (f, a) => p.evaluate(f, a); await load("#cp-f1", orig); await wait(p, "cp-msg", /Original ready/); await load("#cp-f2", c1); await now("Cover 1"); assert.strictEqual(await Q(() => document.querySelectorAll('[data-k="best"]').length), 0); await load("#cp-f2", c2); await now("Cover 2"); const S = (await covers())[0][1];
  await Q(() => [...document.querySelectorAll("#sg-now button")].find((b) => /All my covers/.test(b.textContent)).click()); await p.click('[data-k="best"]'); await p.waitForSelector("#bst-play", { timeout: 40000 }); const B = await Q(() => { const B = PMTEST.pw().BST; return { L: B.L.map((l) => [l.a, l.s, l.t]), out: B.out }; });
  assert.deepStrictEqual(B.out, []); assert.strictEqual(B.L.length, 4); assert.deepStrictEqual(B.L.map((l) => l[2]), [0, 0, 1, 1], JSON.stringify(B)); assert.ok(B.L.every((l) => l[1][l[2]] > l[1][1 - l[2]] + 25), JSON.stringify(B)); await shot("#bst-box", "bst");
  /* the joined file: on the original's clock, both halves equally loud, no click at the join */
  const J = await Q(() => { const b = PMTEST.pw().bstMake(), y = b.getChannelData(0), sr = b.sampleRate, r = (a, e) => { let s = 0; for (let i = a * sr | 0; i < e * sr; i++) s += y[i] * y[i]; return Math.sqrt(s / ((e - a) * sr)); }, h = PMTEST.pw().BST.L[2].a; let mx = 0; for (let i = ((h - 0.7) * sr) | 0; i < (h - 0.05) * sr; i++) mx = Math.max(mx, Math.abs(y[i] - y[i - 1])); return [b.duration, r(0.7, h - 0.8), r(h, b.duration - 0.6), mx, PMTEST.pw().BST.joins]; }); assert.ok(Math.abs(20 * Math.log10(J[1] / J[2])) < 2.5, JSON.stringify(J)); assert.ok(J[3] < 0.03, "click " + J[3]); assert.strictEqual(J[4], 1);
  /* choosing another take for a line plays it; Stop; back; save */
  await p.click(".bst-l:nth-child(1) button:nth-of-type(2)"); await p.waitForFunction(() => PMTEST.pw().BST.src && PMTEST.pw().BST.at === 0); assert.strictEqual(await Q(() => PMTEST.pw().BST.L[0].t), 1); await p.click(".bst-l:nth-child(1) button:nth-of-type(1)"); await p.waitForFunction(() => PMTEST.pw().BST.src); await p.click("#bst-play"); assert.strictEqual(await Q(() => PMTEST.pw().BST.src), null);
  await p.click("#bst-save"); await now("Best of"); await p.waitForFunction(() => Object.values(PMTEST.vf().SGC.d)[0].c.some((x) => x.j && x.w)); const C = await Q(() => Object.values(PMTEST.vf().SGC.d)[0].c.map((x) => [x.n, x.s, x.j || 0, x.l])); assert.strictEqual(C.length, 3); assert.ok(C[2][1] > Math.max(C[0][1], C[1][1]) + 12, JSON.stringify(C)); assert.ok(Math.abs(C[2][3]) < 0.06, "lined up " + C[2][3]);
  assert.strictEqual(await Q(() => PMTEST.pw().tgOpts("cover")[0][2]), Math.max(S[0], S[1]), "a joined cover isn't my best score");
  /* goals: a cover's score, and reaching one */
  await tab("coach"); await p.click('[data-cot="dash"]'); await p.click("#tg-new"); await p.waitForSelector("#tg-ok"); const best = Math.max(S[0], S[1]); await p.click("#tg-ok"); let G = await Q(() => PMTEST.ca().CO.tgt); assert.strictEqual(G.length, 1); assert.strictEqual(G[0].k, "cover"); assert.ok(G[0].goal > best && G[0].goal <= best + 10 && G[0].goal % 5 === 0); assert.match(await p.textContent("#tg-box"), new RegExp(best + " / " + G[0].goal)); await p.click("#tg-new"); await p.selectOption("#tg-k", "days"); await p.selectOption("#tg-n", "4"); await p.click("#tg-ok"); assert.match(await p.textContent("#tg-box"), /\d of 4/); if (process.env.SHOT) { await p.click("#tg-new"); await shot("#tg-box", "tg"); await p.click('#tg-box button:has-text("Cancel")'); }
  await Q(() => { const x = Object.values(PMTEST.vf().SGC.d)[0].c[1]; x.s = PMTEST.ca().CO.tgt[0].goal; PMTEST.pw().dsDraw(); }); assert.match(await p.textContent("#tg-box"), /✅ Reached/); await p.click('#tg-box button:has-text("Aim for")'); assert.strictEqual(await Q(() => PMTEST.ca().CO.tgt[0].goal), G[0].goal + 5);
  /* the plan for this song */
  await p.click('#tg-box button:has-text("Plan it")'); await p.waitForSelector("#spl-go"); assert.match(await p.textContent("#spl-box"), /Hard parts: 0:0/); await shot("#spl-box", "spl"); await p.click("#spl-go"); const P = await Q(() => { const c = PMTEST.ca().CO.plans; return Object.keys(c).sort().map((k) => [c[k].theme.split(": ").pop(), c[k].items]); }); assert.strictEqual(P.length, 7); assert.strictEqual(P[3][0], "Rest"); assert.strictEqual(P[0][0], "Hard parts, slowly"); assert.strictEqual(P[6][0], "Record it");
  for (const d of P) if (d[0] !== "Rest") { const m = d[1].reduce((a, x) => a + x.min, 0); assert.ok(m >= 15 && m <= 24, d[0] + " " + m); } const s0 = P[0][1].find((x) => x.t === "song"); assert.ok(s0.key && s0.b > s0.a);
  const D = await Q((it) => { const X = PMTEST.pw(), h = {}; h[it.key] = "My Song"; const S = X.dpFromPlan({ items: [it] }, h, []), c = X.plClean({ plans: { "2026-01-02": { at: 5, items: [it] } } }).plans["2026-01-02"].items[0]; return [S[0].a, S[0].b, S[0].key === it.key, c.a, c.b, c.key === it.key]; }, s0); assert.deepStrictEqual(D, [s0.a, s0.b, true, s0.a, s0.b, true]); await shot("#cot-plans", "plans");
  /* today's practice uses it */
  await p.click('[data-cot="over"]'); await p.waitForFunction(() => /My Song/.test((document.getElementById("dp-card") || {}).textContent)); assert.match(await p.textContent("#dp-card"), /from your plan for today/);
  /* reminders */
  await p.click('[data-cot="plans"]'); await p.click('[data-rd="0"]'); await p.fill("#rem-t", "08:15"); const R = await Q(() => { const X = PMTEST.pw(), CO = PMTEST.ca().CO; CO.rem.d = [1, 3]; const n = X.remNext(+new Date(2026, 11, 28, 9, 0)), n2 = X.remNext(+new Date(2026, 11, 28, 7, 0)), ics = X.remIcs(), g = X.remGoogle(); CO.rem.on = 1; const at = (h) => +new Date(2026, 11, 28, h, 20); return { n: [n.getDate(), n.getHours(), n.getMinutes()], n2: n2.getDate(), ics, g, due: [X.remDue(at(7)), X.remDue(at(8)), X.remDue(at(8) + 864e5)] }; });
  assert.deepStrictEqual(R.n, [30, 8, 15]); assert.strictEqual(R.n2, 28); assert.match(R.ics, /RRULE:FREQ=WEEKLY;BYDAY=MO,WE\r\n[\s\S]*TRIGGER:PT0M/); assert.match(R.g, /^https:\/\/calendar\.google\.com\/calendar\/render\?.*recur=RRULE%3AFREQ%3DWEEKLY%3BBYDAY%3DMO%2CWE/); assert.deepStrictEqual(R.due, [false, true, false]);
  await Q(() => { PMTEST.pw().remTick(+new Date(2026, 11, 28, 9, 0)); }); await p.waitForSelector("#rem-bar"); await p.click('#rem-bar button:has-text("Not today")'); await Q(() => { PMTEST.pw().remTick(+new Date(2026, 11, 28, 10, 0)); }); assert.strictEqual(await p.$("#rem-bar"), null);
  assert.ok(await Q(() => document.documentElement.scrollWidth <= innerWidth)); await p.reload(); await p.waitForTimeout(500); assert.deepStrictEqual(await Q(() => [PMTEST.ca().CO.tgt.length, PMTEST.ca().CO.rem.t]), [2, "08:15"]); assert.deepStrictEqual(errs, []);
});

test("which take for which line: it only changes when it's worth it", async () => {
  const { p } = await open(); const r = await p.evaluate(() => { const f = PMTEST.pw().bstPath; return [f([[80, 78], [78, 80], [80, 78]], [3, 3, 3]), f([[90, 40], [40, 90], [90, 40]], [3, 3, 3]), f([[50, 60]], [2]), f([], [])]; }); assert.deepStrictEqual(r, [[0, 0, 0], [0, 1, 0], [1], []]);
});
