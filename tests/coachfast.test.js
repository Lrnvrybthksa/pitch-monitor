/* A coach that answers sooner: its voice gets ready while you sing, the pause between rounds is yours to pick, and song feedback shows at once. */
const test = require("node:test"), assert = require("node:assert"), { serve } = require("./helpers/server");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", H = { "access-control-allow-origin": "*" };
/* stand-ins for the voice engine, as in coachpack.test.js; loading it can be slow here too */
const ORT = `export const env = { wasm: {} }; export class Tensor { constructor(t, d, s) { this.data = d; this.dims = s; } } export const InferenceSession = { create: async () => (await new Promise((r) => setTimeout(r, LOAD)), { outputNames: ["output"], release() {}, run: async (f) => { await new Promise((r) => setTimeout(r, SLOW)); const x = new Float32Array(11025); for (let i = 0; i < x.length; i++) x[i] = i < 2000 ? 0 : 0.1 * Number(f.sid.data[0]) * Math.sin(i / 8); x[2100] = Number(f.input.data[3]) / 100; return { output: { data: x } }; } }) };`;
const CFG = { num_speakers: 3, speaker_id_map: { p374: 2, p335: 1 }, audio: { sample_rate: 22050 }, inference: {}, phoneme_id_map: { h: [5], a: [6], "ɪ": [7], "aɪ": [8] } };
async function open(o = {}) {
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }), c = await b.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(), net = { dl: 0, ok: true }, errors = [], ask = { yes: true, n: 0 };
  p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => { ask.n++; ask.yes ? d.accept() : d.dismiss(); });
  await c.route("https://huggingface.co/**", (r) => { if (!net.ok) return r.abort(); net.dl++; return /json$/.test(r.request().url()) ? r.fulfill({ body: JSON.stringify(CFG), headers: H, contentType: "application/json" }) : r.fulfill({ body: Buffer.alloc(3e6, 1), headers: H }); });
  await c.route("https://cdn.jsdelivr.net/npm/onnxruntime-web@**", (r) => r.fulfill({ body: ORT.replace("SLOW", o.slow || 5).replace("LOAD", o.load || 5), headers: H, contentType: "text/javascript" })); await c.route("https://cdn.jsdelivr.net/npm/phonemizer@**", (r) => r.fulfill({ body: 'export const phonemize = async () => ["haɪ"];', headers: H, contentType: "text/javascript" }));
  await p.addInitScript(() => { window.__said = []; window.SpeechSynthesisUtterance = function (t) { this.text = t; }; Object.defineProperty(window, "speechSynthesis", { value: { speak(u) { window.__said.push([u.text, u.voice && u.voice.name]); setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 5); }, cancel() {}, addEventListener() {}, getVoices() { return [["English United States", "en_US"], ["English United Kingdom", "en_GB"]].map((x) => ({ name: x[0], lang: x[1], voiceURI: x[0] })); } } }); });
  const go = async () => { await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(500); await p.evaluate(() => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="vox"]').click(); }); await p.waitForTimeout(150); }; await go();
  return { p, net, ask, go, said: () => p.evaluate(() => __said.length), quiet: () => p.waitForFunction(() => !PMTEST.co7().SAY.on, null, { timeout: 15000 }), end: async () => { await b.close(); srv.close(); assert.deepStrictEqual(errors, []); } };
}

