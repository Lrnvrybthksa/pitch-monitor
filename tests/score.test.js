/* The score: fair on made-up singing where we know exactly what was done right and wrong. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { HTML } = require("./helpers/app");
const { serve } = require("./helpers/server");

const src = fs.readFileSync(HTML, "utf8"), { scoreTake } = new Function(src.slice(src.indexOf("  function scoCurve("), src.indexOf("  /* runs vcCore, or ptCore")) + "; return { scoreTake };")();
let seed = 3; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
/* a melody of 20 notes, sliding 80 ms into each, read every 32 ms like the live pitch */
const M = [60, 62, 64, 65, 67, 69, 67, 65, 64, 62, 60, 64, 67, 72, 71, 69, 67, 65, 64, 62], NS = []; let end = 0.5; M.forEach((m, i) => { if (i % 5 === 0) end += 0.5; const d = 0.35 + ((i * 7) % 4) * 0.2; NS.push({ m, a: end, b: end + d, i }); end += d; });
const at = (t) => { const n = NS.find((q) => t >= q.a && t < q.b); if (!n) return null; const p = NS[n.i - 1], u = t - n.a; return p && n.a - p.b < 0.01 && u < 0.08 ? p.m + (n.m - p.m) * u / 0.08 : n.m; };
function take(f, o = {}) {
  const p = [], kind = o.kind || "song"; for (let t = 0; t < end + 0.5; t += 0.0323) { const q = t - (o.late ? o.late(t) : 0), m = at(q), n = NS.find((z) => q >= z.a && q < z.b); let x = m == null ? null : f(m, t, n); if (x != null) x += 0.02 * rnd(); p.push({ t, x, r: kind === "song" ? at(t) : null, s: kind === "song" ? t : null }); }
  return scoreTake(p, { kind, oct: true, ref: at, lagSet: o.lagSet, inKey: (m) => [0, 2, 4, 5, 7, 9, 11].includes(m % 12) });
}
const same = (m) => m;

test("right singing scores near 100, in any octave, and vibrato costs nothing", () => {
  for (const [n, f] of [["plain", same], ["an octave down", (m) => m - 12], ["vibrato 5.5", (m, t) => m + 0.5 * Math.sin(2 * Math.PI * 5.5 * t)], ["wide slow vibrato", (m, t) => m + 0.8 * Math.sin(2 * Math.PI * 4.6 * t)], ["fast vibrato", (m, t) => m + 0.4 * Math.sin(2 * Math.PI * 7 * t)]]) { const r = take(f); assert.ok(r.score >= 96, n + " " + JSON.stringify(r.parts)); }
});

test("vibrato is measured right, and plain or wobbly singing isn't called vibrato", () => {
  for (const rate of [4, 4.4, 4.8, 5.2, 5.6, 6, 6.4, 6.8, 7.2, 7.6, 7.9]) for (const amp of [20, 50, 90]) { const v = take((m, t) => m + amp / 100 * Math.sin(2 * Math.PI * rate * t)).vib; assert.ok(v && Math.abs(v.rate - rate) < 0.25 && Math.abs(v.amp - amp) < amp * 0.25 + 3 && v.n === v.of, rate + " " + amp + " " + JSON.stringify(v)); }
  assert.ok(!take(same).vib); assert.ok(!take((m, t) => m + 0.4 * Math.sin(2 * Math.PI * 1.3 * t)).vib);
});

test("each kind of mistake lowers its own part, and more of it lowers it more", () => {
  const off = [10, 20, 35, 45].map((c) => take((m) => m - c / 100)); off.forEach((r, i) => { assert.ok(!i || r.score < off[i - 1].score); assert.ok(r.parts.notes > 95 && r.parts.steady > 90 && r.parts.timing > 95, JSON.stringify(r.parts)); }); assert.ok(off[0].score > 92 && off[3].score < 72); assert.ok(Math.abs(off[1].lean + 20) < 3);
  const w = take((m, t, n) => n.i % 5 === 3 ? m + 2 : m); assert.ok(w.parts.notes < 75 && w.parts.pitch > 95, JSON.stringify(w.parts));
  const wob = take((m, t) => m + 0.4 * Math.sin(2 * Math.PI * 1.3 * t)); assert.ok(wob.parts.steady < 60 && wob.parts.notes > 95);
  const late = take(same, { late: () => 0.2, lagSet: true }); assert.ok(late.parts.timing < 65 && late.parts.pitch > 95 && Math.abs(late.early - 0.2) < 0.03);
  /* a delay nobody measured may be the device, so only evenness is judged */
  assert.ok(take(same, { late: () => 0.15 }).parts.timing > 90); const un = take(same, { late: (t) => 0.2 * Math.sin(t * 0.9) }).parts.timing; assert.ok(un < 88, "uneven " + un);
  const half = take((m, t) => t < end / 2 ? m : null); assert.ok(half.score < 70 && half.sang < 0.65, JSON.stringify(half));
});

