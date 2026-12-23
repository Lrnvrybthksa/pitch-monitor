/* The coach's extra voices: download once, keep working without internet, and never leave the singer waiting. The engine, the
   pronunciation library and the models are small stand-ins here, so nothing real is downloaded. */
const test = require("node:test"), assert = require("node:assert"), { serve } = require("./helpers/server");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", H = { "access-control-allow-origin": "*" };
/* half a second of tone; the first sound id after the start shows which symbol was used for "hi" */
const ORT = `export const env = { wasm: {} }; export class Tensor { constructor(t, d, s) { this.data = d; this.dims = s; } } export const InferenceSession = { create: async () => ({ outputNames: ["output"], release() {}, run: async (f) => { await new Promise((r) => setTimeout(r, SLOW)); const x = new Float32Array(11025); for (let i = 0; i < x.length; i++) x[i] = i < 2000 ? 0 : 0.1 * Number(f.sid.data[0]) * Math.sin(i / 8); x[2100] = Number(f.input.data[3]) / 100; return { output: { data: x } }; } }) };`;
const CFG = { num_speakers: 3, speaker_id_map: { p374: 2, p335: 1 }, audio: { sample_rate: 22050 }, inference: {}, phoneme_id_map: { h: [5], a: [6], "ɪ": [7], "aɪ": [8] } };
async function open(o = {}) {
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }), c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(), net = { dl: 0, ok: true }, errors = [], ask = { yes: true, n: 0 };
  p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => { ask.n++; ask.yes ? d.accept() : d.dismiss(); });
  await c.route("https://huggingface.co/**", (r) => { if (!net.ok) return r.abort(); net.dl++; return /json$/.test(r.request().url()) ? r.fulfill({ body: JSON.stringify(CFG), headers: H, contentType: "application/json" }) : r.fulfill({ body: Buffer.alloc(3e6, 1), headers: H }); });
  await c.route("https://cdn.jsdelivr.net/npm/onnxruntime-web@**", (r) => r.fulfill({ body: ORT.replace("SLOW", o.slow || 5), headers: H, contentType: "text/javascript" })); await c.route("https://cdn.jsdelivr.net/npm/phonemizer@**", (r) => r.fulfill({ body: 'export const phonemize = async () => ["haɪ"];', headers: H, contentType: "text/javascript" }));
  await p.addInitScript(() => { window.__said = []; window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, "speechSynthesis", { value: { speak(u) { window.__said.push([u.text, u.voice && u.voice.name]); setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 5); }, cancel() {}, addEventListener() {}, getVoices() { return [["English United States", "en_US"], ["English United Kingdom", "en_GB"]].map((x) => ({ name: x[0], lang: x[1], voiceURI: x[0] })); } } }); });
  const go = async () => { await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(500); await p.evaluate(() => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="vox"]').click(); }); await p.waitForTimeout(150); }; await go();
  return { p, net, ask, go, said: () => p.evaluate(() => __said.length), quiet: () => p.waitForFunction(() => !PMTEST.co7().SAY.on, null, { timeout: 15000 }), end: async () => { await b.close(); srv.close(); assert.deepStrictEqual(errors, []); } };
}
const AU = '[data-vox="x:au:p374"]';
test("an Australian voice: ask first, download once, speak, and work offline after", { skip }, async () => {
  const A = await open(), p = A.p; await p.click('[data-vox="au"]'); assert.match(await p.$eval("#vox-msg", (e) => e.textContent), /doesn't have that voice.*extra voices above/); await A.quiet(); const n0 = await A.said();
  A.ask.yes = false; await p.click(AU); assert.strictEqual(A.net.dl, 0, "said no: nothing downloaded"); A.ask.yes = true; A.net.ok = false; await p.click(AU); await p.waitForFunction(() => /didn't finish/.test(document.getElementById("vox-dl").textContent)); A.net.ok = true;
  await p.click(AU); await p.waitForFunction(() => PMTEST.co7().VP.src, null, { timeout: 15000 }); assert.strictEqual(A.net.dl, 2, "model and its settings"); assert.strictEqual(await p.getAttribute(AU, "aria-pressed"), "true"); await A.quiet(); assert.strictEqual(await A.said(), n0, "the device voice stayed quiet");
  /* the sound in "hi" is one symbol, and everyone is about as loud */
  const r = await p.evaluate(async () => { const C = PMTEST.co7(), X = C.VXL.filter((x) => x[4] === "p374")[0], Y = C.VXL.filter((x) => x[4] === "p335")[0], rms = (o) => { let s = 0; for (const v of o.x) s += (v / 32768) ** 2; return Math.sqrt(s / o.x.length); }; const a = rms(await C.vpClip("one", X, 1)), b = rms(await C.vpClip("one", Y, 1)); return { ratio: a / b, lead: (await C.vpClip("one", X, 1)).x.length < 11025 - 1000, w: C.vpWords("Sing A3, then a B♭3. A third is 85%.") }; });
  assert.ok(r.ratio > 0.8 && r.ratio < 1.25, "loudness " + r.ratio); assert.ok(r.lead, "silence trimmed"); assert.strictEqual(r.w, "Sing Eh three, then a B flat three. A third is eighty five percent.");
  A.net.ok = false; await A.go(); await p.evaluate(() => { PMTEST.co7().sayNow("Hello again."); }); await p.waitForFunction(() => PMTEST.co7().VP.src, null, { timeout: 15000 }); await A.quiet(); assert.strictEqual(await A.said(), 0);
  if (process.env.VIZDIR) await p.screenshot({ path: process.env.VIZDIR + "/vox.png", fullPage: true });
  /* removed: the closest device voice takes over */
  await p.click('button:has-text("Remove the extra English voices")'); await p.waitForFunction(() => !PMTEST.co7().VP.have.en); await p.evaluate(() => PMTEST.co7().sayNow("Bye.")); assert.strictEqual(await A.said(), 1); await A.end();
});
test("a slow device: its own voice fills in, and the next time the extra voice is ready", { skip }, async () => {
  const A = await open({ slow: 1200 }), p = A.p; await p.click('[data-vox="nz"]'); await A.quiet(); await p.click('[data-vox="x:nz:p335"]'); await p.waitForFunction(() => PMTEST.co7().VP.src, null, { timeout: 20000 }); await p.waitForFunction(() => !PMTEST.co7().SAY.on, null, { timeout: 20000 }); const n0 = await A.said();
  const ms = await p.evaluate(async () => { const C = PMTEST.co7(), t = performance.now(); C.VP.late = 300; await C.sayNow("Go lighter."); return performance.now() - t; }); assert.ok(ms < 1100, "didn't wait: " + ms); assert.strictEqual(await A.said(), n0 + 1); await p.waitForTimeout(1500); await p.evaluate(() => PMTEST.co7().sayNow("Go lighter.")); assert.strictEqual(await A.said(), n0 + 1, "ready this time");
  /* a new line cuts off the old one */
  const cut = await p.evaluate(async () => { const C = PMTEST.co7(); C.sayNow("Go lighter."); await new Promise((r) => setTimeout(r, 120)); const a = C.VP.src; C.sayNow("Go lighter."); await new Promise((r) => setTimeout(r, 120)); return !!a && C.VP.src !== a; }); assert.ok(cut); await A.end();
});
test("every accent has something to pick, and deeper or brighter changes the device voice", { skip }, async () => {
  const A = await open(), p = A.p, r = await p.evaluate(() => { const C = PMTEST.co7(); return { n: C.VXG.length, few: C.VXG.filter((g) => C.VXL.filter((x) => x[0] === g[0]).length + g[2].length * 3 < 2).map((g) => g[0]), dup: C.VXL.length - new Set(C.VXL.map(C.vxId)).size, pk: C.VXL.every((x) => C.VP.P[x[3]]) }; });
  assert.deepStrictEqual(r, { n: 20, few: [], dup: 0, pk: true }); await p.click('[data-vox="uk"]'); await A.quiet(); const pit = async (id) => { await p.click('[data-vox="' + id + '"]'); await A.quiet(); return p.evaluate(() => PMTEST.co6().voxNow().pitch); }; const lo = await pit("uk~l"), hi = await pit("uk~h"); assert.ok(lo < 0.9 && hi > 1.1, lo + " " + hi);
  await p.click('[data-acc="ie"]'); assert.ok(await p.isVisible('[data-vox="x:ie:p288"]')); assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await A.end();
});
