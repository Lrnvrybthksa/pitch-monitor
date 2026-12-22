/* Coach, part 4: homework, exercises written by the Claude coach, questions, how it felt, ask about a spot. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve } = require("./helpers/server"), { makeSong, wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-c4-")), file = path.join(tmp, "my song.wav");
fs.writeFileSync(file, wav([makeSong(21, { dur: 24, mono: true }).buf.getChannelData(0)], 44100));
test("coach, part 4", { skip }, async (t) => {
  const srv = await serve(), browser = await chromium.launch(), ctx = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 430, height: 900 } });
  await ctx.route("https://claude.ai/**", (r) => r.fulfill({ contentType: "text/html", body: "coach" }));
  const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept());
  const tab = (k) => p.evaluate((k) => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="' + k + '"]').click(); }, k);
  const send = async (sel) => { const [n] = await Promise.all([ctx.waitForEvent("page"), p.click(sel)]); await n.waitForLoadState(); await n.close(); await p.bringToFront(); return p.evaluate(() => navigator.clipboard.readText()); };
  const shot = async (n, sel) => { if (process.env.SHOT) { await p.$eval(sel, (e) => e.scrollIntoView({ block: "start" })); await p.screenshot({ path: process.env.SHOT + n + ".png" }); } };
  try {
    await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(500);
    const by = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 3); return PMTEST.co3().dKey(d); }), today = await p.evaluate(() => PMTEST.co3().dKey(new Date()));
    const reply = `Nice work!\n\`\`\`\nPLAN\nDAY ${today} | 19:00 | Low notes\n- Low bounce | 4 min | start A3 | wakes up A3\n- Short high holds | 3 min\nFOCUS: Hum first.\nHOMEWORK: A3 | 75% | by ${by}\nHOMEWORK: Low bounce | 80% | by ${by}\n**HOMEWORK:** Hiss timer | 20 s | by ${by}\nHOMEWORK: Practice | 4 days | by ${by}\nHOMEWORK: Drink water before singing | by ${by}\nEXERCISE: Low bounce | steps 0 4 0 −1 0 | hold 0.5 | start A3 | Say mum, stay light\nEXERCISE: Broken one | steps 0 99\nASK: Does A3 feel breathy or tight?\n\`\`\``;
    await t.test("reads all the kinds of lines", async () => {
      const r = await p.evaluate((x) => PMTEST.co3().plParse(x, Date.now()), reply);
      assert.deepStrictEqual(r.hw.map((h) => [h.kind, h.m || h.n || h.id || h.goal || h.txt, h.goal, h.by]), [["note", 57, 75, by], ["ex", "Low bounce", 80, by], ["br", "hiss", 20, by], ["days", 4, 4, by], ["own", "Drink water before singing", undefined, by]]);
      assert.deepStrictEqual(r.cx.map((c) => [c.name, c.steps, c.hold, c.root, c.tip]), [["Low bounce", [0, 4, 0, -1, 0], 0.5, 57, "Say mum, stay light"]]);
      assert.deepStrictEqual(r.asks, ["Does A3 feel breathy or tight?"]); assert.deepStrictEqual(r.days[today].items.map((x) => x.n), ["Low bounce", "Short high holds"]);
    });
    await t.test("saves it all; the new exercise runs and survives a reload", async () => {
      await tab("chat"); await p.fill("#pl-in", reply); await shot("prev", "#pl-in"); await p.click("#pl-save"); await p.reload(); await p.waitForTimeout(500);
      await p.$eval('[data-mode="exercise"]', (e) => e.click()); await p.click('#ex-secs button:has-text("From my coach")'); await p.click('#ex-grid button:has-text("Low bounce")');
      assert.match(await p.$eval("#ex-tip", (e) => e.textContent), /Say mum/); assert.ok(await p.isVisible("#cx-del")); assert.strictEqual(await p.$eval("#root-sel", (e) => +e.value), 57); await shot("ex", "#ex-secs");
      assert.deepStrictEqual(await p.evaluate(() => PMTEST.co3().EX.filter((e) => e.cx).map((e) => e.steps)), [[0, 4, 0, -1, 0]]);
      await tab("over"); const x = await p.$eval("#co-hw", (e) => e.textContent); assert.match(x, /A3 at 75% on pitch.*Not started/); assert.match(x, /Drink water/); assert.ok(await p.isVisible("#co-asks input"));
    });
    await t.test("homework follows what you sing", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co3(), h = C.CO.hw[0], out = []; for (let i = 0; i < 100; i++) C.hwTick(57, i % 2 === 0, 50); out.push(C.hwNow(h, C.CO, {})); for (let i = 0; i < 100; i++) C.hwTick(57, i % 2 === 0, 50); out.push(C.hwNow(h, C.CO, {})); for (let i = 0; i < 100; i++) C.hwTick(60, true, 50); out.push(C.hwNow(h, C.CO, {})); for (let i = 0; i < 400; i++) C.hwTick(57, true, 50); C.hwCheck(); out.push(h.v, !!h.done);
        const e = C.CO.hw[1]; C.CO.eh.push({ d: Date.now(), n: "Low bounce", g: "From my coach", s: 84 }); C.hwCheck(); out.push(!!e.done, !!C.CO.hw[2].done); return out; });
      assert.deepStrictEqual(r, [null, 50, 50, 83, true, true, false]);
    });
    await t.test("guided practice puts open homework in", async () => {
      const n = await p.evaluate(async () => { const C = PMTEST.co3(); delete C.CO.plans[C.dKey(new Date())]; C.CO.hw[0].done = 0; const S = await C.dpPlan(); C.CO.hw[0].done = Date.now(); return S.map((x) => [x.n, x.root, x.why]); });
      assert.ok(n.some((x) => x[0] === "Grow and shrink one note" && x[1] === 53 && /Homework: A3/.test(x[2])), JSON.stringify(n));
    });
    await t.test("answers, feelings and homework go in the report once", async () => {
      await tab("over"); await p.fill("#co-asks input", "A bit tight"); await p.click('#co-felt button:has-text("Ran out of air")'); await p.fill("#felt-in", "better after warming up"); await shot("over", "#co-top"); await p.click("#felt-save");
      await tab("chat"); await p.fill("#cl-url", "https://claude.ai/code/project/x"); const a = await send("#cl-go");
      assert.match(a, /Does A3 feel breathy or tight\? → A bit tight/); assert.match(a, /Ran out of air\. better after warming up/); assert.match(a, /A3 at 75% on pitch by .*: DONE \(83%\)/); assert.match(a, /Low bounce: 1 round, last 84%/); assert.match(a, /HOMEWORK: A3/);
      await tab("over"); assert.strictEqual(await p.$("#co-asks"), null, "answered questions leave the list"); assert.doesNotMatch(await p.evaluate(() => PMTEST.co3().clText()), /A bit tight/);
    });
    await t.test("ask about a spot: the notes there and how I sang them", async () => {
      const r = await p.evaluate(() => { const tr = []; for (let i = 0; i < 400; i++) tr.push(i < 200 ? 60 : 64); const pts = []; for (let x = 0; x < 4; x += 0.05) pts.push({ st: x, m: x < 2 ? 60 : 63.6, ok: x < 2 }); return PMTEST.co3().spotStudy(tr, 0.01, pts, 1, 3); });
      assert.deepStrictEqual(r.notes.map((n) => n.k), [60, 64]); assert.deepStrictEqual(r.mine.map((m) => [m.k, m.pct, m.med]), [[60, 100, 0], [64, 0, -40]]);
      await p.$eval('[data-mode="song"]', (e) => e.click()); await p.setInputFiles("#song-file", file); await p.waitForFunction(() => !document.getElementById("song-player").hidden, null, { timeout: 60000 }); await p.waitForTimeout(300);
      await p.evaluate(() => { document.getElementById("sgm-box").open = true; document.getElementById("ask-box").open = true; }); await p.waitForTimeout(100); await p.fill("#ask-a", "4"); await p.fill("#ask-b", "10"); await p.fill("#ask-q", "Why flat?"); await shot("ask", "#ask-box");
      const q = await send("#ask-go"); assert.match(q, /my song, 0:04 to 0:10\nMy question: Why flat\?/); assert.match(q, /Notes the singer sings there: [A-G]/);
    });
    await t.test("a coach exercise can be removed", async () => {
      const n = await p.evaluate(() => PMTEST.co3().EX.length); await p.$eval('[data-mode="exercise"]', (e) => e.click()); await p.click('#ex-secs button:has-text("From my coach")'); await p.click('#ex-grid button:has-text("Low bounce")'); await p.click("#cx-del");
      assert.strictEqual(await p.evaluate(() => PMTEST.co3().EX.length), n - 1); assert.strictEqual(await p.$('#ex-secs button:has-text("From my coach")'), null);
    });
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
