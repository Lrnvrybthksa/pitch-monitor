/* The coach on the page you're on: line by line advice in Compare, the three versions of a line, and singing it again into the mic. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");

const sr = 44100;
let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
const VOW = { a: [750, 1200, 2600], i: [300, 2300, 3000], u: [320, 800, 2300], e: [500, 1850, 2500], o: [480, 900, 2400] };
/* a made-up singer: words with a vowel, a note, a length and maybe an "s" or "t"; o.fs: another person's voice, o.tr: another key */
function sing(W, o = {}) {
  const y = new Float32Array(Math.round((W.reduce((s, w) => s + w.d + (w.gap || 0), 0) + 0.5) * sr)), z = [[0, 0], [0, 0], [0, 0]], on = []; let ph = 0, p = 0, g0 = 0;
  for (const w of W) {
    p += Math.round((w.gap || 0) * sr); on.push(p / sr); const L = Math.round(w.d * sr), F = VOW[w.v].map((f) => f * (o.fs || 1)), nc = Math.round(0.07 * sr);
    for (let i = 0; i < L; i++, p++) {
      const t = i / sr; ph = (ph + 440 * 2 ** ((w.m + (w.e || 0) + (o.tr || 0) + 0.25 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t * 4) - 69) / 12) / sr) % 1;
      const g = ph < 0.6 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.6)) : Math.cos(Math.PI * (ph - 0.6) / 0.8); let v = (g - g0) * 8 + 0.02 * rnd(), s = 0; g0 = g;
      if (w.c && i < nc) v = w.c === "s" ? rnd() * 1.2 : rnd() * (i > nc * 0.7 ? 1.5 : 0.02);
      F.forEach((f, k) => { const r = Math.exp(-Math.PI * (80 + k * 40) / sr), q = v + 2 * r * Math.cos(2 * Math.PI * f / sr) * z[k][0] - r * r * z[k][1]; z[k][1] = z[k][0]; z[k][0] = q; s += q * (1 - r) * (1 - k * 0.25); });
      y[p] = s * 0.45 * Math.min(1, t / 0.015, (w.d - t) / 0.03) + rnd() * 0.0004;
    }
  }
  return { y, on };
}
const NOTES = [60, 62, 64, 64, 62, 60, 67, 65, 64, 62, 60, 69, 67, 65, 64, 65, 67, 72, 71, 69, 67, 64, 62, 60], E = [0.3, -0.35, 0.2, 0.4, -0.25, 0.1, -0.4, 0.3];
const WORDS = NOTES.map((m, i) => ({ v: "aieouaeiouaieoaiueoaieou"[i], m, d: 0.3 + ((i * 7) % 5) * 0.09, c: ["s", "", "t", "", "s", "t", "", ""][i % 8], gap: i % 6 ? 0 : 0.7 }));
const loose = (f, k) => WORDS.map((w, i) => ({ ...w, e: E[i % 8], d: w.d * (1 + f * E[(i * 3 + k) % 8]), gap: w.gap ? w.gap + f * 1.2 * E[(i + k) % 8] : 0 }));
function wavFile(name, x) {
  const f = path.join(os.tmpdir(), "pmcoach-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
/* line 2 comes in 0.3 s late, line 3 has two wrong notes, line 4 is flat */
const orig = wavFile("vocals", sing(WORDS).y), badW = WORDS.map((w, i) => ({ ...w, gap: i === 6 ? 1 : i === 12 ? 0.4 : w.gap, m: w.m + (i === 13 || i === 15 ? 2 : 0), e: i >= 18 ? -0.3 : 0 })), mine = wavFile("cover", sing(badW, { fs: 1.1 }).y);
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(files) {
  const srv = await serve(), br = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); });
  const cx = await br.newContext({ permissions: ["microphone"], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), p = await cx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const c = window.__mic = window.__mic || new AudioContext({ sampleRate: 44100 }); await c.resume(); window.__out = c.createMediaStreamDestination(); return window.__out.stream; }; window.__sing = (a) => { const b = __mic.createBuffer(1, a.length, 44100); b.getChannelData(0).set(a); const s = __mic.createBufferSource(); s.buffer = b; s.connect(__out); s.start(); }; });
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m); await tab("compare");
  if (files) { await p.setInputFiles("#cp-f1", files[0]); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent), null, { timeout: 30000 }); await p.setInputFiles("#cp-f2", files[1]); await p.waitForSelector("#cp-tabs", { state: "visible", timeout: 30000 }); await p.click("#cptb-fix"); }
  const shot = async (n) => { if (process.env.SHOT) await (await p.$("#cp-coach")).screenshot({ path: process.env.SHOT + n + ".png" }); };
  return { p, errs, tab, shot, say: () => p.textContent("#pg-say") };
}

