/* Sing view: one button for mic and song, nothing else on the page, and everything back in its place after. Seeking restarts the song once. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve } = require("./helpers/server"), { makeSong, wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pm-sing-")), "Uno.wav");
fs.writeFileSync(file, wav([makeSong(21, { dur: 15, mono: true }).buf.getChannelData(0)], 44100));
let close = null; test.afterEach(async () => { if (close) { const x = close; close = null; await x(); } });
const open = async (view) => {
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + file] }), p = await (await b.newContext({ viewport: view })).newPage(), errors = []; close = async () => { await b.close(); srv.close(); };
  p.on("pageerror", (e) => errors.push(e.message)); await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(700); await p.evaluate(() => document.querySelector('[data-mode="song"]').click()); await p.setInputFiles("#song-file", file);
  await p.waitForFunction(() => PMTEST.n5().song.track && !document.getElementById("song-player").hidden, null, { timeout: 30000 }); return { p, end: async () => { await close(); close = null; assert.deepStrictEqual(errors, []); } };
};
const text = (p, id) => p.$eval("#" + id, (e) => e.textContent), song = (p) => p.evaluate(() => { const s = PMTEST.n5().song; return { on: s.playing, at: s.offset }; });
/* where the main pieces are, to compare before and after */
const order = (p) => p.evaluate(() => [...document.querySelector("main").children].filter((e) => !/^sgv/.test(e.id)).map((e) => e.id).join() + "|" + document.getElementById("ly-view").parentNode.id + "|" + document.getElementById("trace").clientHeight);
for (const [name, view] of [["tablet", { width: 800, height: 1100 }], ["wide window", { width: 1200, height: 760 }], ["phone", { width: 390, height: 844 }]])
  test("one button starts the mic and the song, and Done brings the page and the take back: " + name, { skip }, async () => {
    const { p, end } = await open(view), was = await order(p); await p.click("#sgv-go");
    const seen = await p.evaluate(() => [...document.querySelectorAll("main > *")].filter((e) => e.getClientRects().length).map((e) => e.id)); assert.deepStrictEqual(seen, ["sgv-top", "trace-card", "sgv-bar"]);
    const fits = await p.evaluate(() => { const r = document.getElementById("sgv-bar").getBoundingClientRect(), c = document.getElementById("trace"); return [r.bottom <= innerHeight, r.right <= innerWidth, c.clientHeight > innerHeight * 0.4]; }); assert.deepStrictEqual(fits, [true, true, true]);
    await p.click("#sgv-sing"); await p.waitForFunction(() => PMTEST.n5().song.playing && /Stop/.test(document.getElementById("toggle").textContent), null, { timeout: 5000 }); await p.waitForFunction(() => /^\d+%$/.test(document.getElementById("sgv-sco").textContent), null, { timeout: 6000 }); assert.match(await text(p, "sgv-sing"), /Pause/);
    await p.selectOption("#sgv-speed", "0.8"); assert.strictEqual(await p.$eval("#sp-speed", (e) => e.value), "0.8"); await p.waitForTimeout(600);
    await p.click("#sgv-x"); await p.waitForTimeout(400); assert.strictEqual((await song(p)).on, false); assert.match(await text(p, "toggle"), /Start/); assert.strictEqual(await p.$eval("#review", (e) => e.hidden), false); assert.match(await text(p, "rv-title"), /My take · Uno/); assert.strictEqual(await order(p), was); await end();
  });
test("the end of the song shows how it went, and Again starts it over", { skip }, async () => {
  const { p, end } = await open({ width: 800, height: 1100 }); await p.click("#sgv-go"); await p.evaluate(() => { PMTEST.n5().song.offset = 11; }); await p.click("#sgv-sing"); await p.waitForSelector("#sgv-res:not([hidden])", { timeout: 9000 }); assert.match(await text(p, "sgv-res"), /Match \d+%/);
  await p.click('#sgv-res button:has-text("Again")'); await p.waitForFunction(() => PMTEST.n5().song.playing); assert.ok(await p.$eval("#sgv-res", (e) => e.hidden)); await p.keyboard.press("Escape"); assert.ok(await p.evaluate(() => !document.body.classList.contains("sgv"))); await end();
});
test("without a microphone it says so and the song doesn't start", { skip }, async () => {
  const { p, end } = await open({ width: 800, height: 1100 }); await p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" })); }); await p.click("#sgv-go"); await p.click("#sgv-sing"); await p.waitForFunction(() => /blocked/.test(document.getElementById("msg").textContent)); assert.ok(await p.isVisible("#msg")); assert.strictEqual((await song(p)).on, false); assert.match(await text(p, "sgv-sing"), /Sing/); await end();
});
test("dragging along the song restarts it once, where the finger stops", { skip }, async () => {
  const { p, end } = await open({ width: 800, height: 1100 }); await p.evaluate(() => { window.__s = 0; const f = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function () { if (this.buffer && this.buffer.duration > 14) window.__s++; return f.apply(this, arguments); }; document.getElementById("song-play").click(); }); await p.waitForFunction(() => PMTEST.n5().song.playing); const n0 = await p.evaluate(() => window.__s);
  await p.evaluate(async () => { const e = document.getElementById("song-seek"); for (let i = 1; i <= 8; i++) { e.value = i; e.dispatchEvent(new Event("input")); await new Promise((r) => setTimeout(r, 25)); } }); await p.waitForFunction(() => PMTEST.n5().song.playing, null, { timeout: 3000 }); await p.waitForTimeout(300);
  assert.strictEqual(await p.evaluate(() => window.__s) - n0, 1); assert.ok(Math.abs((await song(p)).at - 8) < 0.2); await p.click("#song-play"); assert.strictEqual((await song(p)).on, false); await p.waitForTimeout(300); assert.strictEqual((await song(p)).on, false, "a pause stays a pause"); await end();
});
