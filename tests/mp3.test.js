/* MP3 export in a real browser: the parallel encoder (pieces on several cores, joined at the bit reservoir) must give
   the same length and the same sound as one long encode, and be faster when there are cores to spare. */
const test = require("node:test");
const assert = require("node:assert");
const { serve } = require("./helpers/server");
const { makeSong, wav } = require("./helpers/synth");

let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) {}

test("MP3 export: parallel pieces join seamlessly", { skip: chromium ? false : "Playwright not installed" }, async () => {
  const s = makeSong(9, { band: 1, dur: 60 }).buf, body = wav([s.getChannelData(0), s.getChannelData(1)], 44100);
  const srv = await serve(), browser = await chromium.launch(), page = await browser.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/test-song.wav", (r) => r.fulfill({ body, contentType: "audio/wav" }));
  try {
    await page.goto(srv.url + "?test&nosw"); /* nosw: the offline helper would bypass page.route */ await page.waitForTimeout(800);
    const r = await page.evaluate(async () => {
      const actx = new AudioContext({ sampleRate: 44100 }), song = await actx.decodeAudioData(await (await fetch("test-song.wav")).arrayBuffer());
      const n = song.length * 2, buf = actx.createBuffer(2, n, 44100); /* 2 minutes */
      for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); d.set(song.getChannelData(c), 0); d.set(song.getChannelData(c), song.length); }
      let t = performance.now(); const one = await PMTEST.mp3Wasm(buf); const tOne = performance.now() - t;
      t = performance.now(); const par = await PMTEST.toMp3(buf); const tPar = performance.now() - t;
      const u1 = new Uint8Array(await one.blob.arrayBuffer()), u2 = new Uint8Array(await par.blob.arrayBuffer());
      const d1 = (await actx.decodeAudioData(u1.slice().buffer)).getChannelData(0), d2 = (await actx.decodeAudioData(u2.slice().buffer)).getChannelData(0);
      const src = buf.getChannelData(0), lag = 1105; let worst = -99, sum = 0, cnt = 0;
      for (let i = 0; i + 1152 < n; i += 1152) {
        let e1 = 0, e2 = 0, rr = 0;
        for (let k = i; k < i + 1152; k++) { const a = d1[k + lag] - src[k], b = d2[k + lag] - src[k]; e1 += a * a; e2 += b * b; rr += src[k] * src[k]; }
        if (rr < 1e-6) continue; const d = 10 * Math.log10((e2 + 1e-12) / (e1 + 1e-12)); worst = Math.max(worst, d); sum += d; cnt++;
      }
      return { ext: par.ext, bytes1: u1.length, bytes2: u2.length, len1: d1.length, len2: d2.length, frames: PMTEST.mp3Frames(u2).length, avgDb: sum / cnt, worstDb: worst, tOne, tPar, cores: navigator.hardwareConcurrency };
    });
    console.log(`    2-min stereo: one piece ${(r.tOne / 1000).toFixed(2)} s, parallel ${(r.tPar / 1000).toFixed(2)} s on ${r.cores} cores; extra noise avg ${r.avgDb.toFixed(2)} dB, worst frame ${r.worstDb.toFixed(1)} dB`);
    assert.strictEqual(r.ext, "mp3");
    assert.strictEqual(r.len2, r.len1, "same length as one long encode");
    assert.ok(Math.abs(r.bytes2 - r.bytes1) < 2000, `size ${r.bytes2} vs ${r.bytes1}`);
    assert.ok(Math.abs(r.avgDb) < 0.3, "same sound on average");
    assert.ok(r.worstDb < 3, "no audible glitch at the joins (worst frame " + r.worstDb.toFixed(1) + " dB)");
    if (r.cores >= 3) assert.ok(r.tPar < r.tOne * 0.8, "parallel should be faster with spare cores");
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
