/* Compare: Style match (vibrato, slides, line endings) and the Breath map, against two made-up singers whose differences are known. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");

const sr = 44100;
let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
function wavFile(name, x) {
  const f = path.join(os.tmpdir(), "pmsty-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
/* one singer, note by note: vib [rate, cents], sl: slides in from this far, gap: silence before; pitch and sound are both known */
function sing(W, o = {}) {
  const y = new Float32Array(Math.round((W.reduce((s, w) => s + w.d + (w.gap || 0), 0) + 0.5) * sr)), z = [[0, 0], [0, 0], [0, 0]]; let ph = 0, p = 0, g0 = 0;
  for (const w of W) {
    p += Math.round((w.gap || 0) * sr); const L = Math.round(w.d * sr), F = [750, 1200, 2600].map((f) => f * (o.fs || 1)), soft = w.gap ? 0.015 : 0.004, end = w.nx ? 0.004 : 0.03;
    for (let i = 0; i < L; i++, p++) {
      const t = i / sr, m = w.m + (w.sl && t < 0.2 ? w.sl * (1 - t / 0.2) : 0) + (w.vib ? w.vib[1] / 100 * Math.sin(2 * Math.PI * w.vib[0] * t) * Math.min(1, Math.max(0, t - 0.1) * 5) : 0.04 * Math.sin(t * 9)); ph = (ph + 440 * 2 ** ((m - 69) / 12) / sr) % 1;
      const g = ph < 0.6 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.6)) : Math.cos(Math.PI * (ph - 0.6) / 0.8), v = (g - g0) * 8 + 0.02 * rnd(); let s = 0; g0 = g;
      F.forEach((f, k) => { const r = Math.exp(-Math.PI * (80 + k * 40) / sr), q = v + 2 * r * Math.cos(2 * Math.PI * f / sr) * z[k][0] - r * r * z[k][1]; z[k][1] = z[k][0]; z[k][0] = q; s += q * (1 - r) * (1 - k * 0.25); });
      y[p] = s * 0.45 * Math.min(1, t / soft, (w.d - t) / end) + rnd() * 0.0004;
    }
  }
  return { y };
}
/* six lines of five notes: line 1 ends in vibrato (I copy it), 2 ends in vibrato (I don't), 3 and 4 start with a slide (I copy only 3), 5 has a pause in the middle, 6 ends long */
const O = [], M = []; [0, 1, 2, 3, 4, 5].forEach((l) => [60, 64, 62, 65, 67].forEach((m, k) => { const w = { m: m + (l % 2), d: k === 4 ? 1.2 : 0.4, gap: k ? 0 : 0.8 }, a = { ...w }, b = { ...w };
  if (l < 2 && k === 4) { a.vib = [5.5, 45]; if (!l) b.vib = [5.5, 45]; } if ((l === 2 || l === 3) && !k) { a.sl = -2.5; a.d = 0.6; b.d = 0.6; if (l === 2) b.sl = -2.5; } if (l === 4 && k === 2) { a.gap = 0.35; a.d = 0.4; b.d = 0.75; b.gap = 0; } if (l === 4 && k === 2) M[M.length - 1].d = 0.4; if (l === 3 && k === 3) { b.gap = 0.3; M[M.length - 1].d = 0.25; a.d = 0.55; } if (l === 5 && k === 4) { a.d = 1.8; b.d = 0.9; } O.push(a); M.push(b); }));
