/* Live mic timing: the audio-thread tap (pm-tap.js) keeps the pitch readings coming on the audio's own schedule.
   The page is frozen for 300 ms six times while a melody is "sung" into a fake mic; with the tap, no stretch of
   singing goes unread, and the notes read are right. ?notap (the old screen-timed loop) is measured for comparison. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { serve } = require("./helpers/server");
const { wav } = require("./helpers/synth");

let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) {}

const MEL = [57, 59, 61, 62, 64, 62, 61, 59];
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pm-tap-")), "steps.wav");
{
  const sr = 48000, n = sr * 30, x = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const f = 440 * Math.pow(2, (MEL[Math.floor(i / sr / 0.25) % 8] - 69) / 12); ph += 2 * Math.PI * f / sr; x[i] = 0.5 * (Math.sin(ph) + 0.4 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph)); }
  fs.writeFileSync(file, wav([x], sr));
}

async function run(srv, q) {
  const b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + file, "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await b.newContext({ permissions: ["microphone"] }), p = await ctx.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  try {
    await p.goto(srv.url + q); await p.waitForTimeout(600);
    await p.click("#toggle"); await p.waitForTimeout(1500);
    const r = await p.evaluate(async (mel) => {
      const l0 = PMTEST.live().log.length, t0 = performance.now();
      for (let k = 0; k < 6; k++) { const e = performance.now() + 300; while (performance.now() < e) {} await new Promise((r) => setTimeout(r, 700)); }
      const L = PMTEST.live().log.slice(l0), span = performance.now() - t0;
      let gap = 0; for (let i = 1; i < L.length; i++) gap = Math.max(gap, L[i].t - L[i - 1].t);
      const v = L.filter((e) => e.m != null), onNote = v.filter((e) => mel.some((m) => Math.abs(e.m - m) < 0.5)).length;
      return { tap: PMTEST.live().tap, perSec: L.length / span * 1000, gap, onNote: onNote / Math.max(1, v.length), voiced: v.length / Math.max(1, L.length) };
    }, MEL);
    return { ...r, errs };
  } finally { await b.close(); }
}

test("live readings keep coming while the page is busy", { skip: chromium ? false : "Playwright not installed" }, async () => {
  const srv = await serve();
  try {
    const old = await run(srv, "?test&nosw&notap"), neu = await run(srv, "?test&nosw");
    console.log(`    screen-timed: ${old.perSec.toFixed(1)} readings/s, biggest gap ${Math.round(old.gap)} ms; audio-timed: ${neu.perSec.toFixed(1)}/s, biggest gap ${Math.round(neu.gap)} ms, ${(neu.onNote * 100).toFixed(1)}% on the right note`);
    assert.ok(neu.tap, "the audio-thread tap should be running");
    assert.ok(!old.tap, "?notap should turn it off");
    assert.ok(neu.gap < 80, "no stretch of singing left unread (biggest gap " + Math.round(neu.gap) + " ms)");
    assert.ok(old.gap > 200, "the freezes should show up in the old loop (else this test isn't testing anything)");
    assert.ok(neu.voiced > 0.95 && neu.onNote > 0.9, `notes read right (${neu.voiced}, ${neu.onNote})`);
    assert.deepStrictEqual(neu.errs.concat(old.errs), []);
  } finally { srv.close(); }
});
