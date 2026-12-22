/* Progress charts: a year of practice, the score over time, and the voice note by note. */
const test = require("node:test");
const assert = require("node:assert");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");

const key = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
let srv, b; test.before(async () => { srv = await serve(); b = await chromium.launch(); }); test.after(async () => { await b.close(); srv.close(); });
async function open(data, w = 390) {
  const c = await b.newContext({ viewport: { width: w, height: 900 } }), p = await c.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); await p.goto(srv.url + "?test&nosw"); await p.waitForFunction(() => window.PMTEST && PMTEST.viz);
  if (data) { await p.evaluate((d) => Object.keys(d).forEach((k) => localStorage.setItem(k, JSON.stringify(d[k]))), data); await p.reload(); await p.waitForFunction(() => window.PMTEST && PMTEST.viz); }
  await p.click("#menu-btn"); await p.evaluate(() => { document.getElementById("prog").open = true; }); await p.waitForTimeout(150); const T = (i) => p.textContent("#" + i), go = async (z) => { await p.click('#vz-pick [data-z="' + z + '"]'); await p.waitForTimeout(80); };
  const shot = async (n) => { if (process.env.VIZDIR) { await p.evaluate(() => document.getElementById("vz-pick").scrollIntoView()); await p.waitForTimeout(60); await p.screenshot({ path: process.env.VIZDIR + "/" + n + ".png" }); } };
  return { p, T, go, shot, end: async () => { assert.deepStrictEqual(errs, []); await c.close(); } };
}
/* no part of a chart sticks out sideways */
const fits = (p) => p.evaluate(() => { const s = document.getElementById("vz-scroll"), r = s.getBoundingClientRect(); return r.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1; });

test("with nothing saved, each chart says how to start it", async () => {
  const A = await open(); assert.match(await A.T("vz-read"), /Every day you sing/); await A.go("score"); assert.match(await A.T("vz-read"), /No scores yet/); await A.go("voice"); assert.match(await A.T("vz-read"), /every note you use/); for (const z of ["spots", "hits", "warm"]) { await A.go(z); assert.match(await A.T("vz-read"), /Nothing yet/); assert.ok(await A.p.isHidden("#vz-songl")); } assert.ok(await A.p.isHidden("#vz-tab")); await A.end();
});

test("the calendar shows the right days, and tapping one reads it out", async () => {
  const D = {}; for (let i = 0; i < 300; i += 1 + (i * 7) % 4) D[key(i)] = { sing: ((i * 13) % 45 + 1) * 60000, good: ((i * 13) % 45 + 1) * 48000, ex: i % 2 ? [{ n: "Scale", s: 80 }] : [], lo: 50, hi: 64 }; D[key(400)] = { sing: 9e5, good: 1e5, ex: [] };
  for (const w of [360, 390, 1100]) {
    const A = await open({ "pm.days": D }, w), n = Object.keys(D).length - 1; assert.match(await A.T("vz-sum"), new RegExp("In the last year: " + n + " days")); assert.ok(await fits(A.p)); assert.strictEqual((await A.p.$$("#vz-table tr")).length, n + 1);
    /* today is the last square, and in view */
    const at = await A.p.evaluate(() => { const s = document.getElementById("vz-scroll"), r = s.getBoundingClientRect(), c = document.getElementById("vz-cv").getBoundingClientRect(), d = new Date().getDay(); document.getElementById("vz-cv").scrollIntoView({ block: "center" }); const c2 = document.getElementById("vz-cv").getBoundingClientRect(); return { x: c2.right - 10, y: c2.top + 18 + d * 16 + 7, vis: c.right <= r.right + 3 }; }); assert.ok(at.vis, "today is in view at " + w); await A.p.mouse.click(at.x, at.y); assert.match(await A.T("vz-read"), /: 1 min80% on pitch, D3 to E4/);
    await A.p.focus("#vz-cv"); await A.p.keyboard.press("ArrowUp"); assert.match(await A.T("vz-read"), /: (14 min|no singing)/); if (w === 390) await A.shot("viz-cal"); await A.end();
  }
});

