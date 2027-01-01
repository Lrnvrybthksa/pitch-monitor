/* The dashboard: days, weeks, months and years add up; each note is kept day by day; the bars; and the coach's summary stays on the page. */
const test = require("node:test");
const assert = require("node:assert");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");
const shotDir = process.env.SHOT;
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(seed, o = {}) {
  const srv = await serve(), br = await chromium.launch(); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shotDir ? 2 : 1, ...o }), errs = []; p.setDefaultTimeout(15000); p.on("pageerror", (e) => errs.push(e.message));
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); if (seed) await p.addInitScript("if (!localStorage.getItem('seeded')) { localStorage.setItem('seeded', 1); (" + seed + ")(); }"); await p.goto(srv.url + "?test&nosw");
  return { p, errs, dash: () => p.evaluate(() => PMTEST.pw().dsOpen()), shot: async (n, sel, w, h) => { if (!shotDir) return; const v = p.viewportSize(); await p.setViewportSize({ width: w || v.width, height: h || 2600 }); await p.waitForTimeout(300); await (await p.$(sel)).screenshot({ path: shotDir + n + ".png" }); await p.setViewportSize(v); await p.waitForTimeout(250); } };
}
/* 420 days of practice, slowly better: scores from 55 up, timing improving fastest; the last 28 days 10 minutes a day, 80% on pitch */
const history = () => {
  const K = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"), n = new Date(), D = {}, H = [], N = {};
  for (let i = 0; i < 420; i++) { const d = new Date(n.getFullYear(), n.getMonth(), n.getDate() - i, 0, 5), up = (420 - i) / 420; if (i >= 28 && i % 3 === 1) continue; const s = i < 28 ? 600000 : 300000; D[K(d)] = { sing: s, good: s * (i < 28 ? 0.8 : 0.5 + 0.2 * up), ex: [] }; N[K(d)] = { 64: [20000, i < 28 ? 14000 : 8000], 69: [20000, 6000], 60: [20000, 18000] };
    if (i % 4 === 0) H.push({ d: +d, s: Math.round(55 + 28 * up), p: { pitch: Math.round(60 + 20 * up), notes: Math.round(62 + 18 * up), timing: i < 28 ? 85 : 70, steady: 74 } }); }
  localStorage.setItem("pm.days", JSON.stringify(D)); localStorage.setItem("pm-score2", JSON.stringify({ "song:My Song": H.reverse() })); localStorage.setItem("pm.notes", JSON.stringify(N));
  localStorage.setItem("pm.cards", JSON.stringify({ s1: { id: "s1", n: "My Song", o: "o|1", b: "", at: Date.now(), c: [{ id: "a|1", n: "Cover 1", d: Date.now() - 60 * 864e5, s: 61, p: { pitch: 60, notes: 60, timing: 65, steady: 70 } }, { id: "z|1", n: "Ana", by: "Ana", d: Date.now() - 864e5, s: 97, p: {} }, { id: "b|1", n: "Cover 2", d: Date.now() - 5 * 864e5, s: 78, p: { pitch: 80, notes: 78, timing: 85, steady: 74 } }] } }));
};

