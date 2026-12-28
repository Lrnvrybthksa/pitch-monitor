/* Bluetooth headphones keep their music sound: which mic is asked for. The device lists are the ones Chrome (Android, Windows) and Safari give; the sound itself is a fake mic. */
const test = require("node:test"), assert = require("node:assert"), { serve } = require("./helpers/server");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const D = (id, label) => ({ kind: "audioinput", deviceId: id, label }), DEF = D("default", "Default"), OWN = D("a0", "Speakerphone"), EAR = D("a2", "Headset earpiece"), BT = D("a3", "Bluetooth headset"), WIRE = D("a1", "Wired headset");
test("bluetooth headphones", { skip: chromium ? false : "Playwright not installed" }, async (t) => {
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  /* a pretend device: names are hidden until the mic was allowed once; every request is written down */
  const open = async (list, known, prefs) => {
    const p = await (await b.newContext()).newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript(([list, known, prefs]) => {
      if (prefs) localStorage.setItem("pm.prefs", JSON.stringify(prefs)); const M = navigator.mediaDevices, real = M.getUserMedia.bind(M); window.__ask = []; window.__open = 0; let ok = known;
      M.enumerateDevices = async () => list.map((d) => ok ? d : { kind: d.kind, deviceId: "", label: "" });
      M.getUserMedia = async (c) => { const id = c.audio.deviceId ? c.audio.deviceId.exact : "default", d = list.find((x) => x.deviceId === id); window.__ask.push(id); window.__fx = [c.audio.echoCancellation, c.audio.noiseSuppression, c.audio.autoGainControl]; if (!d) throw new DOMException("gone", "OverconstrainedError"); ok = true; const s = await real({ audio: true }), k = s.getAudioTracks()[0], stop = k.stop.bind(k); window.__open++; Object.defineProperty(k, "label", { value: d.label }); k.stop = () => { window.__open--; stop(); }; return s; };
    }, [list, known, prefs || null]);
    await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(500); const go = async () => { await p.click("#toggle"); await p.waitForFunction(() => /Stop/.test(document.getElementById("toggle").textContent), null, { timeout: 8000 }); return p.evaluate(() => { const a = window.__ask.splice(0); return a.concat("open:" + window.__open); }); };
    return { p, go, stop: () => p.click("#toggle"), end: async () => { assert.deepStrictEqual(errs, []); await p.context().close(); } };
  };
  try {
    await t.test("tablet, allowed before: only the own mic is ever asked for, without call processing", async () => {
      const A = await open([DEF, OWN, EAR, BT], true); assert.deepStrictEqual(await A.go(), ["a0", "open:1"]); assert.deepStrictEqual(await A.p.evaluate(() => window.__fx), [false, false, false]); assert.match(await A.p.textContent("#pm-toast"), /own mic.*keep their music sound/); assert.ok(await A.p.evaluate(() => document.getElementById("pm-toast").getBoundingClientRect().bottom <= document.getElementById("toggle").getBoundingClientRect().top), "the Stop button stays free"); if (process.env.SHOT) await A.p.screenshot({ path: process.env.SHOT + "bt.png" });
      assert.match(await A.p.textContent("#mic-msg"), /this device's own mic/); assert.match(await A.p.$eval("#mic-sel", (e) => e.textContent), /This device's own mic.*Bluetooth headset \(music sounds like a phone call\)/);
      await A.p.evaluate(() => document.getElementById("pm-toast").remove()); await A.stop(); await A.p.waitForTimeout(200); assert.strictEqual(await A.p.evaluate(() => window.__open), 0); assert.deepStrictEqual(await A.go(), ["a0", "open:1"]); assert.strictEqual(await A.p.$("#pm-toast"), null, "said once"); await A.end();
    });
    await t.test("tablet, first time ever: changes over by itself, and next time goes straight there", async () => { const A = await open([DEF, OWN, BT], false); assert.deepStrictEqual(await A.go(), ["default", "a0", "open:1"]); await A.stop(); await A.p.waitForTimeout(200); assert.deepStrictEqual(await A.go(), ["a0", "open:1"]); await A.end(); });
    await t.test("the vocal studio records the same way", async () => { const A = await open([DEF, OWN, BT], true); await A.p.evaluate(() => { document.querySelector('[data-mode="vfx"]').click(); document.getElementById("vf-rec").click(); }); await A.p.waitForFunction(() => window.__open === 1, null, { timeout: 8000 }); assert.deepStrictEqual(await A.p.evaluate(() => window.__ask), ["a0"]); await A.end(); });
    await t.test("a mic you chose yourself is used; when it's gone, Auto takes over", async () => { const A = await open([DEF, OWN, BT], true, { micId: "a3" }); assert.deepStrictEqual(await A.go(), ["a3", "open:1"]); await A.end(); const B = await open([DEF, OWN, BT], true, { micId: "zz" }); assert.deepStrictEqual(await B.go(), ["zz", "a0", "open:1"]); await B.end(); });
    await t.test("other devices and headsets", async () => {
      const A = await open([DEF], true), r = await A.p.evaluate((L) => L.map(([ds, lab]) => { const o = PMTEST.pw().micOwn(ds, lab); return o && o.deviceId; }), [
        [[DEF, OWN, WIRE, BT]], [[DEF, OWN]], [[DEF]], [[]],
        [[D("default", "Default - Headset (WH-1000XM4 Hands-Free AG Audio)"), D("w1", "Headset (WH-1000XM4 Hands-Free AG Audio)"), D("w2", "Microphone Array (Realtek)")]], [[D("default", "Default - Headset Microphone (Realtek)"), D("w2", "Microphone Array (Realtek)")]], [[D("default", "Default - USB Microphone"), D("w1", "Headset (Buds)")]],
        [[D("i1", "AirPods"), D("i2", "iPhone Microphone")]], [[D("i2", "iPhone Microphone"), D("i1", "AirPods")], "AirPods"], [[D("i1", "AirPods")]]]); assert.deepStrictEqual(r, [null, "a0", null, null, "w2", null, null, "i2", "i2", null]); await A.end();
    });
  } finally { await b.close(); srv.close(); }
});
