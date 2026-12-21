/* Speed report (not pass/fail): opens the app in Chromium with the processor slowed down 4x (like a slower tablet),
   sings a made-up melody into a fake microphone, and reports how busy the processor is and how smooth the frames are.
   Pass a URL to measure another copy, e.g. the live site: node tests/speed-report.js https://... */
const fs = require("fs"), os = require("os"), path = require("path");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");
const { makeSong, wav } = require("./helpers/synth");

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-speed-")), mel = path.join(tmp, "melody.wav");
  fs.writeFileSync(mel, wav([makeSong(21, { mono: true, dur: 30 }).buf.getChannelData(0)], 44100));
  const srv = process.argv[2] ? null : await serve(), url = process.argv[2] || srv.url;
  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + mel] });
  const ctx = await browser.newContext({ permissions: ["microphone"], viewport: { width: 1100, height: 800 } });
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  await page.goto(url); await page.waitForTimeout(1000); await page.click("#toggle"); await page.waitForTimeout(1500);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 }); await cdp.send("Performance.enable"); await cdp.send("Profiler.enable");
  await page.evaluate(() => { window.__ft = []; let last = performance.now(); (function f(t) { window.__ft.push(t - last); last = t; requestAnimationFrame(f); })(last); });
  const m = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const a = await m(); await cdp.send("Profiler.start"); await page.waitForTimeout(6000);
  const { profile } = await cdp.send("Profiler.stop"); const z = await m(), ft = (await page.evaluate(() => window.__ft)).slice(2);
  const byId = {}; profile.nodes.forEach((n) => (byId[n.id] = n)); const self = {}; let tot = 0;
  profile.samples.forEach((id, i) => { const n = byId[id], k = n.callFrame.functionName || "(anonymous)"; self[k] = (self[k] || 0) + profile.timeDeltas[i]; tot += profile.timeDeltas[i]; });
  const busy = Object.entries(self).filter(([k]) => !/^\((idle|program|garbage collector)\)$/.test(k)).reduce((s, [, v]) => s + v, 0);
  const secs = 6, d = (k) => z[k] - a[k];
  console.log(`Speed report for ${url} (processor slowed 4x, singing a melody)`);
  console.log(`  script busy:   ${(busy / tot * 100).toFixed(0)}% of the time`);
  console.log(`  slow frames:   ${(ft.filter((x) => x > 34).length / ft.length * 100).toFixed(0)}% (over 34 ms)`);
  console.log(`  page layout:   ${(d("LayoutCount") / secs).toFixed(0)} times/s, ${(d("LayoutDuration") * 1000 / secs).toFixed(0)} ms/s`);
  console.log(`  style updates: ${(d("RecalcStyleDuration") * 1000 / secs).toFixed(0)} ms/s`);
  console.log("  busiest functions:");
  Object.entries(self).filter(([k]) => !/^\(/.test(k)).sort((p, q) => q[1] - p[1]).slice(0, 8).forEach(([k, v]) => console.log(`    ${(v / tot * 100).toFixed(1).padStart(5)}%  ${k}`));
  await browser.close(); if (srv) srv.close();
})();
