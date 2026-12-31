/* The singing screen's View button: four looks, zoom and switches, changed while the song plays, and remembered. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve } = require("./helpers/server"), { makeSong, wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pm-look-")), "Uno.wav");
fs.writeFileSync(file, wav([makeSong(21, { dur: 15, mono: true }).buf.getChannelData(0)], 44100));
const box = (p, id) => p.$eval("#" + id, (e) => { const r = e.getBoundingClientRect(); return { h: r.height, w: r.width, b: r.bottom, r: r.right }; });
/* how much of the chart isn't background: decorations make this much larger */
const ink = (p) => p.evaluate(() => new Promise((res) => requestAnimationFrame(() => { const c = document.getElementById("trace"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 60) n++; res(n / (d.length / 4)); })));
for (const [name, view] of [["phone", { width: 390, height: 844 }], ["tablet", { width: 890, height: 534 }]])
  test("change the look of the singing screen while the song plays: " + name, { skip }, async () => {
    const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + file] });
    try {
      const p = await (await b.newContext({ viewport: view })).newPage(), errors = [], shot = async (n) => { if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, "look-" + n + "-" + name + ".png") }); }; p.on("pageerror", (e) => errors.push(e.message));
      const load = async () => { await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(700); await p.evaluate(() => document.querySelector('[data-mode="song"]').click()); await p.setInputFiles("#song-file", file); await p.waitForFunction(() => PMTEST.n5().song.track && !document.getElementById("song-player").hidden, null, { timeout: 30000 }); };
      await load(); await p.evaluate(() => { const t = document.getElementById("ly-text"); t.value = "[00:00.00] first line of words\n[00:05.00] second line of words\n[00:10.00] third line of words"; t.dispatchEvent(new Event("input")); t.dispatchEvent(new Event("change")); });
      /* the line being sung is in sight (it slides there when the line or the layout changes, so give it a moment) and at least this big */
      const inSight = (px) => p.waitForFunction((min) => { const e = document.querySelector("#ly-view .ly-line.on"); if (!e) return false; const a = e.getBoundingClientRect(), v = e.parentNode.getBoundingClientRect(); return a.top >= v.top - 1 && a.bottom <= v.bottom + 1 && parseFloat(getComputedStyle(e).fontSize) >= min; }, px, { timeout: 4000 });
      if (process.env.SLOW) await (await p.context().newCDPSession(p)).send("Emulation.setCPUThrottlingRate", { rate: +process.env.SLOW });
      await p.click("#sgv-go"); await p.click("#sgv-sing"); await p.waitForFunction(() => PMTEST.n5().song.playing); await p.waitForTimeout(2600);
      assert.ok(await p.$eval("#sgv-vp", (e) => e.hidden)); await p.click("#sgv-v"); assert.strictEqual(await p.$$eval("#sgv-vb button", (l) => l.length), 4); await shot("panel");
      let r = await box(p, "sgv-bar"), c = await box(p, "trace"); assert.ok(r.b <= view.height + 1 && r.r <= view.width + 1 && c.h > 80, JSON.stringify([r, c]));
      const pick = (v) => p.click('#sgv-vb [data-v="' + v + '"]'), has = (k) => p.evaluate((x) => document.body.classList.contains(x), k);
      await pick("simple"); assert.ok(await has("sv-simple")); let full = 0, calm = 0; for (let i = 0; i < 6; i++) { await pick("full"); await p.waitForTimeout(80); full += await ink(p); await pick("simple"); await p.waitForTimeout(80); calm += await ink(p); } assert.ok(calm < full * 0.8, "fewer decorations: " + calm + " vs " + full);
      await p.click("#sgv-v"); await p.waitForTimeout(200); await shot("simple");
      await p.click("#sgv-v"); await pick("note"); await p.click("#sgv-v"); await p.waitForFunction(() => /\d/.test(document.getElementById("sgv-n1").textContent) && /\d/.test(document.getElementById("sgv-n2").textContent) && document.getElementById("sgv-nt").textContent.length > 4, null, { timeout: 5000 }); await inSight(0); await shot("note"); r = await box(p, "sgv-bar"); c = await box(p, "trace"); assert.ok(r.b <= view.height + 1 && c.h > 60, JSON.stringify([r, c]));
      await p.click("#sgv-v"); await pick("words"); await p.click("#sgv-v"); await p.waitForTimeout(500); const w = await box(p, "ly-view"); c = await box(p, "trace"); assert.ok(w.h > c.h && c.h > 40, JSON.stringify([w, c])); await inSight(22); await shot("words");
      assert.ok(await p.evaluate(() => PMTEST.n5().song.playing), "the song kept playing");
      const over = await p.evaluate(async () => { const o = document.getElementById("ez-pill"); if (!o) return null; const a = o.firstChild.getBoundingClientRect(), hit = (i) => { const b = document.getElementById(i).getBoundingClientRect(); return a.top < b.bottom && b.top < a.bottom; }; return [hit("ly-view"), hit("sgv-bar")]; }); if (over) assert.deepStrictEqual(over, [false, false], "a reminder covers neither the words nor the buttons");
      await p.click("#sgv-v"); await p.selectOption("#sgv-zn", "0"); await p.selectOption("#sgv-zt", "4000"); await p.selectOption("#sgv-np", "0.25"); await p.uncheck("#sgv-map"); await p.uncheck("#sgv-rem"); assert.ok(!(await p.isVisible("#song-mini"))); assert.match(await p.$eval("#zoom-lbl", (e) => e.textContent), /1 octave/);
      await p.click("#sgv-x"); await p.waitForTimeout(300); assert.ok(!(await has("sv-words")) && !(await has("sv-nomap"))); assert.ok(!(await p.isVisible("#sgv-note")) && !(await p.isVisible("#sgv-nw")) && await p.isVisible("#song-mini"), "the page is back as it was");
      await load(); await p.click("#sgv-go"); await p.click("#sgv-v"); assert.ok(await has("sv-words")); assert.deepStrictEqual(await p.evaluate(() => ["sgv-zn", "sgv-zt", "sgv-np"].map((i) => document.getElementById(i).value).concat(document.getElementById("sgv-map").checked, document.getElementById("sgv-rem").checked)), ["0", "4000", "0.25", false, false]);
      assert.deepStrictEqual(errors, []);
    } finally { await b.close(); srv.close(); }
  });
