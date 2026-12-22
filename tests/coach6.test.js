/* Hold celebrations, words under notes, file folders, camera check, train it higher, show day, new songs and grooves. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve } = require("./helpers/server"), { makeSong, wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-c6-")), file = path.join(tmp, "my song.wav");
fs.writeFileSync(file, wav([makeSong(21, { dur: 16, mono: true }).buf.getChannelData(0)], 44100));
test("coach, part 6", { skip }, async (t) => {
  const srv = await serve(), browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  const sk = (k) => p.evaluate((k) => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="skills"]').click(); document.querySelector('[data-sk="' + k + '"]').click(); }, k);
  const shot = async (n) => { if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + n + ".png" }); };
  try {
    await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(800);
    await t.test("holds: tiers at 1, 2, 5 seconds; vibrato and short gaps are fine; a new note starts over", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co6(), H = C.HOLD, o = []; C.prefs.holdFx = true; let k = 0; const go = (s, f, ref) => { for (let i = 0; i < s * 50; i++) { const m = f(k++ * 0.02); C.setSm(m); C.holdTick(20, true, ref, ref == null || Math.abs(m - ref) < 0.35); } }; const off = (ms) => { for (let i = 0; i < ms / 20; i++) C.holdTick(20, false, null, false); };
        go(1.1, () => 60); o.push(H.tier); off(140); go(1, () => 60.1); o.push(H.tier); off(400); o.push(H.tier, H.t); go(5.2, (t) => 62 + 0.5 * Math.sin(t * 34), 62); o.push(H.tier); go(0.6, () => 65); o.push(H.tier); off(500); go(3, () => 60.6, 60); o.push(H.tier); off(500); C.prefs.holdFx = false; go(2, () => 60); o.push(H.t); C.prefs.holdFx = true; return o; });
      assert.deepStrictEqual(r, [1, 2, 0, 0, 3, 0, 0, 0]);
    });
    await t.test("train it higher: goes up, rests, and comes back down before the show", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co6(), d = (n) => new Date(2027, 0, n).getTime(); return [C.hiPlan(d(1), d(11), 2), C.hiPlan(d(1), d(3), 2), C.hiToday({ start: "2027-01-01", show: "2027-01-11", max: 2 }, d(7) + 5e7).up, C.hiToday({ start: "2027-01-01", show: "2027-01-11", max: 2 }, d(13))]; });
      assert.deepStrictEqual(r, [[0, 0, 1, 0, 1, 2, 2, 0, 0, 0, 0], [0, 0, 0], 2, null]);
    });
    await t.test("today's plan: the button moves on when one is done, tomorrow is different, and mastered ones step aside", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co6(), CO = C.CO, eh = CO.eh, o = {}; CO.eh = []; CO.tp = null; const miss = Object.values(C.CO_POOL).flat().filter((n) => C.coEx(n) < 0);
        const L = C.coPlan().map((x) => x.n); o.same = C.coPlan().map((x) => x.n).join() === L.join(); const seen = []; for (let i = 0; i < 6; i++) { const n = C.coPlanNext().n; seen.push(n); CO.eh.push({ d: Date.now(), n, g: "x", s: 75 }); } o.n = L.length; o.first = seen.slice(0, 3).join() === L.join(); o.uniq = new Set(seen).size;
        const old = CO.eh; const days = []; for (let k = 3; k > 0; k--) { CO.eh = old.map((e) => ({ ...e, d: e.d - 864e5 * k })); CO.tp = null; } CO.eh = old.map((e) => ({ ...e, d: e.d - 864e5 })); CO.tp = null; o.next = C.coPlan().map((x) => x.n).filter((n) => L.includes(n)).length;
        CO.eh = C.CO_POOL.warm.slice(1).map((n) => ({ d: Date.now() - 864e5 * 9, n, g: "x", s: 60 })).concat([1, 2, 3].map(() => ({ d: Date.now() - 864e5 * 9, n: C.CO_POOL.warm[0], g: "x", s: 95 }))); o.easy = C.coNext(C.CO_POOL.warm, {}, "d") !== C.CO_POOL.warm[0]; CO.eh = eh; CO.tp = null; return [miss, o]; });
      assert.deepStrictEqual(r, [[], { same: true, n: 3, first: true, uniq: 6, next: 0, easy: true }]);
    });
    await t.test("camera numbers: raised shoulders, chin up on high notes, breaths", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co6(), mk = (sh, ch, sc) => { const L = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 })), S = sc || 1, P = (i, x, y) => { L[i] = { x: 0.5 + x * S, y: 0.5 + y * S, visibility: 1 }; }; P(0, 0, -0.13 - ch); P(7, 0.05, -0.14); P(8, -0.05, -0.14); P(11, 0.15, 0.05 - sh); P(12, -0.15, 0.05 - sh); return L; };
        const B = C.camMeasure(mk(0, 0), 1), F = (a) => Object.entries(C.camFlags(C.camMeasure(a, 1), B)).filter((x) => x[1]).map((x) => x[0]).join(); const T = C.camNew(), none = {}, up = { up: true }, sh = { sh: true };
        for (let b = 0; b < 5; b++) { for (let i = 0; i < 20; i++) C.camAdd(T, i > 13 ? up : none, 160, true, i > 13 ? 67 : 58); for (let i = 0; i < 4; i++) C.camAdd(T, sh, 160, false, 0); } const S = C.camSum(T); return [F(mk(0, 0, 0.6)), F(mk(0.04, 0)), F(mk(0, 0.04)), S.up, S.sh, S.br, S.fix]; });
      assert.deepStrictEqual(r.slice(0, 6), ["", "sh", "up", 30, 0, 100]); assert.match(r[6][0], /higher notes/); assert.match(r[6][1], /when you breathe in/);
    });
    await t.test("words spread over the notes of their line", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co6(), n = [0, 0.5, 1, 1.5, 2, 5, 5.5, 6].map((t, i) => ({ t0: t, t1: t + 0.4, m: 60 + i })); return [C.lyPlace([{ t: 0, text: "la ventana azul" }, { t: 5, text: "uno dos tres cuatro cinco" }, { t: null, text: "x" }], n).map((q) => [q.t, q.w]), ["ventana", "corazón", "time", "blue", "table"].map(C.sylCount)]; });
      assert.deepStrictEqual(r[0].slice(0, 3), [[0, "la"], [0.5, "ventana"], [1.5, "azul"]]); assert.strictEqual(r[0].map((x) => x[1]).join(" "), "la ventana azul uno dos tres cuatro cinco"); assert.ok(r[0].every((x, i) => !i || x[0] > r[0][i - 1][0])); assert.deepStrictEqual(r[1], [3, 3, 1, 1, 2]);
    });
    await t.test("every groove family has bass lines, new songs' chords read well, new eras are listed", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co6(), have = {}; C.BLINES.forEach((b) => { have[b[1]] = 1; }); const no = [...new Set(C.STYLES.filter((s) => s.b && !have[C.BL_OWN[C.FAM_OF[s.group]] || C.BL_FAM[C.FAM_OF[s.group]]]).map((s) => s.group))], ids = C.STYLES.map((s) => s.id), bad = []; ["lo-hd", "ma-bl", "ma-of", "ma-ly", "ma-io", "ma-vr", "ma-ju", "jg-af", "jg-am"].forEach((id) => { const M = C.SONGMAPS.find((x) => x.id === id); if (!M) return bad.push(id); M.secs.forEach((s) => { const n = s[1].split(/\s+/).length, q = C.parseChords(s[1]); if (q.chords.length !== n || q.bad && q.bad.length) bad.push(id + " " + s[1]); }); }); return [no, new Set(ids).size === ids.length, bad, C.GROUP_ORDER.filter((g) => /^Juan Gabriel.*(1986|1994|2000 and)/.test(g)).length, new Set(C.BLINES.map((b) => b[0])).size === C.BLINES.length]; });
      assert.deepStrictEqual(r, [[], true, [], 3, true]);
    });
    await t.test("show day: ticks stay, log saves, walk-on runs and stops", async () => {
      await sk("show"); await p.click("#sk-body label:has-text('Slept enough')"); await p.fill("#sf-who", "my mom, kitchen"); await p.click("#sf-add"); assert.match(await p.$eval("#sk-body", (e) => e.textContent), /1 time.*my mom/); assert.ok(await p.isChecked("#sk-body label:has-text('Slept enough') input"));
      await p.click("#sk-walk"); await p.waitForSelector("#rtn-full"); await p.click('#rtn-full button:has-text("Next")'); assert.match(await p.$eval("#rtn-full", (e) => e.textContent), /Breathe in/); await shot("walk"); await p.click('#rtn-full button:has-text("Stop")'); assert.strictEqual(await p.$("#rtn-full"), null);
      for (const k of ["cam", "sick", "higher"]) { await sk(k); assert.ok((await p.$eval("#sk-body", (e) => e.textContent)).length > 60); }
    });
    await t.test("a song: folder, higher key, words on the chart", async () => {
      await p.$eval('[data-mode="song"]', (e) => e.click()); await p.setInputFiles("#song-file", file); await p.waitForFunction(() => PMTEST.co6().song.track, null, { timeout: 60000 }); await p.waitForTimeout(900);
      await p.click('#rc-song button:has-text("Organize")'); await p.selectOption("#rc-song .rc-fsel", "+"); await p.fill("#rc-song .rc-fnew", "Algo de mí"); await p.keyboard.press("Enter"); await p.waitForTimeout(300); await p.click("#rc-song .rc-done"); await p.waitForTimeout(300);
      assert.match(await p.$eval("#rc-song .rc-fold", (e) => e.textContent), /All📁 Algo de mí/); assert.strictEqual(await p.evaluate(async () => (await PMTEST.co6().fdbAll("recent"))[0].folder), "Algo de mí"); await p.click('#rc-song .rc-fold button:has-text("Algo")'); await p.waitForTimeout(200); await shot("folder");
      await p.evaluate(() => { const T = document.getElementById("ly-text"); T.value = "one two three four\nfive six seven\neight nine ten"; T.dispatchEvent(new Event("input")); document.getElementById("ly-auto").click(); const w = document.getElementById("ly-words"); w.click(); }); await p.$eval("#song-play", (e) => e.click()); await p.waitForTimeout(2500); await p.$eval("#trace", (e) => e.scrollIntoView({ block: "center" })).catch(() => {}); await shot("words"); await p.$eval("#song-play", (e) => e.click());
      await sk("higher"); await p.click("#hi-go"); await p.waitForSelector("#hi-set"); await shot("higher"); await p.evaluate(() => { const H = PMTEST.co6().CO.hi2, d = new Date(); d.setDate(d.getDate() - 5); H.start = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }); await sk("higher"); await p.click("#hi-set"); await p.waitForFunction(() => PMTEST.co6().song.shift > 0, null, { timeout: 30000 });
    });
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
