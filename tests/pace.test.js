/* Keeping up on slow devices: chart sharpness, how often the chart is drawn, and leaving Lite mode again. */
const test = require("node:test"), assert = require("node:assert"), { serve } = require("./helpers/server");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
test("keeping up", { skip: chromium ? false : "Playwright not installed" }, async (t) => {
  const srv = await serve(), b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }), c = await b.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2 }), p = await c.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto(srv.url + "?test&nosw"); await p.waitForFunction(() => window.PMTEST && PMTEST.up);
    await t.test("falls behind: softer in two steps; keeps up: sharp again; too much: waits longer", async () => {
      const r = await p.evaluate(() => {
        const U = PMTEST.up(), S = U.CXS; let x = 1e6; const run = (gap, secs, on = true) => { const e = x + secs * 1000; while (x < e) { x += gap; U.sharpWatch(x, on); } return S.lv; }, o = {};
        o.smooth = run(16.7, 30); o.forty = run(25, 30); o.idle = run(80, 30, false); o.one = run(45, 3.5); o.two = run(45, 4); o.floor = run(45, 20); o.back1 = run(16.7, 25); o.again = run(45, 4); o.wait = S.wait; o.early = run(16.7, 40); o.later = run(16.7, 30);
        S.lv = 1; U.LITE.set = "off"; o.off = run(80, 20); U.LITE.set = "auto"; S.lv = 0; return o;
      });
      assert.deepStrictEqual(r, { smooth: 0, forty: 0, idle: 0, one: 1, two: 2, floor: 2, back1: 1, again: 2, wait: 60000, early: 2, later: 1, off: 1 });
    });
    await t.test("the chart uses it, and says 'always off' means full sharpness", async () => {
      const w = (lv, set) => p.evaluate(async ([lv, set]) => { const U = PMTEST.up(), k = document.getElementById("trace"); U.CXS.lv = lv; U.LITE.set = set; await new Promise((r) => setTimeout(r, 250)); return Math.round(k.width / k.clientWidth * 10) / 10; }, [lv, set]);
      assert.deepStrictEqual([await w(0, "auto"), await w(1, "auto"), await w(2, "auto"), await w(2, "off"), await w(0, "auto")], [2, 1.5, 1.2, 2, 2]);
    });
    await t.test("drawn less when resting or scrolled away; follows you equally fast at any speed", async () => {
      const n = () => p.evaluate(async () => { const g = document.getElementById("trace").getContext("2d"), o = g.clearRect; let n = 0; g.clearRect = function () { n++; return o.apply(g, arguments); }; await new Promise((r) => setTimeout(r, 1500)); delete g.clearRect; return n / 1.5; });
      await p.$eval("#trace", (e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(2800); const rest = await n(); assert.ok(rest > 8 && rest <= 23, "resting " + rest);
      await p.$eval("#toggle", (e) => e.click()); await p.waitForTimeout(400); const sing = await n(); assert.ok(sing > rest * 1.4 && sing < 75, "singing " + sing);
      await p.evaluate(() => { const s = document.createElement("div"); s.id = "sp"; s.style.height = "4000px"; document.body.appendChild(s); window.scrollTo(0, 1e6); }); await p.waitForTimeout(300); const away = await n(); assert.ok(away > 2 && away < 8, "scrolled away " + away);
      await p.evaluate(() => { document.getElementById("sp").remove(); document.getElementById("trace").scrollIntoView({ block: "center" }); }); await p.waitForTimeout(300); assert.ok((await n()) > 20, "back at once"); await p.$eval("#toggle", (e) => e.click());
      const e = await p.evaluate(() => { const U = PMTEST.up(), f = (n, k) => { U.PACE.n = n; let v = 0; for (let i = 0; i < k; i++) v += (1 - v) * U.ease(0.1); return v; }; return [f(1, 60), f(3, 20), f(0.5, 120)]; }); assert.ok(Math.abs(e[0] - e[1]) < 1e-9 && Math.abs(e[0] - e[2]) < 1e-9);
    });
    await t.test("Lite mode that turned itself on tries full graphics another day, less and less often", async () => {
      const r = await p.evaluate(() => {
        const U = PMTEST.up(), L = U.LITE, D = 864e5, t = 1.8e12, o = [], go = (x) => { L.auto = true; o.push(U.liteRetry(x)); }; localStorage.setItem("pmx-lite-try", JSON.stringify({ at: t, n: 0 }));
        go(t + D * 0.5); go(t + D * 1.1); go(t + D * 2.2); go(t + D * 3.3); L.set = "on"; go(t + D * 99); L.set = "auto"; L.auto = false; o.push(U.liteRetry(t + D * 99)); o.push(localStorage.getItem("pmx-sharp")); ["pmx-lite-try", "pmx-lite-auto", "pmx-sharp"].forEach((k) => localStorage.removeItem(k)); return o;
      });
      assert.deepStrictEqual(r, [false, true, false, true, false, false, "2"]);
    });
    assert.deepStrictEqual(errs, []);
  } finally { await b.close(); srv.close(); }
});
