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
  const A = await open(); assert.match(await A.T("vz-read"), /Every day you sing/); await A.go("score"); assert.match(await A.T("vz-read"), /No scores yet/); await A.go("voice"); assert.match(await A.T("vz-read"), /every note you use/); for (const z of ["spots", "hits", "warm", "cmp", "range", "vib", "breath"]) { await A.go(z); assert.match(await A.T("vz-read"), /Nothing yet/); assert.ok(await A.p.isHidden("#vz-songl")); } await A.go("web"); assert.match(await A.T("vz-read"), /No scores yet/); assert.ok(await A.p.isHidden("#vz-cmp")); assert.ok(await A.p.isHidden("#vz-tab")); await A.end();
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

/* a melody of half-second notes; takes come in like the live pitch, a reading every 32 ms */
const MEL = "(s) => { const n = [60, 62, 64, 65, 67, 65, 64, 62][Math.floor(s / 0.5) % 8]; return s % 8 > 7.5 ? null : n; }";
const sing = (p, takes) => p.evaluate(([mel, L]) => { const m = eval(mel), V = PMTEST.viz(); L.forEach((t) => { const pts = []; for (let s = t.a || 0; s < (t.b || 40); s += 0.0323) { const r = m(s), off = t.bad && s >= t.bad[0] && s < t.bad[1] ? t.bad[2] : 0.05; pts.push({ t: s * 1000, m: r == null ? null : r + (t.key || 0) + (t.oct || 0) + off, x: null, r: r == null ? null : r + (t.key || 0), s }); } V.save("song:Mine", pts, t.s, t.d); }); return V.lines()["song:Mine"]; }, [MEL, takes]);

test("first, best and latest takes are kept in one key and octave, and a file from another device joins them", async () => {
  const A = await open(), L = await sing(A.p, [{ d: 1000, s: 60, bad: [20, 30, 1] }, { d: 2000, s: 90, key: 3, oct: -12 }, { d: 3000, s: 75, b: 25 }]); assert.deepStrictEqual([L.f.d, L.b.d, L.l.d], [1000, 2000, 3000]);
  const r = await A.p.evaluate((L) => { const { dec, enc, mixLines } = PMTEST.viz(), R = dec(L.r), off = (t) => { const x = dec(t.l), d = []; x.forEach((v, i) => { if (v > 0 && R[i] > 0) d.push(Math.abs(v - R[i])); }); d.sort((a, b) => a - b); return [d.length, d[Math.floor(d.length * 0.9)]]; }, up = (t) => enc(dec(t).map((v) => v > 0 ? v + 2 : v)), other = { at: 5000, r: up(L.r), f: { d: 500, s: 40, l: up(L.f.l) }, l: { d: 5000, s: 95, l: up(L.l.l) }, b: { d: 5000, s: 95, l: up(L.l.l) } }, M = mixLines(L, other), alien = mixLines(L, { r: enc(R.map((v, i) => v > 0 ? 50 + (i * 7) % 13 : v)), f: { d: 1, s: 1, l: L.f.l } });
    return { len: R.length, best: off(L.b), last: off(L.l), back: enc(dec(L.f.l)) === L.f.l, m: [M.f.d, M.b.d, M.l.d], same: M.f.l === L.f.l, twice: JSON.stringify(mixLines(M, other)) === JSON.stringify(M), alien: alien.f.d }; }, L);
  assert.ok(r.len >= 390 && r.best[0] > 330 && r.best[1] <= 0.15, "another key and octave line up " + JSON.stringify(r)); assert.ok(r.last[0] > 200 && r.last[0] < 250 && r.back); assert.deepStrictEqual([r.m, r.same, r.twice, r.alien], [[500, 5000, 5000], true, true, 1000]); await A.end();
});

