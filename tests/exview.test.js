/* Exercises on a tablet: "Do it" shows the chart and starts; a voice outside the exercise's notes still draws on the chart;
   a quiet mic is heard; a round with no voice doesn't count. Skipped without Playwright. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve } = require("./helpers/server"), { wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const sr = 48000, dir = fs.mkdtempSync(path.join(os.tmpdir(), "pm-ex-"));
/* a sung-like tone (or silence) with soft room noise; pauses let the app hear the room (wav() writes at 0.37x) */
function voice(name, hz, amp) {
  const n = sr * 12, x = new Float32Array(n); let ph = 0, s = 7;
  for (let i = 0; i < n; i++) { ph += 2 * Math.PI * hz / sr; let v = 0; for (let k = 1; k < 8; k++) v += Math.sin(k * ph) / k; const on = (i / sr) % 3 < 2.4 ? 1 : 0; s = (s * 16807) % 2147483647; x[i] = amp * on * v * 0.6 + 0.0002 * (s / 1073741823 - 1); }
  const f = path.join(dir, name + ".wav"); fs.writeFileSync(f, wav([x], sr)); return f;
}
/* first: which exercise is on top of today's list (it changes from day to day) */
async function run(file, fn, first) {
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + file] });
  const page = await b.newPage({ viewport: { width: 820, height: 1180 } }), errors = []; page.on("pageerror", (e) => errors.push(e.message));
  if (first) await page.addInitScript((n) => { const d = new Date(), k = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); if (!localStorage.getItem("pm.coach")) localStorage.setItem("pm.coach", JSON.stringify({ tp: { d: k, known: false, sore: false, at: 0, L: [n, "Climb higher", "Step and skip"].map((q) => ({ n: q, why: "", pool: "warm" })) } })); }, first);
  try { await page.goto(srv.url + "?test&nosw"); await page.waitForTimeout(600); await page.click('[data-mode="coach"]'); await page.click("#co-plan button"); await fn(page); assert.deepStrictEqual(errors, []); } finally { await b.close(); srv.close(); }
}
/* pixels of the sung line's color left of the arrow */
const lit = (page) => page.evaluate(() => { const c = document.getElementById("trace"), g = c.getContext("2d"), d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let y = 0; y < c.height; y += 2) for (let x = Math.round(c.width * 0.2); x < c.width * 0.49; x += 2) { const i = (y * c.width + x) * 4, a = Math.max(d[i], d[i + 1], d[i + 2]), z = Math.min(d[i], d[i + 1], d[i + 2]); if (d[i + 3] > 200 && a > 200 && a - z > 120) n++; } return n; });
const drawn = async (page) => { let best = 0; for (let i = 0; i < 28 && best <= 60; i++) { best = Math.max(best, await lit(page)); await page.waitForTimeout(500); } return best; };
const opt = { skip: chromium ? false : "Playwright not installed" };
test("a low voice far under the exercise stays on the chart", opt, () => run(voice("low", 87, 0.1), async (page) => {
  await page.waitForTimeout(6000);
  const r = await page.evaluate(() => { const t = document.getElementById("trace").getBoundingClientRect(); return [t.top, document.getElementById("ex-start").textContent]; });
  assert.ok(r[0] > 0 && r[0] < 600, "chart on screen, top " + r[0]); assert.strictEqual(r[1], "Stop exercise");
  const n = await drawn(page); assert.ok(n > 60, "line drawn: " + n); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
}));
test("a quiet mic is heard", opt, () => run(voice("quiet", 220, 0.018), async (page) => { const n = await drawn(page); assert.ok(n > 60, "line drawn: " + n); }));
test("a round with no voice doesn't count", opt, () => run(voice("none", 220, 0), async (page) => {
  await page.waitForSelector("#co-card", { timeout: 15000 }); assert.match(await page.$eval("#co-card", (e) => e.textContent), /couldn't hear you/);
  const h = await page.$eval("#co-card", (e) => e.offsetHeight); assert.ok(h < 80, "small card: " + h);
  assert.strictEqual(await page.evaluate(() => (JSON.parse(localStorage.getItem("pm.coach") || "{}").eh || []).length), 0);
}, "Lip trill fifth slide")); /* a slide runs on time; note-by-note exercises wait for the first note */