test("days, weeks, months and years add up, and only my own singing counts", async () => {
  const { p, errs, dash, shot } = await open(history); await dash(); await p.waitForSelector("#dsh-ch svg"); assert.ok(await p.isVisible("#cot-dash"));
  const D = await p.evaluate(() => { const { N, O } = PMTEST.pw().DSH.D; return { days: N.days, sing: N.sing, pitch: N.pitch, was: O.pitch, cover: N.cover, n: N.n.cover, tm: [O.p.timing, N.p.timing] }; });
  assert.deepStrictEqual([D.days, D.sing, D.pitch, D.cover, D.n], [28, 28 * 600000, 80, 78, 1], "Ana's 97 isn't in it"); assert.ok(D.was < 75); assert.ok(D.tm[0] <= 71 && D.tm[1] >= 84);
  const t = await p.textContent("#cot-dash"); assert.match(t, /Timing went up the most: \d+ → 85/); assert.match(t, /E4 is getting better: 40% → 70%/); assert.match(t, /of 28 · 4 h 40 min/);
  assert.strictEqual(await p.locator(".ds-sk").count(), 4); assert.deepStrictEqual(await p.$$eval(".ds-nt", (L) => L.map((e) => e.textContent)), ["A430%", "E470%"]); assert.match(await p.textContent(".ds-cv"), /My Song78/);
  /* each view: the steps don't overlap, have no holes, and hold everything there is */
  for (const [z, n] of [["d", 14], ["w", 12], ["m", 12], ["y", null]]) { await p.click('[data-ds="' + z + '"]'); const r = await p.evaluate(() => { const T = PMTEST.pw(), B = T.DSH.D.B, W = T.dsWin(T.DSH.z, Date.now()); return { n: B.length, ok: B.every((o, i) => !i || o.a === B[i - 1].b), now: B[B.length - 1].a <= Date.now() && B[B.length - 1].b > Date.now(), sum: B.reduce((a, o) => a + o.days, 0), all: T.dsAll().D.length, w: W[0][0] >= W[1][1] }; }); if (n) assert.strictEqual(r.n, n); else { assert.ok(r.n >= 2); assert.strictEqual(r.sum, r.all, "years hold every day"); } assert.ok(r.ok && r.now && r.w, z); }
  /* each chart, read by tapping and with the keys */
  await p.click('[data-ds="m"]'); for (const m of ["time", "pitch", "cover", "score"]) { await p.click('[data-ds="' + m + '"]'); assert.ok((await p.textContent("#dsh-read")).length > 8); await shot("chart-" + m, "#dsh-ch"); }
  const a = await p.textContent("#dsh-read"); await p.focus("#dsh-ch svg"); await p.keyboard.press("ArrowLeft"); assert.notStrictEqual(await p.textContent("#dsh-read"), a); assert.match(await p.textContent("#dsh-read"), /average \d+, best \d+, \d+ takes/); await p.click('#dsh-ch rect[data-i="3"]'); assert.strictEqual(await p.evaluate(() => PMTEST.pw().DSH.sel), 3);
  await p.click('[data-ds="w"]'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot("dash", "#cot-dash"); await shot("dash-tab", "#cot-dash", 890, 1900);
  /* on a tablet the chart uses the room there is */
  await p.setViewportSize({ width: 890, height: 534 }); await p.waitForFunction(() => { const c = document.getElementById("dsh-ch"); return c.clientWidth > 450 && Math.abs(c.firstChild.getBoundingClientRect().width - c.clientWidth) < 3; }); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForFunction(() => document.getElementById("dsh-ch").firstChild.getBoundingClientRect().width < 370);
  /* what I picked is remembered, and Progress has a way in */
  await p.reload(); await dash(); assert.strictEqual(await p.getAttribute('[data-ds="w"]', "aria-pressed"), "true"); await p.click("#menu-btn"); await p.click("#prog > summary"); await p.click("#pg-dash"); assert.ok(await p.isVisible("#cot-dash")); assert.ok(await p.isHidden("#drawer")); assert.deepStrictEqual(errs, []);
});

test("a new singer sees what to do, not empty charts or errors", async () => {
  const { p, errs, dash } = await open(); await dash(); const t = await p.textContent("#cot-dash"); assert.match(t, /Nothing sung in this stretch yet/); assert.match(t, /Compare a cover with its original/); for (const z of ["d", "m", "y", "time", "cover"]) await p.click('[data-ds="' + z + '"]'); assert.ok(!/NaN|undefined|Infinity/.test(await p.innerHTML("#cot-dash"))); assert.deepStrictEqual(errs, []);
});

test("notes are kept day by day, and yesterday's go to the history", async () => {
  const { p, errs } = await open(); const r = await p.evaluate(() => { const T = PMTEST.pw(), L = T.NLOG, y = new Date(); y.setDate(y.getDate() - 1); const k = y.getFullYear() + "-" + String(y.getMonth() + 1).padStart(2, "0") + "-" + String(y.getDate()).padStart(2, "0"); L.t = { k, n: { 60: [7000, 3500] } }; L.w = 0; for (let i = 0; i < 400; i++) T.nlAdd(62, i % 4 !== 0, 33.3); const t0 = new Date(y.getFullYear(), y.getMonth(), y.getDate()).getTime(); return { old: L.d[k], today: JSON.parse(localStorage.getItem("pm.noteday")).n, sum: T.nlSum(t0, Date.now()), only: Object.keys(T.nlSum(t0, t0 + 1000)) }; });
  assert.deepStrictEqual(r.old, { 60: [7000, 3500] }); assert.ok(Math.abs(r.today[62][0] - 10000) < 40 && Math.abs(r.today[62][1] / r.today[62][0] - 0.75) < 0.01); assert.ok(r.sum[62][0] > 13000); assert.deepStrictEqual(r.only, ["60"]); assert.deepStrictEqual(errs, []);
});

test("the coach's summary stays on the page after the pop-up is gone", async () => {
  const { p, errs, shot } = await open(); await p.evaluate(() => document.querySelector('button[data-mode="song"]').click()); assert.ok(await p.isHidden("#co-last"));
  await p.evaluate(() => { const T = PMTEST.pw(), D = { k: "song", sg: "My Song", title: "Debrief · My Song · 74% on pitch", good: "Nice work: 0:20–0:30 was your best part (92%).", fix: "One thing to try: 1:10–1:20 was 48% on pitch.", next: "Try this: your misses were mostly on big jumps up.", bars: [["Big jumps up", 3, 8], ["Quick notes", 9, 14]], act: { label: "▶ Practice: Interval ladder", ex: "Interval ladder", from: 1 }, act2: { label: "🔁 Loop 1:10–1:20 slower", loop: [70, 80] } }; T.coKeep(D); T.coShow(D); });
  assert.ok(await p.isVisible("#co-card")); assert.strictEqual(await p.locator("#co-card .lvb").count(), 2); await shot("pop", "#co-card", 390, 844); await p.click('#co-card button:has-text("✕")'); assert.strictEqual(await p.locator("#co-card").count(), 0);
  const t = await p.textContent("#co-last"); assert.match(t, /What .+ said/); assert.match(t, /74% on pitch/); assert.match(t, /3 of 8/); assert.ok(await p.isVisible("#co-last .lvb >> nth=0")); assert.strictEqual(await p.locator('#co-last button:has-text("Loop")').count(), 0, "that song isn't open"); await shot("last", "#co-last");
  await p.evaluate(() => document.querySelector('button[data-mode="ear"]').click()); await p.waitForFunction(() => document.getElementById("co-last").hidden); await p.reload(); await p.evaluate(() => document.querySelector('button[data-mode="song"]').click()); await p.waitForFunction(() => !document.getElementById("co-last").hidden); assert.match(await p.textContent("#co-last"), /48% on pitch/);
  await p.click('#co-last button:has-text("Read my earlier summaries")'); await p.waitForFunction(() => !document.getElementById("cot-over").hidden); assert.match(await p.textContent("#co-dbs"), /My Song/); assert.deepStrictEqual(errs, []);
});