test("without a song it scores only what it can, and noise gets no score", () => {
  const f = take(same, { kind: "free" }); assert.deepStrictEqual(Object.keys(f.parts).sort(), ["pitch", "steady"]); assert.ok(f.score > 95);
  assert.ok(take((m, t, n) => n.i % 3 ? m : m + 1, { kind: "key" }).parts.notes < 90);
  const p = []; for (let t = 0; t < 20; t += 0.032) p.push({ t, x: 60 + 12 * rnd(), r: null, s: null }); assert.ok(!(scoreTake(p, { kind: "free", oct: true }).score > 0));
  assert.strictEqual(scoreTake([], { kind: "free" }), null);
});

test("the strip shows where in the song it went wrong or was left out", () => {
  const lv = (r) => [...r.strip].map((c) => c === "." ? null : c === "-" ? -1 : parseInt(c, 36) / 35), ok = lv(take(same)); assert.strictEqual(ok.length, Math.ceil(NS[19].b / 5)); assert.ok(ok.slice(0, -1).every((v) => v > 0.95), ok.join()); /* the last bit of the song may be too short to judge */
  const bad = lv(take((m, t) => t >= 5 && t < 10 ? m + 2 : m)); assert.ok(bad[1] < 0.15 && bad[0] > 0.8 && bad[2] > 0.8, bad.join());
  const gone = lv(take((m, t) => t >= 5 && t < 10 ? null : m)); assert.ok(gone[1] === -1 && gone[0] > 0.8 && gone[2] > 0.8, gone.join()); assert.strictEqual(take(same, { kind: "free" }).strip, undefined);
});

test("note starts: right on, from below or too high, and vibrato isn't taken for either", () => {
  const first = NS.filter((q) => q.i % 5 === 0).length, on = (h) => h.b[3] + h.b[4] + h.b[5], glide = (c, len) => (m, t, n) => n.i % 5 ? m : m + c / 100 * Math.max(0, 1 - (t - n.a) / len);
  const a = take(same).hit; assert.strictEqual(a.n, first); assert.strictEqual(on(a), first); assert.ok(a.t < 60, "t " + a.t);
  const lo = take(glide(-170, 0.25)).hit; assert.ok(lo.b[0] + lo.b[1] + lo.b[2] === lo.n && lo.n >= first - 1, JSON.stringify(lo)); /* a short note that never settles isn't counted */ assert.ok(lo.t > 130 && lo.t < 260, "t " + lo.t);
  const hi = take(glide(170, 0.25)).hit; assert.ok(hi.b[6] + hi.b[7] + hi.b[8] === hi.n && hi.n >= first - 1, JSON.stringify(hi)); const slow = take(glide(-170, 0.4)).hit; assert.ok(slow.t > lo.t + 50, slow.t + " " + lo.t);
  for (const ph of [0, 1.5, 3, 4.5]) { const v = take((m, t) => m + 0.5 * Math.sin(2 * Math.PI * 5.5 * t + ph)).hit; assert.ok(on(v) >= first - 1, ph + " " + JSON.stringify(v)); }
});