test("Compare: the coach finds the weak lines, says what's wrong, and lets me hear and sing them", async () => {
  const { p, errs, shot, say } = await open([orig, mine]);
  /* from the round coach button */
  await p.click("#co-bub"); await p.click("#co-page"); await p.waitForSelector("#pg-fit", { timeout: 30000 }); assert.strictEqual(await p.$("#co-pop"), null); await shot("a");
  const L = await p.evaluate(() => PMTEST.vf().PGC.S.L.map((l) => ({ ra: l.ra, sc: l.sc, why: l.why })));
  if (process.env.DBG) console.log(JSON.stringify(L, null, 1)); assert.strictEqual(L.length, 4); assert.ok(L.every((x, i) => !i || L[i - 1].sc <= x.sc)); const T = L.slice().sort((a, b) => a.ra - b.ra), kinds = T.map((l) => l.why.map((w) => w[0]));
  assert.deepStrictEqual(kinds[0], [], "line 1 was sung right"); assert.strictEqual(kinds[1][0], "late"); assert.match(T[1].why[0][2], /0\.3 s late/); assert.strictEqual(kinds[2][0], "note"); assert.strictEqual(kinds[3].filter((k) => /flat/.test(k)).length > 0, true, kinds[3].join());
  /* the wrong note is named by both notes */
  assert.match(T[2].why[0][2], /you sing \S+ and it should be \S+\./);
  /* three versions of the same line, switching at once */
  await p.click("#pg-raw"); await p.waitForFunction(() => PMTEST.vf().PGC.P); const gains = () => p.evaluate(() => { const g = PMTEST.vf().PGC.P.g; return ["orig", "raw", "fit"].map((k) => Math.round(g[k].gain.value)); }); await p.waitForTimeout(200); assert.deepStrictEqual(await gains(), [0, 1, 0]); await p.click("#pg-fit"); await p.waitForTimeout(200); assert.deepStrictEqual(await gains(), [0, 0, 1]); await p.click("#pg-orig"); await p.waitForTimeout(200); assert.deepStrictEqual(await gains(), [1, 0, 0]);
  /* the corrected one really is closer to the original than what I sang, on every weak line */
  const better = await p.evaluate(async () => { const X = PMTEST.vf(), S = X.PGC.S, out = []; const pitch = (b, at, d) => { const x = b.getChannelData(0), r = b.sampleRate, o = Math.round(at * r), n = Math.round(d * r), y = x.subarray(o, o + n); let best = 0, bl = 1; for (let k = Math.round(r / 900); k < r / 100; k++) { let s = 0; for (let i = 0; i + k < n; i += 2) s += y[i] * y[i + k]; s /= n - k; if (s > best * 1.02) { best = s; bl = k; } } return 12 * Math.log2(r / bl / 440) + 69; }; for (const l of S.L.slice(0, 3)) { const C = l.clips; if (!C) continue; let a = 0, b = 0; for (let t = 0.3; t < C.len - 0.6; t += 0.1) { const o = pitch(C.orig, t, 0.05), f = (x) => { const d = x - o; return Math.min(2, Math.abs(d - 12 * Math.round(d / 12))); }; a += f(pitch(C.raw, t, 0.05)); b += f(pitch(C.fit, t, 0.05)); } out.push([a, b]); } return out; });
  assert.ok(better.length && better.every((x) => x[1] < x[0] * 0.75), JSON.stringify(better));
  /* slow, next, stop, and the big player takes over cleanly */
  await p.click("#pg-slow"); await p.waitForFunction(() => PMTEST.vf().PGC.P && PMTEST.vf().PGC.P.C.sp === 0.75); await p.click("#pg-next"); assert.strictEqual(await p.evaluate(() => PMTEST.vf().PGC.S.k), 1); await p.waitForFunction(() => PMTEST.vf().PGC.P); await p.evaluate(() => document.getElementById("cp-play").click()); await p.waitForFunction(() => PMTEST.vf().CP.playing && !PMTEST.vf().PGC.P); await p.evaluate(() => document.getElementById("cp-play").click()); await p.click("#pg-slow");
  /* sing the line with the wrong notes again: right this time, then nothing at all */
  const k = await p.evaluate(() => PMTEST.vf().PGC.S.L.findIndex((l) => l.why[0] && l.why[0][0] === "note")); await p.click("#pg-l" + k); await p.click("#pg-try"); await p.waitForFunction(() => /Your turn/.test(document.getElementById("pg-say").textContent)); const line = sing(WORDS.slice(12, 18).map((w, i) => ({ ...w, gap: 0 })), { fs: 1.1 }).y;
  await p.evaluate((s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); __sing(new Float32Array(u.buffer)); }, Buffer.from(line.buffer).toString("base64")); await p.waitForFunction(() => /right note \d+%/.test(document.getElementById("pg-say").textContent), null, { timeout: 15000 });
  const r = await p.evaluate(() => { const l = PMTEST.vf().PGC.S.L[PMTEST.vf().PGC.S.k]; return [l.base, l.tries[0]]; }); if (process.env.DBG) console.log(r, await say()); assert.ok(r[0] < 80 && r[1] > r[0] + 10 && r[1] > 80, "was " + r[0] + ", now " + r[1]); await shot("b");
  await p.click("#pg-try"); await p.waitForFunction(() => /didn't hear you/.test(document.getElementById("pg-say").textContent), null, { timeout: 15000 }); assert.deepStrictEqual(errs, []);
});

