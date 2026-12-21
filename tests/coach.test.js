/* Song map and coach: a charted song gets a map; handles drag, parts rename, and the map is remembered for the song.
   Fed a pretend performance (two parts sung well, one way off, one a bit flat), the coach flags the right parts,
   hardest first, with matching tips, and its practice buttons loop the part. Skipped without Playwright. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { serve } = require("./helpers/server");
const { makeSong, wav } = require("./helpers/synth");

let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) {}

const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pm-coach-")), "my song.wav");
fs.writeFileSync(file, wav([makeSong(21, { dur: 40, mono: true }).buf.getChannelData(0)], 44100));

test("song map and coach", { skip: chromium ? false : "Playwright not installed" }, async (t) => {
  const srv = await serve(), browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage({ viewport: { width: 430, height: 900 } }), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const load = async () => {
    await page.$eval('[data-mode="song"]', (e) => e.click()); await page.setInputFiles("#song-file", file);
    await page.waitForFunction(() => !document.getElementById("song-player").hidden, null, { timeout: 60000 }); await page.waitForTimeout(300);
  };
  const secs = () => page.evaluate(() => PMTEST.sm().SM.secs.map((s) => [Math.round(s.a), Math.round(s.b), s.name]));
  try {
    await page.goto(srv.url + "?test&nosw"); await page.waitForTimeout(400); await load();

    await t.test("the map shows for a charted song", async () => {
      assert.ok(!(await page.$eval("#sgm-box", (e) => e.hidden)));
      assert.deepStrictEqual(await secs(), [[0, 40, "Whole song"]]);
    });

    await t.test("coach flags the hard parts, hardest first, with matching tips", async () => {
      await page.evaluate(() => {
        const T = PMTEST.sm();
        T.smSet([{ a: 0, b: 10, name: "Verse" }, { a: 10, b: 20, name: "Chorus" }, { a: 20, b: 30, name: "Verse" }, { a: 30, b: T.song.dur, name: "Chorus" }], true);
        T.LR.rec = [];
        for (let x = 0; x < T.song.dur; x += 0.033) { const g = T.trackAt(x); if (g == null) continue; const d = x >= 10 && x < 20 ? (Math.sin(x * 7) > 0 ? 1.1 : 0.7) : x >= 30 ? -0.32 : 0; T.LR.rec.push({ st: x, m: g + d, ok: Math.abs(d) < 0.25 }); }
      });
      await page.click("#sgm-coach");
      const out = await page.$eval("#sgm-out", (e) => e.innerText);
      assert.match(out, /1\. Chorus 1 · 0:10–0:20/);
      assert.match(out, /2\. Chorus 2 · 0:30–0:40[\s\S]*A little flat \(about 3\d¢\)/);
      assert.match(out, /In good shape: Verse 1 100% · Verse 2 100%/);
      const flags = await page.evaluate(() => PMTEST.sm().SM.coach.secs.map((r) => r.flag));
      assert.deepStrictEqual(flags, [false, true, false, true]);
    });

    await t.test("a practice button loops the part at 75%", async () => {
      await page.click("#sgm-out >> text=Loop it at 75%"); await page.waitForTimeout(300);
      const st = await page.evaluate(() => { const s = PMTEST.sm().song; return [s.loopOn, s.loopA, s.loopB, document.getElementById("sp-speed").value]; });
      assert.deepStrictEqual(st, [true, 10, 20, "0.75"]);
      await page.click("#song-play").catch(() => {});
    });

    await t.test("drag a handle, rename a part, and it's remembered", async () => {
      await page.$eval("#sgm-bar", (e) => e.scrollIntoView({ block: "center" })); await page.waitForTimeout(100);
      const box = await (await page.$("#sgm-bar")).boundingBox(), y = box.y + 25, X = (s) => box.x + box.width * s / 40;
      await page.mouse.move(X(20), y); await page.mouse.down(); await page.mouse.move(X(22), y, { steps: 3 }); await page.mouse.move(X(24), y, { steps: 3 }); await page.mouse.up();
      assert.deepStrictEqual((await secs())[2].slice(0, 2), [24, 30]);
      await page.mouse.click(X(27), y);
      await page.fill("#sgm-sel input", "Bridge"); await page.$eval("#sgm-sel input", (e) => e.dispatchEvent(new Event("change")));
      await page.reload(); await page.waitForTimeout(400); await load();
      assert.deepStrictEqual(await secs(), [[0, 10, "Verse"], [10, 24, "Chorus"], [24, 30, "Bridge"], [30, 40, "Chorus"]]);
    });

    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