test("the score chart follows one song at a time, and says what improved", async () => {
  const now = Date.now(), mk = (s, i, all) => ({ d: now - (all.length - i) * 864e5, s, p: { pitch: s, notes: Math.min(100, 60 + i * 4), timing: i % 3 ? s - 5 : null, steady: 80 } }), A1 = [52, 55, 50, 61, 64, 70, 68, 75, 81].map(mk), A = await open({ "pm-score2": { "song:Ven o voy": A1, free: [{ d: now - 9e8, s: 90, p: { pitch: 90, steady: 92 } }] } });
  await A.go("score"); assert.strictEqual(await A.p.$eval("#vz-song", (e) => e.value), "song:Ven o voy"); assert.match(await A.T("vz-read"), /^81 out of 100/); assert.match(await A.T("vz-read"), /6 up from the take before/); assert.match(await A.T("vz-sum"), /average went from 52 to 75\. Most improved: timing/); assert.ok(await fits(A.p)); await A.shot("viz-score");
  await A.p.focus("#vz-cv"); await A.p.keyboard.press("ArrowLeft"); await A.p.keyboard.press("ArrowLeft"); assert.match(await A.T("vz-read"), /^75 out of 100/); await A.p.selectOption("#vz-song", "free"); assert.match(await A.T("vz-read"), /^90 out of 100/); assert.match(await A.T("vz-sum"), /Sing it again/); assert.strictEqual((await A.T("vz-table")).includes("Timing"), false); await A.end();
});

test("the voice map shows time, accuracy and lean for each note, and leaves out stray ones", async () => {
  const H = {}, n = {}; for (let m = 50; m <= 74; m++) { H[m] = [20 + 200 * Math.exp(-(((m - 61) / 6) ** 2)), 0]; H[m][1] = H[m][0] * (0.95 - Math.abs(m - 60) * 0.03); n[m] = { t: 20000, ok: 15000, b: (m - 60) * 2 * 20000, a: 1e5, j: 100, jt: 100 }; } H[96] = [0.5, 0];
  const A = await open({ "pm.heat": H, "pm.coach": { n, f: {}, day: Math.floor(Date.now() / 864e5) } }); await A.go("voice"); assert.match(await A.T("vz-sum"), /Most sung: C♯4\. Strongest: C4 \(95%\)\. Work on: D5 \(53%, 28¢ sharp\)/); assert.strictEqual((await A.p.$$("#vz-table tr")).length, 26); assert.ok(await fits(A.p)); await A.shot("viz-voice");
  await A.p.focus("#vz-cv"); await A.p.keyboard.press("ArrowRight"); assert.match(await A.T("vz-read"), /^D3: 65% on pitch.*lately 20¢ flat/); await A.end(); const W = await open({ "pm.heat": H }, 1100); await W.go("voice"); assert.ok(await fits(W.p)); await W.shot("viz-wide"); await W.end();
});

const enc = (v) => v == null ? "." : v < 0 ? "-" : Math.round(v * 35).toString(36);
test("weak spots: a row for each take, the hardest part named, and what cleared up", async () => {
  const now = Date.now(), mk = (i, n) => { let w = ""; for (let q = 0; q < 42; q++) w += enc(q % 9 === 8 ? null : q >= 14 && q < 17 ? 0.35 : q === 5 ? (i < 3 ? 0.2 : 0.95) : q === 30 && i === n - 1 ? -1 : 0.9); return { d: now - (n - i) * 864e5, s: 70, p: { pitch: 70 }, w }; }, T = [...Array(14)].map((_, i) => mk(i, 14)), A = await open({ "pm-score2": { "song:Ven o voy": T.slice(4).map((x, i) => mk(i, 10)), "song:Otra": [{ d: now - 9e9, s: 50, p: {}, w: "zzz" }], free: [{ d: now, s: 90, p: { pitch: 90 } }] } });
  await A.go("spots"); assert.strictEqual(await A.p.$eval("#vz-song", (e) => e.value + e.options.length), "song:Ven o voy2"); assert.match(await A.T("vz-sum"), /Hardest spot lately: 1:10 to 1:25\. Cleared up: 0:25\./); assert.ok(await A.p.isHidden("#vz-loop"), "no loop without the song open"); assert.ok(await fits(A.p)); await A.shot("viz-spots");
  await A.p.focus("#vz-cv"); await A.p.keyboard.press("ArrowLeft"); assert.match(await A.T("vz-read"), /^3:25 to 3:30: 91 out of 100/); await A.p.selectOption("#vz-song", "song:Otra"); assert.match(await A.T("vz-sum"), /No weak spots/); await A.end();
});

