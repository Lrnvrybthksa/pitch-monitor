/* The studio's quick paths give exactly the same sound: the kept voice, the live swap of one track, resting muted tracks. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { HTML } = require("./helpers/app"), { serve } = require("./helpers/server"), { makeSong, wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", src = fs.readFileSync(HTML, "utf8"), sr = 44100;
const C = new Function(src.slice(src.indexOf("  function vcCore("), src.indexOf("  /* runs vcCore, or ptCore")) + "; return { vcCore, ptCore, vcVoice, vcAny };")();
const V = makeSong(9, { dur: 12, mono: true }).buf.getChannelData(0), W = makeSong(4, { dur: 8, mono: true }).buf.getChannelData(0), none = () => {};
const same = (a, b, m) => { assert.strictEqual(a.length, b.length, m); let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); assert.strictEqual(d, 0, m); };
test("a harmony or a new setting made from the kept voice is the same as made from nothing", () => {
  const K = { k: "" }, base = C.vcCore({ sr, mode: "full", V }, none).v, ref = C.ptCore({ fn: "ref", V: W, sr, a4: 440 });
  const jobs = [{ amt: "strong" }, { amt: "medium", harm: 2 }, { amt: "off", harm: -7 }, { amt: "robot", keys: new Array(12).fill(1) }, { amt: "off", ref, rk: "w", match: { time: 1, notes: 1 }, off: 0 }, { amt: "light", ref, rk: "w", match: { time: 0.5, notes: 0.2 }, off: 0 }, { amt: "light" }, { amt: "strong", a4: 432 }, { amt: "strong" }];
  jobs.forEach((j, i) => { const o = Object.assign({ fn: "tune", a4: 440 }, j), r = C.vcVoice(Object.assign({ vk: "v|full", clean: "full" }, o, i ? {} : { sr, V }), none, K), f = C.ptCore(Object.assign({ sr, V: base }, o), none); same(r.v, f.v, JSON.stringify(j).slice(0, 60)); assert.strictEqual(r.key, f.key); assert.strictEqual(r.off, f.off);
    assert.strictEqual(r.wav.byteLength, 44 + r.v.length * 2); assert.strictEqual(new DataView(r.wav).getInt16(44 + 2000, true), Math.trunc(Math.max(-1, Math.min(1, r.v[1000])) * (r.v[1000] < 0 ? 32768 : 32767))); });
  assert.throws(() => C.vcVoice({ vk: "other", clean: "off", fn: "tune" }, none, K), /again/); same(C.vcVoice({ vk: "w|off", clean: "off", sr, V: W }, none, K).v, W, "another voice"); C.vcAny({ drop: 1 }, none, K); assert.throws(() => C.vcVoice({ vk: "w|off", clean: "off" }, none, K), /again/);
});
let close = null; test.afterEach(async () => { if (close) { const x = close; close = null; await x(); } });
test("while it plays, changing one track leaves the others running; muted tracks rest and come back in time", { skip }, async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pm-vs-")), "vocals.wav"), g = f.replace("vocals", "music"); fs.writeFileSync(f, wav([V], sr)); fs.writeFileSync(g, wav([W], sr));
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }), p = await b.newPage(), errs = []; close = async () => { await b.close(); srv.close(); }; p.on("pageerror", (e) => errs.push(e.message)); await p.goto(srv.url + "?test&nosw"); await p.evaluate(() => document.querySelector('button[data-mode="vfx"]').click());
  await p.setInputFiles("#vf-file", [f, g]); await p.waitForSelector('[data-k="fx1"]'); await p.evaluate(() => { const a = document.querySelector('[data-k="kind0"]'); if (a.value !== "voice") { a.value = "voice"; a.dispatchEvent(new Event("change")); } }); await p.click("#vf-play"); await p.waitForFunction(() => PMTEST.vf().VF.playing, null, { timeout: 20000 });
  const N = () => p.evaluate(() => { const X = PMTEST.vf().VF; window.__k = window.__k || []; return X.ctxNodes.S.map((x) => { let i = window.__k.indexOf(x.st.src[0]); if (i < 0) i = window.__k.push(x.st.src[0]) - 1; return X.tracks.indexOf(x.T) + ":" + i + (x.on ? "" : " resting"); }).sort().join(", "); });
  assert.strictEqual(await N(), "0:0, 1:1"); await p.selectOption('[data-k="fx0"]', "ballad"); await p.waitForTimeout(300); assert.strictEqual(await N(), "0:2, 1:1", "only the voice was swapped");
  await p.selectOption('[data-k="tune0"]', "strong"); await p.waitForFunction(() => PMTEST.vf().VF.ctxNodes.S.every((x) => x.st.src[0] === window.__k[1] || (window.__k.indexOf(x.st.src[0]) < 0)), null, { timeout: 9000 }); assert.strictEqual(await N(), "0:3, 1:1");
  await p.evaluate(() => { const X = PMTEST.vf().VF; X.trim.b = null; document.querySelector(".vf-card button").click(); }); await p.waitForTimeout(350); assert.strictEqual(await N(), "0:3 resting, 1:1"); await p.evaluate(() => document.querySelector(".vf-card button").click()); await p.waitForTimeout(100); assert.strictEqual(await N(), "0:3, 1:1");
  /* dragging the position doesn't restart the mix at every step */
  await p.evaluate(async () => { window.__s = 0; const f = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function () { window.__s++; return f.apply(this, arguments); }; const e = document.getElementById("vf-pos"); for (let i = 0; i <= 10; i++) { e.value = 1 + i * 0.3; e.dispatchEvent(new Event("input")); await new Promise((r) => setTimeout(r, 20)); } }); await p.waitForTimeout(400);
  const r = await p.evaluate(() => [window.__s, PMTEST.vf().VF.from, PMTEST.vf().VF.playing]); assert.ok(r[0] >= 2 && r[0] <= 8, "starts " + r[0]); assert.ok(Math.abs(r[1] - 4) < 0.01 && r[2], "at " + r[1]); await p.click("#vf-play"); assert.deepStrictEqual(errs, []);
});
