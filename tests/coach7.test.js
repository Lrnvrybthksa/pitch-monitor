/* The smarter coach: song spots, skills from songs, "is it working?", the weekly recap, and "I can't hear you". */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve } = require("./helpers/server"), { makeSong, wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-c7-")), file = path.join(tmp, "Mi cancion.wav"), quiet = path.join(tmp, "quiet.wav");
fs.writeFileSync(file, wav([makeSong(21, { dur: 24, mono: true }).buf.getChannelData(0)], 44100));
{ const x = new Float32Array(48000 * 6); let s = 7; for (let i = 0; i < x.length; i++) { s = (s * 16807) % 2147483647; x[i] = 0.0002 * (s / 1073741823 - 1); } fs.writeFileSync(quiet, wav([x], 48000)); }
const DAY = 864e5, c36 = (v) => Math.round(v * 35).toString(36), strip = (a) => a.map((v) => v == null ? "." : v < 0 ? "-" : c36(v)).join(""), enc = (a) => a.map((v) => v == null ? ".." : v < 0 ? "--" : ("0" + Math.round(v * 10).toString(36)).slice(-2)).join("");
const open = async (seed, o = {}) => {
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + quiet] }), c = await b.newContext({ viewport: { width: o.w || 390, height: 844 } }), p = await c.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript((q) => { if (localStorage.getItem("seeded")) return; localStorage.setItem("seeded", "1"); Object.keys(q).forEach((k) => localStorage.setItem(k, JSON.stringify(q[k]))); }, seed || {}); await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(700);
  return { p, coach: () => p.click('[data-mode="coach"]'), T: (id) => p.$eval("#" + id, (e) => e.textContent), end: async () => { await b.close(); srv.close(); assert.deepStrictEqual(errors, []); } };
};
const shot = async (p, n) => { if (process.env.VIZDIR) await p.screenshot({ path: process.env.VIZDIR + "/" + n + ".png", fullPage: true }); };
test("a hard spot from a song is in today's plan, loops the right part, and ticks off after a new take", { skip }, async () => {
  /* 24 s = 5 squares; seconds 10 to 20 are weak and sung low; an easier song and an old song are not picked */
  const T = (d, a) => ({ d: Date.now() - d * DAY, s: 60, p: { pitch: 60 }, w: strip(a) }), ref = Array(240).fill(60), low = ref.map((v, i) => i >= 100 && i < 200 ? 59.6 : 60);
  const A = await open({ "pm-score2": { "song:Mi cancion": [T(4, [0.9, 0.9, 0.5, 0.4, 0.9]), T(3, [0.9, 0.9, 0.4, 0.4, 0.9]), T(2, [0.9, null, 0.3, 0.4, 0.9])], "song:Easy": [T(2, [0.9, 0.65]), T(1, [0.9, 0.68])], "song:Old": [T(50, [0.1, 0.1]), T(49, [0.1, 0.1])], "tsax:song:Sax": [T(1, [0, 0]), T(1, [0, 0])] }, "pm-lines": { "song:Mi cancion": { at: 1, r: enc(ref), f: { d: 1, s: 60, l: enc(low) } } } });
  const one = await A.p.evaluate(() => { const s = PMTEST.co7().coSpot(); return s && [s.k, s.a, s.b, s.v, s.c, s.l]; }); assert.deepStrictEqual(one, ["song:Mi cancion", 10, 20, 40, 3, -40]);
  await A.coach(); assert.match(await A.T("co-spot"), /Mi cancion, 0:10 to 0:20.*last 3 takes: 40 out of 100, and a bit low/); await shot(A.p, "c7-spot");
  /* the song isn't saved on this device: it asks for it, and loops as soon as it's opened */
  await A.p.click("#co-spot button"); await A.p.waitForFunction(() => /Open “Mi cancion” here/.test(document.body.textContent)); await A.p.setInputFiles("#song-file", file);
  await A.p.waitForFunction(() => { const s = PMTEST.co7().song; return s.playing && s.loopOn; }, null, { timeout: 25000 }); assert.deepStrictEqual(await A.p.evaluate(() => [PMTEST.co7().song.loopA, PMTEST.co7().song.loopB]), [9.5, 20.5]);
  /* saved now: a fresh page opens it by itself */
  await A.p.waitForTimeout(400); await A.p.reload(); await A.p.waitForTimeout(800); await A.coach(); await A.p.click("#co-spot button"); await A.p.waitForFunction(() => PMTEST.co7().song.playing && PMTEST.co7().song.loopA === 9.5, null, { timeout: 25000 });
  await A.p.evaluate((w) => { const H = JSON.parse(localStorage.getItem("pm-score2")); H["song:Mi cancion"].push({ d: Date.now(), s: 70, p: { pitch: 70 }, w }); localStorage.setItem("pm-score2", JSON.stringify(H)); }, strip([null, null, 0.8, 0.6, null]));
  await A.coach(); assert.match(await A.T("co-spot"), /✅ Mi cancion.*70 out of 100 there today, up from 40/); await A.end();
});
test("skills from songs steer the plan; vibrato counts too; a singer with no takes sees nothing new", { skip }, async () => {
  const t = (i, tm) => ({ d: Date.now() - i * DAY, s: 70, p: { pitch: 82, notes: 86, timing: tm, steady: 80 }, vb: [55, 60, 40, 4, 6] }), A = await open({ "pm-score2": { "song:X": [t(3, 60), t(2, 62), t(1, 64)] } });
  const r = await A.p.evaluate(() => { const C = PMTEST.co7(), F = C.coFindings(); return { S: C.coSkills(0, Date.now()), str: F.str, ids: F.pats.map((q) => q.id), tx: F.pats[0].text, plan: C.coPlan().map((x) => x.pool) }; });
  assert.deepStrictEqual([r.S.timing, r.S.notes, r.S.vib], [62, 86, { rate: 5.5, even: 40 }]); assert.deepStrictEqual(r.ids, ["sk_timing", "vib"]); assert.match(r.tx, /^Timing is your weakest skill lately \(62 out of 100\)\. /); assert.match(r.str[0], /Right notes are your strongest skill lately: 86/); assert.deepStrictEqual(r.plan, ["warm", "time", "steady"]); await A.end();
  const B = await open(); await B.coach(); assert.ok(await B.p.isHidden("#co-spot").catch(() => true)); assert.ok(await B.p.isHidden("#co-tkbox")); assert.strictEqual(await B.p.evaluate(() => PMTEST.co7().coFindings().pats.length), 0); await B.end();
});
test("is it working: better, no change (then other exercises), and too soon to say", { skip }, async () => {
  const n = (ok) => ({ t: 9000, ok, b: 0, a: 0, j: 0, jt: 0, r: 0 }), ago = (d) => Date.now() - d * DAY, today = Math.floor(Date.now() / DAY), eh = (nm, d) => [3, 2, 1].map((i) => ({ d: ago(d) + i * 1e6, n: nm, g: "x", s: 70 }));
  const A = await open({ "pm.coach": { day: today, n: { 69: n(6390), 65: n(4500), 60: n(5400) }, eh: [...eh("Narrow vowel climb", 11), ...eh("Come in from the top", 15), ...eh("Long tone", 3)], tk: [{ k: "n69", was: 58, d: ago(12), ex: ["Narrow vowel climb"] }, { k: "n65", was: 50, d: ago(16), ex: ["Come in from the top"] }, { k: "n60", was: 55, d: ago(4), ex: ["Long tone"] }, { k: "n50", was: 10, d: ago(60), ex: ["Siren slide"] }] } });
  await A.coach(); const x = await A.T("co-tk"); assert.match(x, /A4 went from 58% to 71% in 12 days, while you practiced Narrow vowel climb \(3 rounds\)/); assert.match(x, /F4 is still around 50% after 3 rounds of Come in from the top\. I'm giving you different/); assert.match(x, /C4: 55% when we started, 60% now\. I'll check in 3 days/); assert.doesNotMatch(x, /D3/);
  assert.notStrictEqual(await A.p.evaluate(() => PMTEST.co7().coNext(["Come in from the top", "Top-down octave"], {}, "a")), "Come in from the top"); await shot(A.p, "c7-tk"); await A.end();
});
test("the weekly recap has songs, skills and what to fix", { skip }, async () => {
  const w0 = new Date(); w0.setHours(0, 0, 0, 0); w0.setDate(w0.getDate() - w0.getDay()); const at = (d) => +w0 - d * DAY + 5e7, t = (d, s, tm) => ({ d: at(d), s, p: { pitch: 80, timing: tm }, w: strip([0.9, 0.3, 0.9]) }), k = (d) => { const q = new Date(at(d)); return q.getFullYear() + "-" + ("0" + (q.getMonth() + 1)).slice(-2) + "-" + ("0" + q.getDate()).slice(-2); };
  const A = await open({ "pm.days": { [k(3)]: { sing: 12e5, good: 9e5, ex: [] } }, "pm-score2": { "song:Luna": [t(12, 60, 50), t(10, 62, 52), t(4, 70, 64), t(3, 74, 66)], free: [t(3, 88, null)] } });
  await A.coach(); const x = await A.T("co-letter"); assert.match(x, /3 takes scored\. “Luna” went up from 61 to 72\./); assert.match(x, /Timing went up from 51 to 65\./); assert.match(x, /Song spot to fix: “Luna”, 0:05 to 0:10\./); await shot(A.p, "c7-week"); await A.end();
});
test("a silent mic gets a message in exercises that wait for you, and it goes away", { skip }, async () => {
  const A = await open({ "pm.coach": { tp: { d: null } } }); await A.p.evaluate(() => { const C = PMTEST.co7(); C.coPlan(); C.CO.tp.L = [{ n: "Five-note scale", why: "x", pool: "warm" }]; }); await A.coach(); await A.p.click("#co-plan button");
  await A.p.waitForTimeout(4000); assert.strictEqual(await A.p.$("#co-mic"), null, "not too soon"); await A.p.waitForSelector("#co-mic", { timeout: 9000 }); assert.match(await A.T("co-mic"), /I can't hear you\. Check your mic/); await shot(A.p, "c7-mic");
  await A.p.click("#co-mic button"); assert.ok(await A.p.isVisible("#mic-sel")); await A.p.waitForSelector("#co-mic", { timeout: 12000, state: "attached" }); await A.p.evaluate(() => { document.getElementById("drawer").hidden = true; document.getElementById("ex-start").click(); }); await A.p.waitForSelector("#co-mic", { state: "detached", timeout: 3000 }); await A.end();
});