test("then and now: starts at the biggest gain, reads a moment, moves, and turns in 3D", async () => {
  for (const w of [360, 390, 1100]) {
    const A = await open(null, w); await sing(A.p, [{ d: Date.now() - 9 * 864e5, s: 60, bad: [20, 30, -1.4] }, { d: Date.now(), s: 82, bad: [33, 36, 0.9] }]); await A.go("cmp"); assert.match(await A.T("vz-sum"), /Whole song: 9\d% on pitch in your latest take, 7\d% in your first take\. Biggest gain: 0:20 to 0:30, from \d% to 100%/); if (w < 500) assert.match(await A.T("vz-read"), /^This part: 100% on pitch, \d% in your first take/); assert.ok(await fits(A.p)); if (w === 390) await A.shot("viz-cmp");
    await A.p.focus("#vz-cv"); await A.p.keyboard.press("ArrowRight"); assert.match(await A.T("vz-read"), /^0:2\d on [A-G]\S*: right on nowIn your first take: 1[34]\d¢ low/); await A.p.$eval("#vz-pos", (e) => { e.value = 0; e.dispatchEvent(new Event("input")); }); await A.p.waitForTimeout(80); assert.match(await A.T("vz-read"), /^This part: \d+% on pitch/);
    await A.p.$eval("#vz-pos", (e) => { e.value = 28; e.dispatchEvent(new Event("input")); }); await A.p.click("#vz-3d"); assert.match(await A.T("vz-read"), /Drag sideways/); assert.ok(await fits(A.p)); if (w === 390) await A.shot("viz-3d"); const pic = () => A.p.$eval("#vz-cv", (c) => c.toDataURL()), a = await pic(), bx = await (await A.p.$("#vz-cv")).boundingBox(); await A.p.mouse.move(bx.x + 60, bx.y + 100); await A.p.mouse.down(); await A.p.mouse.move(bx.x + 160, bx.y + 120, { steps: 3 }); await A.p.mouse.up(); await A.p.waitForTimeout(60); assert.notStrictEqual(await pic(), a, "it turns"); const c = await pic(); await A.p.mouse.move(bx.x + 20, bx.y + 40); await A.p.waitForTimeout(60); assert.strictEqual(await pic(), c, "and stops when let go");
    const ms = await A.p.evaluate(() => { const t = performance.now(); for (let i = 0; i < 20; i++) PMTEST.viz().draw(); return (performance.now() - t) / 20; }); if (process.env.VIZDIR) console.log("    3D draw " + ms.toFixed(1) + " ms at " + w); assert.ok(ms < 40, "3D draws fast: " + ms); await A.p.selectOption("#vz-vs", "o"); assert.match(await A.T("vz-key"), /the original/); await A.end();
  }
  const O = await open(); await sing(O.p, [{ d: Date.now(), s: 60 }]); await O.go("cmp"); assert.match(await O.T("vz-sum"), /Sing it again to compare/); assert.strictEqual(await O.p.$eval("#vz-vs", (e) => e.options.length), 1); await O.end();
});

test("the skill web lays the last 30 days over the 30 before", async () => {
  const now = Date.now(), mk = (ago, a, b, c, d) => ({ d: now - ago * 864e5, s: 70, p: { pitch: a, notes: b, timing: c, steady: d } }), A = await open({ "pm-score2": { "song:Ven o voy": [mk(90, 5, 5, 5, 5), mk(50, 60, 70, 50, 74), mk(45, 62, 72, 54, 76), mk(40, 64, 74, 52, 75), mk(5, 74, 84, 53, 73), mk(3, 76, 86, 55, 75), mk(1, 78, 88, 54, 74)], free: [{ d: now, s: 90, p: { pitch: 90, steady: 80 } }] } });
  await A.go("web"); assert.match(await A.T("vz-sum"), /Strongest: right notes\. Most room to grow: timing\. Most improved: pitch, up 18\. From 4 takes, against 3 before/); assert.ok(await fits(A.p)); await A.shot("viz-web"); await A.p.focus("#vz-cv"); await A.p.keyboard.press("ArrowRight"); await A.p.keyboard.press("ArrowRight"); assert.match(await A.T("vz-read"), /^Right notes: 86 out of 100The 30 days before: 72/);
  await A.p.selectOption("#vz-song", "free"); assert.match(await A.T("vz-sum"), /fill in the rest/); await A.end();
  /* a week, two weeks: each against the same stretch before, and the choice is remembered */
  const B = await open({ "pm-score2": { "song:Ven o voy": [mk(25, 40, 40, 40, 40), mk(18, 50, 50, 50, 50), mk(10, 60, 60, 60, 60), mk(2, 80, 80, 80, 80)] } }); await B.go("web"); const at = async (d) => { await B.p.click('#vz-span [data-d="' + d + '"]'); return (await B.T("vz-table")).replace(/\s/g, ""); };
  assert.match(await at(7), /Last7days7beforePitch8060/); assert.match(await at(14), /Last14days14beforePitch7045/); assert.match(await at(30), /30beforePitch58--/); await at(7); assert.match(await B.T("vz-key"), /last 7 daysthe 7 days before/); assert.ok(await fits(B.p)); await B.shot("viz-week"); await B.go("cal"); assert.ok(await B.p.isHidden("#vz-span"));
  await B.p.reload(); await B.p.waitForFunction(() => window.PMTEST && PMTEST.viz); await B.p.click("#menu-btn"); await B.p.evaluate(() => { document.getElementById("prog").open = true; }); await B.go("web"); assert.strictEqual(await B.p.getAttribute('#vz-span [data-d="7"]', "aria-pressed"), "true"); await B.end();
});