test("Guide me plays the versions in turn and then listens; leaving the page stops everything", async () => {
  const { p, errs, tab } = await open([orig, mine]); await p.click("#cp-coachgo"); await p.waitForSelector("#pg-guide", { timeout: 30000 }); await p.click("#pg-guide"); const seen = await p.evaluate(() => new Promise((ok) => { const L = [], iv = setInterval(() => { const t = document.getElementById("pg-say").textContent; if (L[L.length - 1] !== t) L.push(t); if (/Your turn/.test(t)) { clearInterval(iv); ok(L); } }, 40); }));
  const at = (x) => seen.findIndex((t) => x.test(t)); assert.ok(at(/1 of 4: the original/) >= 0 && at(/2 of 4: you, as/) > at(/1 of 4/) && at(/3 of 4: you, corrected/) > at(/2 of 4/) && at(/4 of 4: the original/) > at(/3 of 4/), seen.join(" | "));
  await tab("free"); assert.deepStrictEqual(await p.evaluate(() => [PMTEST.vf().PGC.P, PMTEST.vf().PGC.T]), [null, null]); assert.deepStrictEqual(errs, []);
});

test("the arrows follow the voice that's heard: the original, mine, and mine corrected", async () => {
  const { p, errs } = await open([orig, mine]), pic = async (n) => { if (process.env.SHOT) await (await p.$("#cp-canvas")).screenshot({ path: process.env.SHOT + n + ".png" }); }; await p.click("#cp-coachgo"); await p.waitForSelector("#pg-fit", { timeout: 30000 });
  const k = await p.evaluate(() => PMTEST.vf().PGC.S.L.findIndex((l) => l.why[0] && l.why[0][0] === "note")); await p.click("#pg-l" + k); await p.click("#pg-orig"); await p.waitForFunction(() => { const S = PMTEST.vf().PGC.S, l = S.L[S.k]; return PMTEST.vf().PGC.P && l.ft && l.ft.m.length; }, null, { timeout: 20000 });
  /* each arrow against the pitch really in that voice's sound, all through the line */
  const r = await p.evaluate(() => {
    const X = PMTEST.vf(), S = X.PGC.S, P = X.PGC.P, C = P.C, l = S.L[S.k], out = {}, pitch = (b, at, d) => { const x = b.getChannelData(0), r = b.sampleRate, o = Math.round((at - d / 2) * r), n = Math.round(d * r), y = x.subarray(o, o + n); let e = 0; for (const v of y) e += v * v; if (e / n < 1e-4) return null; let best = 0, bl = 1; for (let k = Math.round(r / 900); k < r / 100; k++) { let s = 0; for (let i = 0; i + k < n; i += 2) s += y[i] * y[i + k]; s /= n - k; if (s > best * 1.02) { best = s; bl = k; } } return 12 * Math.log2(r / bl / 440) + 69; };
    for (const v of ["orig", "raw", "fit"]) { let ok = 0, n = 0; for (let t = 0.25; t < C.len - 0.6; t += 0.05) { const a = X.pgVoices(C.from + t), m = pitch(C[v], t, 0.05); if (!a || a.v[v] == null || m == null) continue; const d = m - (v === "orig" ? 0 : l.key) - a.v[v]; n++; if (Math.abs(d - 12 * Math.round(d / 12)) < 0.6) ok++; } out[v] = [n, ok / n]; }
    let apart = 0; for (let t = 0.25; t < C.len - 0.6; t += 0.05) { const a = X.pgVoices(C.from + t); if (a && a.v.raw != null && a.v.fit != null) apart = Math.max(apart, Math.abs(a.v.raw - a.v.fit)); } out.apart = apart; return out;
  });
  for (const v of ["orig", "raw", "fit"]) assert.ok(r[v][0] > 15 && r[v][1] > 0.8, v + " " + JSON.stringify(r)); assert.ok(r.apart > 0.8, "mine and mine corrected are apart where the note was wrong");
  const on = () => p.evaluate(() => { const X = PMTEST.vf(), v = X.pgVoices(X.PGC.P.C.from + 0.5); return v && v.on; });
  for (const v of ["raw", "fit", "orig"]) { await p.click("#pg-" + v); assert.strictEqual(await on(), v); await p.waitForTimeout(900); await pic("arrow-" + v); } await p.click("#pg-slow"); await p.waitForFunction(() => PMTEST.vf().PGC.P && PMTEST.vf().PGC.P.C.sp === 0.75); assert.strictEqual(await on(), "orig"); assert.match(await p.textContent("#pg-say"), /big arrow is the voice you hear/); await p.click("#pg-slow"); await p.waitForFunction(() => PMTEST.vf().PGC.P && PMTEST.vf().PGC.P.C.sp === 1);
  /* Guide me: the big arrow changes voice along with the sound */
  await p.click("#pg-stop"); await p.click("#pg-guide"); const seen = await p.evaluate(() => new Promise((ok) => { const L = [], iv = setInterval(() => { const X = PMTEST.vf(), P = X.PGC.P; if (P && P.steps) { const v = X.pgVoices(P.C.from + 0.5); if (v && L[L.length - 1] !== v.on) L.push(v.on); } else if (L.length) { clearInterval(iv); ok(L); } }, 40); })); assert.deepStrictEqual(seen, ["orig", "raw", "fit", "orig"]);
  /* stopped: back to the usual chart */
  await p.evaluate(() => document.getElementById("pg-stop") && document.getElementById("pg-stop").click()); assert.strictEqual(await p.evaluate(() => PMTEST.vf().pgVoices(1)), null); assert.deepStrictEqual(errs, []);
});

