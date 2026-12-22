/* Coach, part 3: plan from Claude, timing, song goals, weekly letter, feel check, then-and-now clips, spoken tips, guided practice. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve } = require("./helpers/server"), { makeSong, wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", sr = 48000, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-c3-"));
const mic = path.join(tmp, "mic.wav"), file = path.join(tmp, "my song.wav");
{ const x = new Float32Array(sr * 12); let ph = 0; for (let i = 0; i < x.length; i++) { ph += 2 * Math.PI * 220 / sr; if ((i / sr) % 3 < 2.4) for (let k = 1; k < 7; k++) x[i] += 0.15 * Math.sin(k * ph) / k; } fs.writeFileSync(mic, wav([x], sr)); }
fs.writeFileSync(file, wav([makeSong(21, { dur: 24, mono: true }).buf.getChannelData(0)], 44100));
/* a stand-in voice that writes down what it was asked to say */
const voice = () => { window.__said = []; Object.defineProperty(window, "speechSynthesis", { value: { speak(u) { if (u.text.trim()) window.__said.push(u.text); setTimeout(() => { u.onstart && u.onstart(); setTimeout(() => u.onend && u.onend(), 60); }, 5); }, cancel() {}, getVoices() { return []; } } }); };

test("coach, part 3", { skip }, async (t) => {
  const srv = await serve(), browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + mic] });
  const ctx = await browser.newContext({ permissions: ["microphone"], viewport: { width: 430, height: 900 } }), p = await ctx.newPage(), errors = [];
  p.on("pageerror", (e) => errors.push(e.message)); p.on("dialog", (d) => d.accept()); await p.addInitScript(voice);
  const tab = (k) => p.evaluate((k) => { document.querySelector('[data-mode="coach"]').click(); document.querySelector('[data-cot="' + k + '"]').click(); }, k);
  const shot = async (n, sel) => { if (process.env.SHOT) { if (sel) await p.$eval(sel, (e) => e.scrollIntoView({ block: "start" })); await p.screenshot({ path: process.env.SHOT + n + ".png" }); } };
  try {
    await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(500);

    await t.test("reads a plan in the asked format", async () => {
      const r = await p.evaluate(() => PMTEST.co3().plParse("Great work today!\n\n```\nPLAN\nDAY 2026-12-23 | 19:30 | Low notes\n- Breathing: Hiss timer | 3 min | - | steady air\n- Short high holds | 5 min | start A3 | build up slowly\n- Song: No Se Tu | 8 min\nDAY 2026-12-24\n- Rest day\nFOCUS: Hum A3 before you sing it.\n```", new Date(2026, 11, 22, 12)));
      assert.deepStrictEqual(Object.keys(r.days), ["2026-12-23", "2026-12-24"]); const d = r.days["2026-12-23"];
      assert.strictEqual(d.time, "19:30"); assert.strictEqual(d.theme, "Low notes");
      assert.deepStrictEqual(d.items.map((x) => [x.t, x.id || x.n, x.min, x.r]), [["br", "hiss", 3, undefined], ["ex", "Short high holds", 5, 57], ["song", "No Se Tu", 8, undefined]]);
      assert.strictEqual(d.items[1].why, "build up slowly"); assert.strictEqual(r.days["2026-12-24"].items[0].n, "Rest day"); assert.strictEqual(r.focus, "Hum A3 before you sing it.");
    });
    await t.test("reads a loosely written plan too", async () => {
      const r = await p.evaluate(() => PMTEST.co3().plParse("Here's your week:\n**Wednesday:** Lip trill fifth slide (3 min), then Quick octave hops (5 min) from G3\n**Friday (Dec 25)**\n1. Calm breath – 2 minutes\n2. Narrow vowel climb\nYou're doing well with the rest of it.", new Date(2026, 11, 22, 12)));
      assert.deepStrictEqual(Object.entries(r.days).map(([k, d]) => [k, d.items.map((x) => (x.n || x.id) + " " + x.min + (x.r ? " " + x.r : ""))]), [["2026-12-23", ["Lip trill fifth slide 3", "Quick octave hops 5 55"]], ["2026-12-25", ["box 2", "Narrow vowel climb 5"]]]);
      assert.strictEqual(await p.evaluate(() => PMTEST.co3().plParse("Nice job, keep singing and rest well!", Date.now()).n), 0);
    });
    await t.test("timing: late, early, uneven, on time", async () => {
      const r = await p.evaluate(() => { const C = PMTEST.co3(), hop = 0.01, tr = []; for (let i = 0; i < 3000; i++) tr.push(i % 300 < 220 ? 60 : null);
        const go = (f, sp) => { const pts = []; let w = 1e6; for (let k = 0; k < 10; k++) for (let x = 0; x < 1.8; x += 0.03) pts.push({ st: k * 3 + (f(k) + 0.04) * (sp || 1) + x, w: w + (k * 3 + x) * 1000, sp: sp || 1 }); return C.rtStudy(pts, tr, hop); };
        return [go(() => 0.2), go(() => -0.18), go((k) => k % 2 ? 0.3 : -0.25), go(() => 0.02), go(() => 0.2, 0.75)].map((x) => [x.n, x.med, C.rtWord(x).text.slice(0, 32)]); });
      assert.ok(Math.abs(r[0][1] - 0.2) < 0.03 && /late/.test(r[0][2]), JSON.stringify(r)); assert.ok(Math.abs(r[1][1] + 0.18) < 0.03 && /early/.test(r[1][2]), JSON.stringify(r)); assert.match(r[2][2], /uneven/); assert.match(r[3][2], /good/); assert.ok(Math.abs(r[4][1] - 0.2) < 0.03, "slowed-down song: real seconds");
    });
    await t.test("hoarse days are counted; two weeks points to a doctor", async () => {
      assert.deepStrictEqual(await p.evaluate(() => { const F = PMTEST.co3().feelRun, n = new Date(2026, 5, 20, 9).getTime(); return [F({ "2026-06-20": "sore" }, n), F({ "2026-06-20": "sore", "2026-06-06": "sore" }, n), F({ "2026-06-20": "sore", "2026-06-15": "good", "2026-06-06": "sore" }, n), F({}, n)]; }), [1, 15, 1, 0]);
    });
    await t.test("weekly letter: better, slipped, one focus", async () => {
      const L = await p.evaluate(() => PMTEST.co3().letWrite({ sing: 30 * 6e4, good: 24 * 6e4, days: 4, pct: 80 }, { sing: 6e5, good: 4e5, days: 2, pct: 67 }, { 57: 50, 60: 80, 64: 70 }, { 57: 72, 60: 81, 64: 55 }, { weak: [{ text: "x", m: 64, kind: "flat" }], pats: [] }));
      assert.match(L.hi, /4 days, about 30 minutes, 80% on pitch/); assert.match(L.up, /A3 \(50% → 72%\)/); assert.match(L.down, /E4 \(70% → 55%\)/); assert.strictEqual(L.ex, "Narrow vowel climb");
      const n = await p.evaluate(() => { const C = PMTEST.co3(), d = new Date(); d.setDate(d.getDate() - d.getDay() - 3); C.days[C.dKey(d)] = { sing: 6e5, good: 42e4, ex: [] }; delete C.CO.letWk; C.CO.letters.length = 0; C.letCheck(); C.letCheck(); return C.CO.letters.length; });
      assert.strictEqual(n, 1, "one letter a week"); await tab("over"); assert.match(await p.$eval("#co-letter", (e) => e.textContent), /You sang on 1 day.*focus/s);
      assert.match(await p.$eval("#co-nudge", (e) => e.textContent), /connect your Claude coach/); await shot("over", "#co-top");
    });
    await t.test("paste the reply, save it, and guided practice runs that plan out loud", async () => {
      await tab("chat"); const day = await p.evaluate(() => PMTEST.co3().dKey(new Date()));
      await p.fill("#pl-in", "PLAN\nDAY " + day + " | 19:00 | Easy\n- Short high holds | 2 min | start G3 | build up\n- Breathing: Hiss timer | 1 min\nFOCUS: Hum first."); await shot("import", "#pl-in"); await p.click("#pl-save");
      assert.match(await p.$eval("#co-day", (e) => e.textContent), /Short high holds/); await tab("over"); await p.waitForFunction(() => /from your plan for today/.test(document.getElementById("dp-card").textContent));
      assert.match(await p.$eval("#co-top", (e) => e.textContent), /Hum first/); await p.click("#dp-go"); await p.waitForFunction(() => PMTEST.co3().DP.live, null, { timeout: 15000 });
      assert.strictEqual(await p.$eval("#root-sel", (e) => +e.value), 55, "starts on the note the coach asked for"); assert.match((await p.evaluate(() => __said)).join(" "), /First: Short high holds/);
      await p.waitForTimeout(1500); await shot("guided"); await p.click("#dp-next"); await p.waitForFunction(() => document.getElementById("br-go").textContent === "Stop", null, { timeout: 15000 });
      await p.evaluate(() => PMTEST.co3().DP.steps.forEach((s) => { s.used = s.s + 60; })); await p.waitForFunction(() => !PMTEST.co3().DP.on, null, { timeout: 20000 });
      assert.ok(await p.evaluate((d) => PMTEST.co3().CO.plans[d].items.every((x) => x.done), day), "ticked off on the calendar");
    });
    await t.test("tired and hoarse days get a different session", async () => {
      const S = await p.evaluate(async () => { const C = PMTEST.co3(), k = C.dKey(new Date()), out = {}; delete C.CO.plans[k]; for (const f of ["", "ok", "sore"]) { if (f) C.CO.feel[k] = f; else delete C.CO.feel[k]; out[f || "none"] = (await C.dpPlan()).map((x) => x.k + ":" + x.n); } C.CO.set.min = 30; delete C.CO.feel[k]; out.long = (await C.dpPlan()).reduce((a, x) => a + x.s, 0) / 60; C.CO.set.min = 10; return out; });
      assert.ok(S.ok.every((x) => !/high|octave/i.test(x)), JSON.stringify(S)); assert.ok(S.sore.every((x) => /^(br|tab):/.test(x)), JSON.stringify(S)); assert.ok(S.none.length >= 4); assert.ok(S.long > 26 && S.long < 34, "30 min choice: " + S.long);
    });
    await t.test("then and now: record, keep, survive a reload", async () => {
      await tab("voice"); await p.fill("#tn-ph", "My phrase"); for (let i = 0; i < 2; i++) { await p.click("#tn-go"); await p.waitForFunction(() => document.getElementById("tn-go").textContent === "Stop recording", null, { timeout: 10000 }); await p.waitForTimeout(2500); await p.click("#tn-go"); await p.waitForFunction((n) => document.querySelectorAll("#tn-list button").length >= n, i ? 5 : 2, { timeout: 20000 }); }
      const x = await p.$eval("#tn-list", (e) => e.textContent); assert.match(x, /Play the first, then the newest/); assert.match(x, /% in tune/); await shot("then", "#tn-ph"); await p.reload(); await p.waitForTimeout(400); await tab("voice"); await p.waitForFunction(() => document.querySelectorAll("#tn-list button").length >= 5);
    });
    await t.test("song goal: parts, progress, ready", async () => {
      await p.$eval('[data-mode="song"]', (e) => e.click()); await p.setInputFiles("#song-file", file); await p.waitForFunction(() => !document.getElementById("song-player").hidden, null, { timeout: 60000 }); await p.waitForTimeout(300);
      await p.evaluate(() => PMTEST.sm().smSet([{ a: 0, b: 12, name: "Verse" }, { a: 12, b: PMTEST.sm().song.dur, name: "Chorus" }], true)); await tab("song"); await p.click("#goal-set");
      assert.match(await p.$eval(".goal", (e) => e.textContent), /28 days left.*0 of 2 parts ready.*sung through 0 of 3/); await shot("goal", "#co-goals");
      const r = await p.evaluate(() => { const G = PMTEST.co3().goalStat, now = new Date(2026, 5, 1, 9).getTime(), secs = [{ a: 0, b: 12, name: "Verse" }, { a: 12, b: 24, name: "Chorus" }], h = (v, c) => ({ d: now, s: [[0, 12, v], [12, 24, c]] }), g = { date: "2026-06-11" };
        const A = G({ secs, hist: [h(80, 50)] }, g, now), B = G({ secs, hist: [h(80, 90), h(85, 90), h(88, 90)] }, g, now); return [A.days, A.left[0].label, A.ready, B.ready, B.runs]; });
      assert.deepStrictEqual(r, [10, "Chorus", false, true, 3]);
      const s = await p.evaluate(() => { const tr = []; for (let i = 0; i < 12000; i++) tr.push(i % 700 < 640 ? 60 : null); return PMTEST.co3().goalSplit(tr, 0.01, 120).map((x) => x.b - x.a); });
      assert.ok(s.length >= 4 && s.length <= 6 && s.every((x) => x >= 10 && x <= 40), JSON.stringify(s));
      assert.match(await p.evaluate(() => PMTEST.co3().clText()), /Song goals:\n- my song.*\n[\s\S]*PLAN\nDAY 2026/);
    });
    await t.test("a device with no voice doesn't hang", async () => {
      const ms = await p.evaluate(async () => { const C = PMTEST.co3(); C.CO.set.say = "all"; speechSynthesis.speak = () => {}; const t = performance.now(); await C.say("Hello"); C.CO.set.say = "guided"; return performance.now() - t; });
      assert.ok(ms < 2500, ms); assert.strictEqual(await p.evaluate(() => PMTEST.co3().sayClean("✅ F♯4 — a bit flat (-20¢), 85%")), "F sharp 4 , a bit flat (-20 cents), 85 percent");
    });
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); srv.close(); }
});