test("singing into the app: live score, steady vibrato, and a summary that remembers last time", async () => {
  /* long notes with vibrato, 5.5 a second and 50 cents each way */
  const sr = 48000, y = Buffer.alloc(44 + sr * 14 * 2); y.write("RIFF", 0); y.writeUInt32LE(36 + sr * 28, 4); y.write("WAVEfmt ", 8); y.writeUInt32LE(16, 16); y.writeUInt16LE(1, 20); y.writeUInt16LE(1, 22); y.writeUInt32LE(sr, 24); y.writeUInt32LE(sr * 2, 28); y.writeUInt16LE(2, 32); y.writeUInt16LE(16, 34); y.write("data", 36); y.writeUInt32LE(sr * 28, 40);
  let ph = 0; for (let i = 0; i < sr * 14; i++) { const t = i / sr, k = Math.floor(t / 2), u = t % 2, m = [57, 60, 64, 62, 57, 60, 64][k] + 0.5 * Math.sin(2 * Math.PI * 5.5 * t); ph += 440 * 2 ** ((m - 69) / 12) / sr; let v = 0; for (let h = 1; h < 9; h++) v += Math.sin(2 * Math.PI * ph * h) / h; y.writeInt16LE(Math.round(v * 6500 * Math.min(1, u / 0.03, Math.max(0, 1.8 - u) / 0.03)), 44 + i * 2); }
  const wav = path.join(os.tmpdir(), "pm-score-" + process.pid + ".wav"); fs.writeFileSync(wav, y);
  const srv = await serve(), b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + wav, "--autoplay-policy=no-user-gesture-required"] });
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 800 } }), errs = []; p.on("pageerror", (e) => errs.push(String(e))); await p.goto((srv.url || srv) + "?test"); await p.waitForFunction(() => window.PMTEST && PMTEST.score);
    for (let round = 0; round < 2; round++) {
      await p.click("#toggle"); await p.waitForTimeout(13500);
      if (!round) {
        const live = await p.evaluate(() => ({ n: +document.querySelector("#sco-live b").textContent, st: document.getElementById("st-steady").textContent, vib: document.getElementById("st-vib").textContent }));
        assert.ok(live.n >= 85, JSON.stringify(live)); assert.ok(+live.st.replace(/\D/g, "") < 15, "vibrato isn't wobble: " + live.st); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "/sco-live.png", fullPage: true });
      }
      await p.click("#toggle"); await p.waitForSelector("#rv-score:not([hidden])"); const txt = await p.textContent("#rv-score"); assert.match(txt, /Vibrato on \d+ of \d+ held notes: 5\.[3-7] a second/); assert.match(txt, round ? /last time/ : /only pitch and steadiness/); if (round && process.env.SHOT) await p.screenshot({ path: process.env.SHOT + "/sco-rv.png", fullPage: true });
    }
    assert.strictEqual(await p.evaluate(() => PMTEST.score().hist().free.length), 2); const h = await p.evaluate(() => PMTEST.score().hist().free[1].h), hn = h.b.reduce((a, c) => a + c, 0); assert.ok(hn >= 4 && hn <= 7 && h.b[3] + h.b[4] + h.b[5] >= hn - 1 && h.t < 200, "clean starts from the mic " + JSON.stringify(h));
    /* with a song playing, the notes are judged against its melody and kept under the song's name */
    await p.$eval('[data-mode="song"]', (e) => e.click()); await p.setInputFiles("#song-file", wav); await p.waitForFunction(() => !document.getElementById("song-player").hidden, null, { timeout: 60000 }); await p.waitForTimeout(300);
    await p.click("#toggle"); await p.click("#song-play"); await p.waitForTimeout(13500); await p.click("#toggle");
    const sg = await p.evaluate(() => { const L = PMTEST.score(); return { keys: Object.keys(L.hist()), w: Object.entries(L.hist()).filter((q) => q[0].startsWith("song:")).map((q) => q[1][0].w)[0], txt: document.getElementById("rv-score").hidden ? "" : document.getElementById("rv-score").textContent }; });
    assert.ok(sg.keys.some((k) => k.startsWith("song:")), JSON.stringify(sg)); assert.match(sg.txt, /Right notes\d+/); assert.match(sg.w || "", /^[0-9a-z.-]{2,3}$/);
    const ln = await p.evaluate(() => { const V = PMTEST.viz(), A = V.lines(), k = Object.keys(A)[0]; if (!k) return null; const R = V.dec(A[k].r), X = V.dec(A[k].f.l); let n = 0, on = 0; R.forEach((v, i) => { if (v > 0 && X[i] > 0) n++; }); return { k, n }; }); assert.ok(ln && ln.k.startsWith("song:") && ln.n > 60, "the take's pitch line is kept " + JSON.stringify(ln));
    /* the same recording is both the song and the singer, so both vibratos come out the same */
    const vb = await p.evaluate(() => { const H = PMTEST.score().hist(), e = H[Object.keys(H).find((q) => q.startsWith("song:"))][0]; return [e.vb, e.vo]; }); assert.ok(vb[0] && vb[1] && vb.every((v) => v[0] >= 52 && v[0] <= 58 && v[1] > 30 && v[1] < 65), "vibrato, mine and the original's " + JSON.stringify(vb));
    /* the weak spots chart knows this song is open, and its button plays the spot on repeat */
    await p.evaluate(() => { const k = "pm-score2", H = JSON.parse(localStorage.getItem(k)), s = Object.keys(H).find((q) => q.startsWith("song:")); H[s][0].w = "z5z"; localStorage.setItem(k, JSON.stringify(H)); });
    await p.click("#menu-btn"); await p.evaluate(() => { document.getElementById("prog").open = true; }); await p.click('[data-z="spots"]'); assert.strictEqual(await p.textContent("#vz-loop"), "Practice 0:05 to 0:10 on repeat"); await p.click("#vz-loop"); await p.waitForTimeout(300); assert.ok(await p.evaluate(() => document.getElementById("lp-on").checked)); assert.match(await p.textContent("#lp-a"), /0:04/); await p.click("#song-play"); assert.match(sg.txt, /Pitch\d+/); if (process.env.SHOT) { console.log("    " + sg.txt); await (await p.$("#rv-score")).screenshot({ path: process.env.SHOT + "/sco-song.png" }); } assert.deepStrictEqual(errs, []);
  } finally { await b.close(); srv.close && srv.close(); fs.unlinkSync(wav); }
});