test("sax and guitar playing stays out of the singing charts", async () => {
  const A = await open({ "pm.prefs": { player: "tsax" }, "pm-score2": { "tsax:free": [{ d: Date.now(), s: 50, p: { pitch: 50, steady: 50 } }] } }); const pl = await A.p.evaluate(() => { const V = PMTEST.viz(); for (let i = 0; i < 70; i++) V.tick(true, 1000, Date.now() + i * 1000); return [V.WU.l.length, JSON.parse(localStorage.getItem("pm.prefs")).player]; }); assert.deepStrictEqual(pl, [0, "tsax"]);
  await A.go("score"); assert.match(await A.T("vz-read"), /No scores yet/); await A.go("web"); assert.match(await A.T("vz-read"), /No scores yet/); await A.end();
});

test("range: usual days and extremes by week, by month for a long history, and how it changed", async () => {
  const mk = (n, step, f) => { const D = {}; for (let i = 0; i < n; i++) { const [lo, hi] = f(i); D[key(i * step)] = { sing: 6e5, good: 5e5, ex: [], lo, hi }; } return D; };
  const A = await open({ "pm.days": mk(40, 1, (i) => i < 12 ? [48, i === 3 ? 74 : 69] : [50, 67]) }); await A.go("range"); assert.match(await A.T("vz-sum"), /Since the week of .*, your usual top note went up 2 half steps \(G4 to A4\) and your usual low note went down 2 half steps \(D3 to C3\)\./); assert.match(await A.T("vz-table"), /D5/); assert.ok(await fits(A.p)); await A.shot("viz-range");
  await A.p.focus("#vz-cv"); await A.p.keyboard.press("ArrowLeft"); assert.match(await A.T("vz-read"), /^Week of .*: C3 to (A4|D5)On a usual day C3 to A4/); await A.end();
  const B = await open({ "pm.days": mk(60, 5, () => [50, 67]) }); await B.go("range"); assert.match(await B.T("vz-table"), /^Month/); assert.match(await B.T("vz-sum"), /steady: D3 to G4/); await B.end();
});