test("Play both: the original has its own arrow, named when we're apart and small when it's muted", async () => {
  const { p, errs } = await open([orig, mine]); await p.evaluate(() => { window.__tx = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { if (this.canvas.id === "cp-canvas" && /^(Original|Mine)$/.test(t)) __tx.push(t); return f.apply(this, arguments); }; document.getElementById("cp-play").click(); });
  await p.waitForFunction(() => PMTEST.vf().CP.playing); const run = (ms) => p.evaluate(async (ms) => { const X = PMTEST.vf(), CP = X.CP, out = []; __tx = []; const t = performance.now(); while (performance.now() - t < ms && CP.playing) { await new Promise(requestAnimationFrame); const s = CP.from + ac() - CP.startAt, i = Math.round(s / CP.hop), d = X.cpDuo(i); if (d) out.push([d.m, CP.ta[i] === undefined ? null : CP.ta[i], d.o, d.b]); } return { out, tx: [...new Set(__tx)].sort() }; function ac() { return PMTEST.kb().ac().currentTime; } }, ms);
  /* all through the song it's on the original's note, and both names show up where I sang something else */
  let r = await run(7000); const sung = r.out.filter((x) => x[1] != null); assert.ok(sung.length > 20 && sung.every((x) => x[0] === x[1] && x[2] && x[3]), sung.length + ""); assert.deepStrictEqual(r.tx, ["Mine", "Original"]);
  if (process.env.SHOT) { const u = await p.evaluate(async () => { const b = document.getElementById("cp-play"), c = document.getElementById("cp-canvas"); if (PMTEST.vf().CP.playing) b.click(); __tx = []; b.click(); for (let i = 0; i < 900 && !__tx.includes("Original"); i++) await new Promise(requestAnimationFrame); return c.toDataURL(); }); fs.writeFileSync(process.env.SHOT + "both.png", Buffer.from(u.split(",")[1], "base64")); }
  /* muted: no name, and no name for me either when I'm the one that's muted */
  const vol = (id, v) => p.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("input")); }, [id, v]); const again = () => p.evaluate(() => { const b = document.getElementById("cp-play"); if (PMTEST.vf().CP.playing) b.click(); b.click(); }).then(() => p.waitForFunction(() => PMTEST.vf().CP.playing));
  await vol("cp-v1", 0); await again(); r = await run(6500); assert.ok(r.out.every((x) => !x[2] && x[3])); assert.ok(!r.tx.includes("Original"), r.tx.join()); await vol("cp-v1", 100); await vol("cp-v2", 0); await again(); r = await run(6500); assert.ok(r.out.every((x) => x[2] && !x[3])); assert.deepStrictEqual(r.tx, ["Original"]);
  await p.evaluate(() => document.getElementById("cp-play").click()); assert.strictEqual(await p.evaluate(() => PMTEST.vf().cpDuo(100)), null); assert.deepStrictEqual(errs, []);
});