test("the extra voice gets ready while you sing, and answers sooner", { skip }, async () => {
  const A = await open({ slow: 700, load: 900 }), p = A.p; await p.click('[data-vox="au"]'); await A.quiet(); await p.click('[data-vox="x:au:p374"]'); await p.waitForFunction(() => PMTEST.co7().VP.src, null, { timeout: 20000 }); await A.quiet();
  /* a fresh page: the engine isn't loaded, like after a long break */
  const talk = (warm) => p.evaluate(async (warm) => {
    const C = PMTEST.co7(), V = C.VP, wait = (ms) => new Promise((r) => setTimeout(r, ms)); C.CO.set.say = "all"; if (V.w) { V.w.terminate(); V.w = null; } V.mem = {}; V.ask = {}; await caches.delete("pm-voice");
    if (warm) { C.ex.state = "running"; for (let i = 0; i < 120 && C.VPR.n < 3; i++) { C.VPR.at = -1e9; C.vprTick(performance.now()); await wait(60); } C.ex.state = "idle"; }
    const t = performance.now(); C.sayNow(warm === 2 ? "73 percent. Go lighter." : "81 percent. Good."); while (!V.src && performance.now() - t < 8000) await wait(10); return Math.round(performance.now() - t); }, warm);
  await A.go(); const cold = await talk(0); await A.quiet(); const n0 = await A.said(), warm = await talk(1); await A.quiet(); console.log("#     first sound after a round: " + cold + " ms before, " + warm + " ms now");
  assert.ok(cold > 1400, "cold " + cold); assert.ok(warm < 600, "warm " + warm); assert.strictEqual(await A.said(), n0, "the device voice wasn't needed");
  /* the sentence it guessed is the one that's said */
  const g = await p.evaluate(async () => { const C = PMTEST.co7(), V = C.VP, wait = (ms) => new Promise((r) => setTimeout(r, ms)); C.LITE.on = false; C.ex.def = { name: "Test scale" }; C.ex.harm = 0; C.ex.results = [0.8, 0.8, 0.8]; C.ex.totalTime = 0; C.VPR.sc = null; C.vprGuess(); await wait(1500); const has = () => Object.keys(V.mem).some((k) => /eighty percent/.test(k)); const a = has(); C.LITE.on = true; C.VPR.sc = null; const n = Object.keys(V.mem).length; C.ex.results = [0.5, 0.5]; C.vprGuess(); await wait(1000); const b = Object.keys(V.mem).length === n; C.LITE.on = false; return [a, b]; });
  assert.deepStrictEqual(g, [true, true], "made ahead, and never in Lite mode"); await A.end();
});
test("between rounds: quick, normal, or wait for me", { skip }, async () => {
  const srv = await serve(), b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] }), c = await b.newContext({ permissions: ["microphone"], viewport: { width: 412, height: 900 } }), p = await c.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
  const state = () => p.evaluate(() => PMTEST.co7().ex.state), round = async (gap) => {
    await p.selectOption("#ex-gap", gap); await p.waitForFunction(() => PMTEST.co7().ex.state !== "running"); await p.click("#ex-start"); await p.waitForFunction(() => PMTEST.co7().ex.state === "running");
    return p.evaluate(() => new Promise((r) => { const C = PMTEST.co7(); C.ex.results = [0.9, 0.9]; const t = performance.now(), root = document.querySelector("#root-sel").value; C.exDone(); const txt = document.querySelector("#ex-summary").textContent, iv = setInterval(() => { if (C.ex.state === "running" || performance.now() - t > 3000) { clearInterval(iv); r({ ms: Math.round(performance.now() - t), on: C.ex.state === "running", up: document.querySelector("#root-sel").value - root, txt }); } }, 10); })); };
  try {
    await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(700); await p.evaluate(() => { PMTEST.co7().CO.set.say = "off"; document.querySelector('[data-mode="exercise"]').click(); }); await p.selectOption("#ex-rep", "up");
    let r = await round("1"); assert.ok(r.on && r.ms >= 950 && r.ms < 1500 && r.up === 1, JSON.stringify(r)); assert.match(r.txt, /in 1 s/); await p.click("#ex-start");
    r = await round("2"); assert.ok(r.on && r.ms >= 1950 && r.ms < 2600, JSON.stringify(r)); await p.click("#ex-start");
    r = await round("0"); assert.ok(!r.on, "it waits"); assert.match(r.txt, /when you're ready/); assert.strictEqual(await p.textContent("#ex-start"), "Next round"); const was = await p.$eval("#root-sel", (e) => +e.value); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "gap.png", fullPage: true }); await p.click("#ex-start"); await p.waitForFunction(() => PMTEST.co7().ex.state === "running"); assert.strictEqual(await p.$eval("#root-sel", (e) => +e.value), was + 1, "and moves on from where it was");
    await p.click("#ex-start"); assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true); await p.reload(); await p.waitForTimeout(600); assert.strictEqual(await p.$eval("#ex-gap", (e) => e.value), "0", "remembered"); assert.deepStrictEqual(errors, []);
  } finally { await b.close(); srv.close(); }
});
test("song feedback comes a few seconds after you stop, and a jump is not a stop", { skip }, async () => {
  const srv = await serve(), b = await chromium.launch(), p = await b.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
  try {
    await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(600);
    const r = await p.evaluate(async () => { const C = PMTEST.co7(), S = C.song, box = document.querySelector("#lr-trouble"), wait = (ms) => new Promise((q) => setTimeout(q, ms)), f = async (play) => { box.textContent = "old"; S.playing = false; const t = performance.now(); S.dur = 30; C.songAfter(); S.playing = play; while (/^(old|Thinking)/.test(box.textContent) && performance.now() - t < 7000) await wait(5); S.playing = false; return performance.now() - t; }; C.SS.ct = new Float32Array(C.SS.N); C.SS.cok = new Float32Array(C.SS.N); C.SS.n = 5000; return [await f(false), await f(true)]; });
    assert.ok(r[0] > 3000 && r[0] < 5500, "it thinks first: " + r[0]); assert.ok(r[1] > 1000 && r[1] < 2600, "after a jump: " + r[1]); assert.deepStrictEqual(errors, []);
  } finally { await b.close(); srv.close(); }
});
