/* Finished songs: pasting a list, adding, editing, finishing from the app, backups. */
const test = require("node:test"), assert = require("node:assert"), { serve } = require("./helpers/server");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
test("finished songs", { skip: chromium ? false : "Playwright not installed" }, async (t) => {
  const srv = await serve(), browser = await chromium.launch(), p = await browser.newPage({ viewport: { width: 390, height: 850 } }), errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  const open = (k) => p.evaluate((k) => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="' + k + '"]').click(); }, k), count = () => p.$eval("#fin-top", (e) => e.textContent), ok = () => p.click("#me-move");
  try {
    await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(700);
    await t.test("reads pasted lists the way people write them", async () => {
      const r = await p.evaluate(() => PMTEST.fin().finParse("1. Song One - Artist A - 2024\n- Song Two – Artist B\n\n99 Balloons\n✅ Canción Tres | Artista | 5/1/2023\n[x] Song-Four (2022)\nSong Five - https://example.com/a?b=1\n1979\nSong Six - Band - Live").map((x) => [x.n, x.by, x.d, x.u]));
      assert.deepStrictEqual(r, [["Song One", "Artist A", "2024", ""], ["Song Two", "Artist B", "", ""], ["99 Balloons", "", "", ""], ["Canción Tres", "Artista", "2023-05-01", ""], ["Song-Four", "", "2022", ""], ["Song Five", "", "", "https://example.com/a?b=1"], ["1979", "", "", ""], ["Song Six", "Band - Live", "", ""]]);
      assert.deepStrictEqual(await p.evaluate(() => ["2024-02-30", "13/1/2024", "2999", "soon"].map(PMTEST.fin().finDate)), [null, null, null, null]);
    });
    await t.test("30 covers at once, no doubles, newest year first", async () => {
      await open("fin"); assert.match(await count(), /0/); await p.fill("#fin-many", Array.from({ length: 30 }, (_, i) => "Cover " + (i + 1) + " - Artist" + (i < 20 ? " - " + (2022 + (i % 3)) : "")).join("\n") + "\ncover 1 - artist"); await p.click("#fin-manyb"); assert.match(await p.$eval("#me-pop", (e) => e.textContent), /30 finished songs.*Added 30\. Skipped 1/); await ok(); assert.match(await count(), /30/);
      assert.deepStrictEqual(await p.evaluate(() => PMTEST.fin().finGroups(PMTEST.fin().CO.fin).map((g) => g.y + ":" + g.L.length)), ["2024:6", "2023:7", "2022:7", ":10"]); assert.strictEqual((await p.$$(".fin-row")).length, 30); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "fin.png", fullPage: true });
      await p.fill("#fin-q", "cover 30"); assert.strictEqual((await p.$$(".fin-row")).length, 1); await p.fill("#fin-q", ""); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    });
    await t.test("add one, edit it, remove it", async () => {
      await p.fill("#fin-n", "Mi Canción"); await p.fill("#fin-u", "javascript:alert(1)"); await p.click("#fin-add"); assert.match(await p.$eval("#me-pop", (e) => e.textContent), /31 finished songs/); await ok(); assert.strictEqual(await p.evaluate(() => PMTEST.fin().CO.fin[30].u), ""); await p.fill("#fin-q", "cancion"); await p.click('.fin-row button:has-text("Edit")'); await p.fill("#fin-e-d", "someday"); await p.click("#fin-save"); assert.ok(await p.$("#fin-save")); await p.fill("#fin-e-d", "2021"); await p.fill("#fin-e-by", "Me"); await p.click("#fin-save"); await p.reload(); await p.waitForTimeout(700); await open("fin"); assert.deepStrictEqual(await p.evaluate(() => { const f = PMTEST.fin().CO.fin[30]; return [f.n, f.by, f.d]; }), ["Mi Canción", "Me", "2021"]);
      await p.fill("#fin-q", "cancion"); await p.click('.fin-row button:has-text("Edit")'); await p.click('button:has-text("Remove from list")'); assert.match(await count(), /30/);
    });
    await t.test("finished from the app counts once, and shows in Overview and the report", async () => {
      const r = await p.evaluate(() => { const F = PMTEST.fin(); F.finDone("k1", "New One"); F.finDone("k1", "New One"); return [F.CO.fin.length, F.clText()]; }); assert.strictEqual(r[0], 31); assert.match(r[1], /Finished songs: 31\. Last added: New One/); await ok(); await open("over"); assert.match(await p.$eval("#fin-over", (e) => e.textContent), /31 finished songs/);
    });
    await t.test("a guess for older songs: old names are inside it, new songs go on top", async () => {
      await open("fin"); await p.fill("#fin-b", "40"); await p.click("#fin-bs"); const r = await p.evaluate(() => { const C = PMTEST.fin(), T = C.finTot, B = { n: 30, d: "2026-05-01" }, f = (d) => ({ d }); return [C.finTot(), C.finNum(), T({ fin: [], finb: B }), T({ fin: [f(""), f("2020"), f("2026-04-30")], finb: B }), T({ fin: [f("2020"), f("2026-05-01"), f("2026-06-01")], finb: B }), T({ fin: Array(35).fill(f("2020")), finb: B }), T({ fin: [f("")] })]; }); assert.strictEqual(r[0], 41); assert.strictEqual(r[1], "about 41"); assert.deepStrictEqual(r.slice(2), [30, 30, 32, 35, 1]); assert.match(await count(), /about 41/);
    });
    await t.test("the coach adds a song by itself, once, and 'Not done yet' sticks", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.fin(), n = () => C.CO.fin.length, was = n(), sc = (v) => ({ d: Date.now(), s: [[0, 10, v], [10, 20, v]] }), put = (k, h) => { const A = JSON.parse(localStorage.getItem("pm-songmap") || "{}"); A[k] = { secs: [{ a: 0, b: 10, name: "A" }, { a: 10, b: 20, name: "B" }], hist: h, at: Date.now() }; localStorage.setItem("pm-songmap", JSON.stringify(A)); C.CO.sg[k] = { n: "Song " + k, hi: 60, lo: 50, at: 1 }; }, o = []; const go = () => { C.finAuto(); o.push(n() - was); }; put("z1", [sc(80), sc(80)]); go(); put("z1", [sc(60), sc(60), sc(60)]); go(); put("z1", [sc(80), sc(80), sc(80)]); go(); o.push(document.getElementById("me-pop").textContent); go(); put("z2", [sc(90), sc(90), sc(90)]); go(); document.getElementById("fin-undo").click(); o.push(n() - was); go(); return o; });
      assert.deepStrictEqual(r.filter((x) => typeof x === "number"), [0, 0, 1, 1, 2, 1, 1]); assert.match(r[3], /Finished: Song z1.*Finished list.*about 42/);
    });
    await t.test("backups join lists; newer edits win; removed songs stay removed", async () => {
      const r = await p.evaluate(() => { const f = (id, n, up) => ({ id, n, by: "", d: "", u: "", at: 1, up }), F = PMTEST.fin(), A = { fin: [f("a", "A new", 5), f("b", "B", 1)], finx: { c: 1 }, p: {} }, B = { fin: [f("a", "A old", 2), f("c", "C", 1), f("d", "D", 1)], eh: [{ d: 1, n: "x", s: 5 }], p: {} }; const M = JSON.parse(F.bkMix("pm.coach", JSON.stringify(A), JSON.stringify(B))); return M.fin.map((x) => x.n).sort(); }); assert.deepStrictEqual(r, ["A new", "B", "D"]);
    });
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