test("two different songs still get pitch-line advice; other pages say what they can see, or what to do first", async () => {
  const other = wavFile("other", sing([57, 59, 57, 64, 61, 56, 59, 66, 57, 61, 63, 56, 60, 62, 58, 65].map((m, i) => ({ v: "aoiue"[i % 5], m, d: 0.3 + 0.1 * (i % 4), c: "st"[i % 2], gap: i % 3 ? 0 : 0.5 }))).y), { p, errs, tab } = await open();
  await p.click("#co-bub"); await p.click("#co-page"); assert.match(await p.textContent("#co-look"), /Load the original and your cover/);
  await p.setInputFiles("#cp-f1", orig); await p.waitForFunction(() => /Original ready/.test(document.getElementById("cp-msg").textContent), null, { timeout: 30000 }); await p.setInputFiles("#cp-f2", other); await p.waitForSelector("#cp-tabs", { state: "visible", timeout: 30000 }); await p.evaluate(() => { const e = document.getElementById("co-pop"); if (e) e.remove(); }); await p.click("#cptb-fix"); await p.click("#cp-coachgo"); await p.waitForFunction(() => PMTEST.vf().PGC.S, null, { timeout: 30000 });
  const S = await p.evaluate(() => { const S = PMTEST.vf().PGC.S; return [S.rough, !!S.fit, S.L.length]; }); assert.ok(S[0] && !S[1] && S[2] > 0, JSON.stringify(S)); assert.ok(await p.isDisabled("#pg-fit")); assert.match(await p.textContent("#cp-coach"), /Pull the singer out/);
  for (const m of ["song", "vfx", "exercise", "free", "ear"]) { await tab(m); await p.evaluate(() => document.getElementById("co-bub").click()); await p.evaluate(() => document.getElementById("co-page").click()); assert.ok((await p.textContent("#co-look")).length > 30, m); }
  assert.deepStrictEqual(errs, []);
});