const orig = wavFile("vocals", sing(O).y), mine = wavFile("cover", sing(M, { fs: 1.1 }).y);
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(b, f1 = orig) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); });
  const p = await (await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw"); await p.evaluate(() => document.querySelector('button[data-mode="compare"]').click());
  await p.setInputFiles("#cp-f1", f1); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent), null, { timeout: 30000 }); await p.setInputFiles("#cp-f2", b); await p.waitForSelector("#cp-tabs", { state: "visible", timeout: 30000 }); 
  const heard = (ms) => p.evaluate((ms) => new Promise((ok) => { const L = [], t0 = performance.now(); (function f() { const n = PMTEST.pp().ppNow(), w = n ? n[0] : ""; if (!L.length || L[L.length - 1][0] !== w) L.push([w, performance.now() - t0]); if (performance.now() - t0 < ms) setTimeout(f, 10); else ok(L); })(); }), ms);
  return { p, errs, heard, shot: async (n) => { if (process.env.SHOT) { await p.evaluate(() => document.querySelector("#pp-cv").scrollIntoView({ block: "center" })); await p.waitForTimeout(150); await p.screenshot({ path: process.env.SHOT + n + ".png" }); } } };
}
const go = async (f) => { const A = await open(f); await A.p.waitForFunction(() => PMTEST.ca().CA.bm && document.querySelector("#ca-breath")); return A; };
test("style: finds the vibrato, slide and ending I don't copy, and not the ones I do", async () => {
  const { p, errs, shot } = await go(mine), R = await p.evaluate(() => { const S = PMTEST.ca().CA.sm, f = (q) => [q.n, q.ok, q.L.map((x) => [+x.a.toFixed(1), x.lbl]), q.X.map((x) => [+x.a.toFixed(1), x.lbl])]; return { vib: f(S.vib), sl: f(S.sl), hold: f(S.hold) }; }); if (process.env.DBG) console.log(JSON.stringify(R));
  assert.deepStrictEqual([R.vib[0], R.vib[1], R.vib[2].map((x) => x[1]), R.vib[3]], [2, 1, ["G♯4 vibrato"], []]); assert.deepStrictEqual([R.sl[0], R.sl[1], R.sl[2].map((x) => x[1]), R.sl[3]], [2, 1, ["C♯4 slide"], []]); assert.deepStrictEqual([R.hold[0], R.hold[1], R.hold[2].map((x) => x[1])], [6, 5, ["G♯4 cut short"]]);
  await p.click("#cptb-results"); const t = await p.textContent("#ca-style"); assert.match(t, /They use vibrato 2 times\. You do it with them on 1 of those/); assert.match(t, /They slide into a note 2 times\. You do it with them on 1/); assert.match(t, /You let go together on 5 of 6/);
  await p.click("#ca-style button:has-text('Hear the')"); await p.waitForFunction(() => PMTEST.pp().PP.P); assert.match(await p.textContent("#pp-say"), /They add vibrato to this G♯4\. You hold it straight/); assert.match(await p.textContent("#pp-why"), /Listen for: the note gently waving, about [56] times a second/); assert.strictEqual(await p.$("#fx-go"), null, "nothing to fix: it's style"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepStrictEqual(errs, []);
});
test("breaths: finds the pause I sing through and the one I add, and shows them", async () => {
  const { p, errs } = await go(mine), R = await p.evaluate(() => { const B = PMTEST.ca().CA.bm; return { n: B.n, same: B.same, T: B.T.map((g) => [+g.t.toFixed(1), +g.d.toFixed(2)]), E: B.E.map((g) => [+g.t.toFixed(1), +g.d.toFixed(2)]), lo: B.lo, lu: B.lu }; }); if (process.env.DBG) console.log(JSON.stringify(R));
  const at = (l, k) => { let t = 0; for (let i = 0; i < l * 5 + k; i++) t += O[i].d + O[i].gap; return t; }; assert.strictEqual(R.T.length, 1); assert.ok(Math.abs(R.T[0][0] - at(4, 2)) < 0.2 && Math.abs(R.T[0][1] - 0.35) < 0.12, JSON.stringify(R)); assert.strictEqual(R.E.length, 1); assert.ok(Math.abs(R.E[0][0] - at(3, 3)) < 0.35, JSON.stringify([R, at(3, 3)])); assert.strictEqual(R.n, 6); assert.strictEqual(R.same, 5);
  await p.click("#cptb-results"); assert.match(await p.textContent("#ca-breath"), /They pause to breathe 6 times while you're both singing\. You pause with them on 5 of those, and add 1 of your own/); assert.strictEqual((await p.$$("#ca-breath .bm-row")).length, 2); if (process.env.SHOT) { await p.evaluate(() => { document.querySelector("#cp-top").classList.remove("stick"); document.querySelector("#toggle").style.display = "none"; }); for (const n of ["style", "breath"]) await (await p.$("#ca-" + n)).screenshot({ path: process.env.SHOT + n + ".png" }); }
  await p.click("#ca-breath .bm-row >> nth=0"); await p.waitForFunction(() => PMTEST.pp().PP.P); assert.match(await p.textContent("#pp-say"), /You stop for 0\.\d s here\. They keep singing/); assert.deepStrictEqual(errs, []);
});
test("the same take on both sides: nothing to find", async () => {
  const { p, errs } = await go(wavFile("same", sing(O, { fs: 1.1 }).y)), R = await p.evaluate(() => { const A = PMTEST.ca().CA, S = A.sm; return [S.vib, S.sl, S.hold].map((q) => [q.n - q.ok, q.X.length]).concat([[A.bm.T.length, A.bm.E.length]]); }); assert.deepStrictEqual(R, [[0, 0], [0, 0], [0, 0], [0, 0]]); await p.click("#cptb-results"); assert.match(await p.textContent("#ca-breath"), /You breathe in the same places/); assert.deepStrictEqual(errs, []);
});
test("light vibrato in both voices is never called a difference", async () => {
  const L = (amp) => O.map((w, k) => ({ ...w, sl: 0, d: k % 5 === 4 ? 0.8 : 0.4, vib: k % 5 === 4 ? [5 + (k % 3) * 0.4, amp] : null })), { p, errs } = await open(wavFile("light", sing(L(30), { fs: 1.1 }).y), wavFile("lighto", sing(L(28)).y)); await p.waitForFunction(() => PMTEST.ca().CA.bm);
  const R = await p.evaluate(() => { const v = PMTEST.ca().CA.sm.vib; return [v.n, v.ok, v.L.length, v.X.filter((x) => /straight/.test(x.lbl)).length]; }); if (process.env.DBG) console.log(JSON.stringify(R)); assert.ok(R[0] >= 2 && R[0] === R[1] && !R[2] && !R[3], String(R)); assert.deepStrictEqual(errs, []);
});