test("vibrato: take by take, and next to the original singer's", async () => {
  const now = Date.now(), T = [...Array(8)].map((_, i) => ({ d: now - (8 - i) * 864e5, s: 70, p: { pitch: 70 }, vb: [44 + i, 30 + i * 3, 60 + i * 3, 4 + (i >> 1), 12], vo: [58, 62, 88, 20, 30] })), A = await open({ "pm-score2": { "song:Ven o voy": T, free: [{ d: now, s: 80, p: { pitch: 80 }, vb: [66, 40, 50, 2, 3] }] } });
  await A.go("vib"); assert.match(await A.T("vz-read"), /^6\.6 a second, 40¢ each way.*on 2 of 3 held notes\.$/); assert.match(await A.T("vz-sum"), /Pick a song above/); await A.p.selectOption("#vz-song", "song:Ven o voy"); assert.match(await A.T("vz-read"), /^5\.1 a second, 51¢ each way.*The original: 5\.8 a second, 62¢/); assert.match(await A.T("vz-sum"), /slower than the original's and narrower/); assert.ok(await fits(A.p)); await A.shot("viz-vib"); await A.p.focus("#vz-cv"); await A.p.keyboard.press("ArrowLeft"); await A.p.keyboard.press("ArrowLeft"); assert.match(await A.T("vz-read"), /^5\.0 a second/); await A.end();
});

test("breaths: extra ones are marked, and leaving a line out isn't one", async () => {
  const A = await open(), r = await A.p.evaluate(() => { const V = PMTEST.viz(), R = [], N = []; for (let i = 0; i < 500; i++) { const rest = i % 100 >= 92; R.push(rest ? null : 60); N.push(rest || (i >= 130 && i < 134) || (i >= 350 && i < 356) || (i >= 200 && i < 292) || i === 40 || i === 41 ? -1 : 60); } const M = V.phr(N), X = V.extra(M, R); localStorage.setItem("pm-lines", JSON.stringify({ "song:Mine": { at: 1, r: V.enc(R), f: { d: Date.now(), s: 70, l: V.enc(N) } } })); return { X, first: M[0], n: V.phr(R).length }; });
  assert.deepStrictEqual(r, { X: [[130, 134], [350, 356]], first: [0, 92], n: 5 }); await A.go("breath"); assert.match(await A.T("vz-sum"), /You took 2 breaths where the original keeps going: 0:13, 0:35\. Your longest phrase: 9\.2 s, the original's: 9\.2 s/); assert.ok(await fits(A.p)); await A.shot("viz-breath"); assert.ok(await A.p.isHidden("#vz-loop"));
  const bx = await (await A.p.$("#vz-cv")).boundingBox(); await A.p.mouse.click(bx.x + bx.width * 132 / 200, bx.y + 18); assert.match(await A.T("vz-read"), /^0:13: an extra breath of 0\.4 sThe original sings 9\.2 s here/); await A.p.keyboard.press("ArrowDown"); assert.match(await A.T("vz-read"), /^0:33: you sang 5\.0 s on one breath/); await A.end();
});

test("my year adds up one year only, makes a picture, and can leave out song names", async () => {
  const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime(), D = { "2024-12-31": { sing: 36e5, good: 0, ex: [], lo: 30, hi: 90 }, "2024-02-29": { sing: 6e5, good: 3e5, ex: [] }, "2026-01-01": { sing: 1e4, good: 1e4, ex: [] } }; for (let i = 1; i <= 28; i++) for (const m of ["03", "07"]) if (m === "07" || i % 4) D["2025-" + m + "-" + ("0" + i).slice(-2)] = { sing: i * 12e4, good: i * 9e4, ex: [{ n: "Scale", s: 80 }], lo: 48, hi: 69 };
  const tk = (n, a, b, y) => [...Array(n)].map((_, i) => ({ d: at(y, 1 + i % 12, 5), s: Math.round(a + (b - a) * i / Math.max(1, n - 1)), p: { pitch: 70 } })), S = { "song:A very long song name that goes on and on, live at the big theater with orchestra and choir (remastered)": tk(12, 50, 80, 2025), "song:Ven o voy": tk(9, 70, 91, 2025), "song:Tres": tk(3, 60, 62, 2025), "song:Other year": tk(12, 99, 99, 2024), free: tk(2, 88, 88, 2025), "tsax:free": tk(5, 100, 100, 2025) };
  for (const w of [360, 1100]) {
    const A = await open({ "pm.days": D, "pm-score2": S }, w), r = await A.p.evaluate(() => { const R = PMTEST.viz().year(2025); return { min: R.ms / 6e4, days: R.days, streak: R.streak, ex: R.ex, best: R.best.s, bn: R.best.n, songs: R.songs.map((q) => q.c), up: [R.up.a, R.up.b], lo: R.lo, hi: R.hi, m: R.month, leap: PMTEST.viz().year(2024).days }; });
    assert.deepStrictEqual(r, { min: 1400, days: 49, streak: 28, ex: 49, best: 91, bn: "Ven o voy", songs: [12, 9, 3], up: [54, 76], lo: 48, hi: 69, m: "2025-07", leap: 2 });
    await A.go("year"); await A.p.selectOption("#yr-y", "2025"); await A.p.waitForFunction(() => PMTEST.viz().YR.blob); assert.match(await A.T("vz-table"), /23 h 20 min49 days/); assert.match(await A.T("vz-table"), /Ven o voy9 takesbest 91/); assert.ok(await A.p.isHidden("#vz-cv")); assert.ok(await fits(A.p)); await A.p.waitForFunction(() => { const i = document.getElementById("yr-img"), q = i.getBoundingClientRect(); return i.naturalWidth === 1080 && q.width > 250 && Math.abs(q.height / q.width - i.naturalHeight / 1080) < 0.02; }, null, { timeout: 5000 }); /* seen on the page, not only saved */
    const [dl] = await Promise.all([A.p.waitForEvent("download"), A.p.click("#yr-save")]), f = await dl.path(), b = require("fs").readFileSync(f); assert.match(dl.suggestedFilename(), /my-year-in-music-2025.*\.png$/); assert.strictEqual(b.readUInt32BE(16), 1080); assert.doesNotMatch(await A.T("yr-msg"), /BandLab/); assert.ok(b.readUInt32BE(20) > 1100 && b.readUInt32BE(20) < 1500, "height " + b.readUInt32BE(20)); if (process.env.VIZDIR && w === 360) { require("fs").copyFileSync(f, process.env.VIZDIR + "/year.png"); await A.p.screenshot({ path: process.env.VIZDIR + "/viz-year.png" }); }
    await A.p.uncheck("#yr-names"); await A.p.waitForFunction(() => PMTEST.viz().YR.blob); assert.doesNotMatch(await A.T("vz-table"), /Ven o voy|long song/); await A.go("cal"); assert.ok(await A.p.isVisible("#vz-cv")); assert.ok(await A.p.isHidden("#yr-box")); await A.end();
  }
  const E = await open(); await E.go("year"); assert.match(await E.T("vz-read"), /Nothing yet/); await E.end(); const O = await open({ "pm.days": { [key(0)]: { sing: 9e4, good: 8e4, ex: [] } } }); await O.go("year"); await O.p.waitForFunction(() => PMTEST.viz().YR.blob); assert.match(await O.T("vz-table"), /2 min1 day$|2 min1 day[A-Z]/); await O.end();
});