test("a weak spot can be practiced on repeat when its song is open", async () => {
  const A = await open({ "pm-score2": { "song:Mine": [{ d: Date.now(), s: 50, p: {}, w: "zz55zz" }] } }); await A.go("spots"); await A.p.evaluate(() => PMTEST.viz().draw()); assert.ok(await A.p.isHidden("#vz-loop")); assert.match(await A.T("vz-sum"), /Hardest spot lately: 0:10 to 0:20\. Open this song/); await A.end();
});

test("note starts add up the last takes, and compare them", async () => {
  const now = Date.now(), T = [...Array(9)].map((_, i) => ({ d: now - (9 - i) * 864e5, s: 70, p: { pitch: 70 }, h: { b: [1, 3, 8 - (i >> 1), 4 + i, 5 + i, 3, 1, 0, 0], t: 240 - i * 12 } })), A = await open({ "pm-score2": { "song:Ven o voy": T, free: [{ d: now, s: 90, p: {}, h: { b: [0, 0, 0, 1, 2, 1, 0, 0, 0], t: 60 } }] } });
  await A.go("hits"); assert.match(await A.T("vz-read"), /^65% of your notes start right on32% slide up from below, 3% come in too high/); assert.match(await A.T("vz-sum"), /settle on a note in about 0\.\d\d s.*up \d+ points since/); assert.ok(await fits(A.p)); await A.shot("viz-hits"); assert.strictEqual((await A.p.$$("#vz-table tr")).length, 11);
  await A.p.focus("#vz-cv"); await A.p.keyboard.press("ArrowLeft"); assert.match(await A.T("vz-read"), /% start 140¢ or more high/); await A.p.selectOption("#vz-song", "free"); assert.match(await A.T("vz-read"), /^100% of your notes/); await A.end();
});

test("warm-up: minutes are kept as you sing, breaks don't restart it, and it finds when you're warm", async () => {
  const now = Date.now(), W = [...Array(5)].map((_, i) => ({ d: now - (6 - i) * 864e5, e: now - (6 - i) * 864e5 + 1e6, v: "x", m: [55, 62, 70, 78, 84, 85, 84, 86, 85, 84, 74, 72, 71].slice(0, i === 0 ? 4 : 13).map((v) => v + (i % 3) - 1) })), A = await open({ "pm.warm": W });
  await A.go("warm"); assert.match(await A.T("vz-sum"), /warmed up after about [34] minutes of singing: 55% at first, 85% at your best\. It drops after about minute 1\d.*From 4 sessions/); assert.ok(await fits(A.p)); await A.shot("viz-warm"); await A.p.focus("#vz-cv"); await A.p.keyboard.press("ArrowLeft"); assert.match(await A.T("vz-read"), /^Minute 13: 71% on pitch/);
  const R = await A.p.evaluate(() => { const { WU, tick } = PMTEST.viz(), n = WU.l.length, t0 = Date.now(), run = (min, at, ok) => { for (let i = 0; i < min * 60; i++) tick(i % 10 < ok, 1000, at + i * 1000); }; run(3, t0, 8); run(2, t0 + 20 * 60000, 9); run(1, t0 + 90 * 60000, 5); return { new: WU.l.slice(n).map((x) => x.m), saved: JSON.parse(localStorage.getItem("pm.warm")).length }; });
  assert.deepStrictEqual(R, { new: [[80, 80, 80, 90, 90], [50]], saved: 7 }); await A.end();
  const F = await open({ "pm.warm": [1, 2, 3].map((i) => ({ d: now - i * 1e8, e: now - i * 1e8, v: "x", m: [80, 82, 79, 81, 80, 81] })) }); await F.go("warm"); assert.match(await F.T("vz-sum"), /as well at the start/); await F.end();
});
