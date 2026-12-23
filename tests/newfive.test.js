/* Then and now, the riff and run trainer, show rehearsal, the speed check and easier-to-read. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve } = require("./helpers/server"), { makeSong, wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-n5-")), DAY = 864e5;
const song = (n, seed, dur) => { const f = path.join(tmp, n + ".wav"); fs.writeFileSync(f, wav([makeSong(seed, { dur, mono: true }).buf.getChannelData(0)], 44100)); return f; };
const one = song("Uno", 21, 15), two = song("Dos", 5, 15);
let live = null; test.afterEach(async () => { if (live) { const x = live; live = null; await x(); } });
const open = async (seed, o = {}) => {
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + (o.mic || one)] }), c = await b.newContext(Object.assign({ viewport: { width: 390, height: 844 } }, o.ctx || {})), p = await c.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message)); live = async () => { await b.close(); srv.close(); }; p.on("dialog", (d) => d.accept());
  await p.addInitScript((q) => { if (localStorage.getItem("seeded")) return; localStorage.setItem("seeded", "1"); Object.keys(q).forEach((k) => localStorage.setItem(k, JSON.stringify(q[k]))); }, seed || {}); await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(700);
  return { p, T: (id) => p.$eval("#" + id, (e) => e.textContent), end: async () => { live = null; await b.close(); srv.close(); assert.deepStrictEqual(errors, []); } };
};
const shot = async (p, n) => { if (process.env.VIZDIR) await p.screenshot({ path: process.env.VIZDIR + "/" + n + ".png" }); };
/* a sung run: notes joined by quick slides, a small wobble; off[i] = semitones wrong, null = note left out */
const sing = (m, d, off = {}, sr = 48000) => {
  const N = []; m.forEach((v, i) => { if (off[i] !== null) N.push([v + (off[i] || 0), d[i]]); }); const x = []; let ph = 0, prev = N[0][0];
  for (let i = 0; i < sr * 0.4; i++) x.push(0);
  N.forEach(([v, s], k) => { const n = Math.floor(s * sr); for (let i = 0; i < n; i++) { const g = Math.min(1, i / (sr * 0.035)), q = prev + (v - prev) * g + 0.12 * Math.sin(2 * Math.PI * 5.5 * i / sr), f = 440 * Math.pow(2, (q - 69) / 12); ph += 2 * Math.PI * f / sr; let y = 0; for (let h = 1; h <= 8; h++) y += Math.sin(h * ph) / h; const e = k === 0 ? Math.min(1, i / 900) : k === N.length - 1 ? Math.min(1, (n - i) / 1800) : 1; x.push(0.2 * y * e); } prev = v; });
  for (let i = 0; i < sr * 0.5; i++) x.push(0); return x;
};
test("riff trainer: every note of a sung run is checked, slow or fast, low or high", { skip }, async () => {
  const A = await open(), runs = [[0, 2, 4, 7, 9, 7, 4, 2, 0], [7, 9, 7, 4, 2, 4, 2, 0], [0, 3, 5, 6, 5, 3, 0]], bad = [];
  /* the sound is made inside the page: sending it there is slow */ await A.p.evaluate("window.SING = " + sing.toString());
  const go = (m, d, ...a) => A.p.evaluate(([m, d, a]) => { const c = PMTEST.n5(), P = c.rnrPitch(new Float32Array(a.length > 1 || Array.isArray(a[0]) ? SING(...a) : a[0]), 48000, Math.min(...m)); return c.rnrCheck(P, m, d); }, [m, d, a]);
  for (const root of [45, 57, 66]) for (const spd of [50, 100]) for (const r of runs) {
    const m = r.map((v) => v + root), d = r.map((v, i) => (i === r.length - 1 ? 0.45 : 0.15) * 100 / spd), k = (R) => R && R.N.map((q) => q.k[0]).join("");
    const all = "o".repeat(r.length), at = (i, c) => all.slice(0, i) + c + all.slice(i + 1), a = k(await go(m, d, m, d)), b = k(await go(m, d, m, d, { 3: -0.8 }));
    if (a !== all) bad.push([root, spd, "right", a]); /* the blues lick's 4th note is a half step from the next, so sung low it is that note: missed */ if (b !== at(3, r[3] - r[4] === 1 ? "s" : "l")) bad.push([root, spd, "low note", b]);
  }
  assert.deepStrictEqual(bad, []);
  /* a note left out, an octave down, and too slow */
  const m = runs[0].map((v) => v + 57), d = m.map((v, i) => i === 8 ? 0.45 : 0.15), R = await go(m, d, m, d, { 4: null }); assert.ok(R.N[4].k !== "ok"); assert.ok(R.N.filter((q) => q.k === "ok").length >= 7, JSON.stringify(R));
  assert.strictEqual((await go(m, d, m.map((v) => v - 12), d)).pct, 100); assert.ok((await go(m, d, m, d.map((v) => v * 2))).slow > 1.7);
  assert.strictEqual(await go(m, d, 48000), null);
  const nx = await A.p.evaluate(() => { const n = PMTEST.n5().rnrNext, g = (pct, slow) => ({ pct, slow: slow || 1 }); return [n(50, 0, g(85)), n(100, 0, g(90)), n(70, 0, g(50)), n(70, 1, g(50)), n(40, 1, g(0)), n(60, 1, g(90, 2))]; });
  assert.deepStrictEqual(nx.map((x) => x.spd), [60, 100, 70, 60, 40, 60]); assert.ok(nx[1].done && nx[3].down && nx[5].drag); await A.end();
});
test("riff trainer: plays, listens, marks the notes, and finds the song's own runs", { skip }, async () => {
  const m = [57, 59, 61, 59, 57], x = sing(m, [0.3, 0.3, 0.3, 0.3, 0.9]), mic = path.join(tmp, "run.wav"); fs.writeFileSync(mic, wav([Float32Array.from(x.concat(new Array(60000).fill(0)))], 48000));
  const A = await open({ "pm.range": null }, { mic }); await A.p.evaluate(() => { document.querySelector('[data-mode="exercise"]').click(); document.getElementById("rnr-box").open = true; }); await A.p.waitForSelector("#rnr-go");
  await A.p.selectOption("#rnr-root", "57"); assert.strictEqual(await A.p.$$eval("#rnr-notes > span", (e) => e.length), 5); await A.p.click("#rnr-go"); await A.p.waitForFunction(() => PMTEST.n5().RNR.tries >= 2, null, { timeout: 40000 });
  assert.match(await A.T("rnr-notes"), /✓|low|high|missed/); assert.match(await A.T("rnr-spd"), /Speed: \d+%/); await A.p.$eval("#rnr-box", (e) => e.scrollIntoView()); await shot(A.p, "n5-riff"); await A.p.click("#rnr-go"); assert.match(await A.T("rnr-msg"), /Stopped/);
  const n = await A.p.evaluate(() => PMTEST.n5().RNR.tries); await A.p.waitForTimeout(3200); assert.strictEqual(await A.p.evaluate(() => PMTEST.n5().RNR.tries), n, "stopped means stopped");
  /* a song with one fast run in the middle: it's in the list, with its notes */
  const f = path.join(tmp, "Corrida.wav"), rn = [69, 67, 64, 62, 64, 62, 57]; fs.writeFileSync(f, wav([Float32Array.from([...sing([57, 60, 62], [0.8, 0.8, 0.8]), ...sing(rn, [0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.6]), ...sing([60, 57], [0.9, 0.9])])], 48000));
  await A.p.evaluate(() => document.querySelector('[data-mode="song"]').click()); await A.p.setInputFiles("#song-file", f); await A.p.waitForFunction(() => PMTEST.n5().song.track, null, { timeout: 25000 }); await A.p.evaluate(() => { document.querySelector('[data-mode="exercise"]').click(); const b = document.getElementById("rnr-box"); b.open = false; }); await A.p.waitForTimeout(100); await A.p.evaluate(() => { document.getElementById("rnr-box").open = true; }); await A.p.waitForFunction(() => /Run at 0:0/.test(document.getElementById("rnr-sel").textContent));
  await A.p.selectOption("#rnr-sel", "s0"); const nt = await A.p.$$eval("#rnr-notes > span > span:first-child", (e) => e.map((x) => x.textContent)); assert.ok(nt.length >= 5 && nt.length <= 8, nt.join()); assert.strictEqual(nt[nt.length - 1], "A3"); await A.end();
});
test("then and now: takes are kept by themselves and the same song seconds are played from both", { skip }, async () => {
  const A = await open(); await A.p.evaluate(() => document.querySelector('[data-mode="song"]').click()); await A.p.setInputFiles("#song-file", one); await A.p.waitForFunction(() => PMTEST.n5().song.track, null, { timeout: 25000 });
  for (let i = 0; i < 2; i++) { await A.p.evaluate(() => document.getElementById("toggle").click()); await A.p.waitForTimeout(500); await A.p.evaluate(() => { PMTEST.n5().song.offset = 0; document.getElementById("song-play").click(); }); await A.p.waitForTimeout(14500); await A.p.evaluate(() => { document.getElementById("toggle").click(); if (PMTEST.n5().song.playing) document.getElementById("song-play").click(); }); let ok = false; for (let k = 0; k < 60 && !ok; k++) { ok = await A.p.evaluate((n) => PMTEST.n5().twnAll().then((L) => L.length === 1 && (n ? !!L[0].last : !!L[0].first)), i); if (!ok) await A.p.waitForTimeout(200); } assert.ok(ok, "take " + (i + 1) + " kept"); }
  const S = await A.p.evaluate(() => PMTEST.n5().twnAll().then((L) => [L[0].id, L[0].first.blob.size, L[0].last.d > L[0].first.d, L[0].first.map])); assert.strictEqual(S[0], "song:Uno"); assert.ok(S[1] > 20000 && S[2]); assert.ok(S[3].some((x) => x[1] - x[0] > 6), JSON.stringify(S[3]));
  await A.p.evaluate(() => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="voice"]').click(); }); await A.p.waitForSelector("#twn-both"); assert.match(await A.T("twn-list"), /Uno.*Score \d+ → \d+/); await A.p.$eval("#twn-list", (e) => e.scrollIntoView()); await shot(A.p, "n5-twn");
  const sel = await A.p.$eval("#twn-part", (e) => e.value.split("-").map(Number)); await A.p.click("#twn-both"); const got = []; for (let i = 0; i < 2; i++) { await A.p.waitForFunction((d) => PMTEST.n5().TWN.last && PMTEST.n5().TWN.last.d !== d, got[0] ? got[0].d : 0, { timeout: 40000 }); got.push(await A.p.evaluate(() => PMTEST.n5().TWN.last)); } assert.ok(got[0].d < got[1].d); assert.ok(got.every((g) => g.dur > 2 && g.dur <= sel[1] - sel[0] + 0.1));
  const L = await A.p.evaluate(() => { const C = PMTEST.n5(), P = []; for (let i = 0; i < 100; i++) P.push({ t: i * 100, s: i < 50 ? 10 + i / 10 : 40 + (i - 50) / 10 }); const M = C.twnMap(P); return [M, C.twnSpan(M, 41, 43), C.twnSpan(M, 0, 5)]; }); assert.deepStrictEqual(L[0], [[0, 4.9, 10], [5, 9.9, 40]]); assert.deepStrictEqual(L[1], { d: 2, at: 6 }); assert.strictEqual(L[2], null);
  await A.p.click('#twn-list button:has-text("Delete these recordings")'); await A.p.waitForFunction(() => /I'll keep your voice/.test(document.getElementById("twn-list").textContent)); await A.end();
});
test("show rehearsal: two songs without stopping, a report, and it can be ended early", { skip }, async () => {
  const A = await open(); await A.p.evaluate(() => document.querySelector('[data-mode="song"]').click()); for (const f of [one, two]) { await A.p.setInputFiles("#song-file", f); await A.p.waitForFunction((n) => PMTEST.n5().song.track && PMTEST.n5().song.gname === n, path.basename(f, ".wav"), { timeout: 25000 }); }
  await A.p.waitForTimeout(400); await A.p.evaluate(() => { document.getElementById("shw-box").open = true; }); for (const n of ["Uno", "Dos"]) { await A.p.waitForSelector("#shw-add"); await A.p.selectOption("#shw-add", { label: n }); await A.p.waitForFunction((q) => document.getElementById("shw-list").textContent.includes(q), n); }
  await A.p.click("#shw-go"); await A.p.waitForFunction(() => /Uno/.test((document.getElementById("shw-bar") || {}).textContent), null, { timeout: 20000 }); await A.p.waitForFunction(() => /🎤 Dos/.test((document.getElementById("shw-bar") || {}).textContent), null, { timeout: 45000 }); assert.ok(await A.p.evaluate(() => { const c = [...document.querySelectorAll(".trace-wrap canvas")][0].getBoundingClientRect(); return c.top < innerHeight * 0.6 && c.bottom > innerHeight * 0.4; }), "the chart is on the screen while you sing"); await shot(A.p, "n5-show-on"); await A.p.waitForFunction(() => !PMTEST.n5().SHW.on, null, { timeout: 45000 });
  const r = await A.p.evaluate(() => PMTEST.n5().SHW.res); assert.deepStrictEqual(r.map((x) => x.n), ["Uno", "Dos"]); assert.ok(r.every((x) => x.s != null), JSON.stringify(r)); assert.match(await A.T("shw-rep"), /Your show: \d+ out of 100/); assert.strictEqual(await A.p.$("#shw-bar"), null); await A.p.$eval("#shw-rep", (e) => e.scrollIntoView({ block: "center" })); await shot(A.p, "n5-show");
  assert.strictEqual(await A.p.evaluate(() => JSON.parse(localStorage.getItem("pm.shows")).length), 1); assert.strictEqual(await A.p.evaluate(() => { const H = JSON.parse(localStorage.getItem("pm-score2")); return H["song:Uno"].length + H["song:Dos"].length; }), 2);
  await A.p.click("#shw-go"); await A.p.waitForFunction(() => /🎤 Uno/.test((document.getElementById("shw-bar") || {}).textContent), null, { timeout: 20000 }); await A.p.click('#shw-bar button:has-text("End the show")'); assert.strictEqual(await A.p.evaluate(() => PMTEST.n5().SHW.on || PMTEST.n5().song.playing), false); await A.end();
});
test("show report: where you tired, which song drifted, and a kinder order", { skip }, async () => {
  const s = (n, s, u, hi, l, h) => ({ n, id: n, s, u, l, p: { pitch: s }, g: [80, 78], h: h || [500, 400], load: { hi, sec: 120, dens: 0.6 } }), L = [s("Alta", 82, 80, 74, 0), s("Baja", 84, 82, 60, -1), s("Media", 80, 80, 66, -2), s("Larga", 66, 82, 68, -14, [500, 250]), s("Fin", 68, 84, 64, -10, [500, 260])];
  const A = await open(), r = await A.p.evaluate((L) => { const C = PMTEST.n5(), O = C.shwOrder(L); return [C.shwReport(L), O.L.map((x) => x.n), C.shwReport(L.slice(0, 3)), C.shwOrder(L.slice(0, 2)), C.shwReport([]).L.length]; }, L), t = r[0].L.join("\n");
  assert.strictEqual(r[0].at, "Larga"); assert.match(t, /tire around song 4, “Larga”/); assert.match(t, /High notes went from 80%/); assert.match(t, /lower in the second half/); assert.match(t, /“Larga” drifted off pitch, mostly flat by 14¢/); assert.match(r[2].L[0], /held up/); { const q = await A.p.evaluate((L) => PMTEST.n5().shwReport(L), L.map((x) => ({ ...x, u: null }))); assert.strictEqual(q.at, null, "no usual scores: no claim about a tired voice"); assert.match(q.L[0], /or just harder songs/); }
  assert.strictEqual(r[1][1], "Alta", "hardest second"); assert.deepStrictEqual([...r[1]].sort(), L.map((x) => x.n).sort()); assert.strictEqual(r[3], null); assert.strictEqual(r[4], 0); await A.end();
});
test("speed check gives a verdict and puts everything back; bigger text and contrast stay after a reload", { skip }, async () => {
  const A = await open({}, { ctx: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, screen: { width: 390, height: 844 } } }); await A.p.click("#menu-btn"); await A.p.evaluate(() => { document.getElementById("ds-speed").open = true; }); await A.p.click("#spk-go"); await A.p.waitForFunction(() => /pictures a second/.test(document.getElementById("spk-out").textContent), null, { timeout: 25000 });
  assert.match(await A.T("spk-out"), /(Runs great|Good enough|struggling).*Finding a note: [\d.]+ ms.*opened in [\d.]+ s/); assert.ok(await A.p.isVisible("#spk-out")); await shot(A.p, "n5-speed");
  const J = await A.p.evaluate(() => { const j = PMTEST.n5().spkJudge; return [j({ sharp: 58, soft: 60, yin: 2 }), j({ sharp: 24, soft: 50, yin: 3 }), j({ sharp: 12, soft: 14, yin: 3 }), j({ sharp: 60, soft: 60, yin: 30 })].map((x) => x.v + x.lv); }); assert.deepStrictEqual(J, ["great0", "great2", "slow2", "slow0"]);
  await A.p.selectOption("#txt-size", "1.3"); await A.p.check("#txt-hc"); await A.p.waitForTimeout(500); const v = () => A.p.evaluate(() => [window.innerWidth, document.documentElement.classList.contains("hc"), document.documentElement.scrollWidth <= window.innerWidth + 1]); assert.deepStrictEqual(await v(), [300, true, true]); await shot(A.p, "n5-big");
  await A.p.reload(); await A.p.waitForTimeout(700); assert.deepStrictEqual(await v(), [300, true, true]); await shot(A.p, "n5-big2"); await A.p.evaluate(() => { const s = document.getElementById("txt-size"); s.value = "1"; s.dispatchEvent(new Event("change")); }); await A.p.waitForTimeout(500); assert.strictEqual((await v())[0], 390); await A.end();
});
