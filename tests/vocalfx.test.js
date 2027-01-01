/* Vocal studio, new effects: parts of a track, your own effects, echo in time, movement (off on tablets), voice size, moments,
   the robot choir, and music that makes room. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { HTML } = require("./helpers/app");
const { serve } = require("./helpers/server");

const src = fs.readFileSync(HTML, "utf8"), sr = 44100;
const W = new Function(src.slice(src.indexOf("  function ptCore("), src.indexOf("  /* runs vcCore, or ptCore")) + "; return { ptCore: ptCore, vocCore: vocCore, chdCore: chdCore };")();
let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
/* a made-up singer: a buzzing source through three vowel resonances, with vibrato */
function sing(notes) {
  const y = new Float32Array(Math.round(notes.reduce((s, x) => s + x.d, 0) * sr)), F = [700, 1200, 2600], z = F.map(() => [0, 0]); let ph = 0, p = 0, g0 = 0;
  for (const N of notes) for (let i = 0, L = Math.round(N.d * sr); i < L; i++, p++) {
    const t = i / sr; ph = (ph + 440 * 2 ** ((N.m + (N.e || 0) + 0.25 * Math.sin(2 * Math.PI * 5.5 * t) - 69) / 12) / sr) % 1;
    const g = ph < 0.6 ? 0.5 * (1 - Math.cos(Math.PI * ph / 0.6)) : Math.cos(Math.PI * (ph - 0.6) / 0.8), v = (g - g0) * 8 + 0.01 * rnd(); g0 = g; let o = 0;
    F.forEach((f, k) => { const r = Math.exp(-Math.PI * (80 + k * 40) / sr), w = v + 2 * r * Math.cos(2 * Math.PI * f / sr) * z[k][0] - r * r * z[k][1]; z[k][1] = z[k][0]; z[k][0] = w; o += w * (1 - r) * (1 - k * 0.25); });
    y[p] = o * 0.6 * Math.min(1, t / 0.03, (N.d - t) / 0.04);
  }
  return y;
}
function wavFile(name, x) {
  const f = path.join(os.tmpdir(), "pmfx-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
const NOTES = [60, 62, 64, 65, 67, 64], line = sing(NOTES.map((m) => ({ m, d: 0.5 }))), hz = (m) => 440 * 2 ** ((m - 69) / 12), nop = () => {};
/* chords with overtones, one every d seconds */
function chords(list, d) { const y = new Float32Array(Math.round(list.length * d * sr)); for (let i = 0; i < y.length; i++) { const t = i / sr; for (const p of list[Math.floor(t / d)]) for (let h = 1; h < 6; h++) y[i] += 0.06 / h * Math.sin(2 * Math.PI * hz(48 + p) * h * t); } return y; }
/* how strong one frequency is */
function amp(x, f, a, b) { let c = 0, s = 0; a = Math.round(a * sr); b = Math.round(b * sr); for (let i = a; i < b; i++) { c += x[i] * Math.cos(2 * Math.PI * f * i / sr); s += x[i] * Math.sin(2 * Math.PI * f * i / sr); } return Math.hypot(c, s) / (b - a); }
/* how far the voice's resonances moved: the stretch of the first sound's tone that fits the second one best */
function env(x) { const o = [], N = 2048; for (let f = 250; f < 4500; f *= 1.05) { let e = 0; for (let k = 0; k + N < x.length; k += N) { let c = 0, q = 0; for (let i = 0; i < N; i++) { const h = (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)) * x[k + i], a = 2 * Math.PI * f * i / sr; c += h * Math.cos(a); q += h * Math.sin(a); } e += c * c + q * q; } o.push(10 * Math.log10(e + 1e-9)); } return o; }
function moved(E0, E) { const at = (i) => { const k = Math.floor(i); return E0[k] + (E0[k + 1] - E0[k]) * (i - k); }, best = [-1, 0]; for (let r = 0.65; r < 1.5; r += 0.01) { const d = Math.log(r) / Math.log(1.05), a = [], b = []; E.forEach((v, i) => { if (i - d >= 0 && i - d < E0.length - 1) { a.push(v); b.push(at(i - d)); } }); const m = (q) => q.reduce((x, y) => x + y, 0) / q.length, ma = m(a), mb = m(b); let n = 0, p = 0, q = 0; a.forEach((v, i) => { n += (v - ma) * (b[i] - mb); p += (v - ma) ** 2; q += (b[i] - mb) ** 2; }); const c = n / Math.sqrt(p * q); if (c > best[0]) { best[0] = c; best[1] = r; } } return best[1]; }

test("voice size changes the tone and leaves the notes and timing alone", () => {
  const y = sing([43, 45, 46, 48, 50, 51].map((m) => ({ m, d: 0.5 }))), p0 = W.ptCore({ V: y, sr, a4: 440, amt: "off", want: 1 }).pitch, E0 = env(y);
  for (const form of [0.76, 0.88, 1.12, 1.28]) {
    const v = W.ptCore({ V: y, sr, a4: 440, amt: "off", form }).v, p = W.ptCore({ V: v, sr, a4: 440, amt: "off", want: 1 }).pitch, r = moved(E0, env(v)); assert.strictEqual(v.length, y.length); assert.ok(Math.abs(r / form - 1) < 0.06, form + " tone moved by " + r.toFixed(2));
    let d = 0, n = 0; p.forEach((m, i) => { if (m > 0 && p0[i] > 0) { d += Math.abs(m - p0[i]) * 100; n++; } }); assert.ok(n > 200 && d / n < 4, form + " moved the notes " + (d / n).toFixed(1) + "¢");
  }
});

test("the chord finder hears a song's chords, and the robot choir sings them with the voice's words", () => {
  const C = W.chdCore(chords([[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], 1.5), sr, 440, nop);
  assert.deepStrictEqual(C.map((c) => c[2].slice().sort((a, b) => a - b)), [[0, 4, 7], [2, 7, 11], [0, 4, 9], [0, 5, 9]]); C.slice(1).forEach((c, i) => assert.ok(Math.abs(c[0] - 1.5 * (i + 1)) < 0.25, "change at " + c[0]));
  const V = new Float32Array(line.length + sr); V.set(line); const mid = W.ptCore({ V, sr, a4: 440, amt: "off", want: 1 }).pitch, y = W.vocCore(V, sr, mid, 0, [[0, 1.5, [0, 4, 7]], [1.5, 99, [2, 5, 9]]], nop), at = (m, a, b) => amp(y, hz(m), a, b);
  assert.strictEqual(y.length, V.length); assert.ok(y.every((v) => Math.abs(v) <= 0.98));
  assert.ok(at(60, 0.1, 1.4) > 4 * at(61, 0.1, 1.4), "C in the first chord"); assert.ok(at(62, 1.7, 2.9) > 4 * at(60, 1.7, 2.9), "then D, no C");
  const e = (q, a, b) => { let s = 0; for (let i = Math.round(a * sr); i < b * sr; i++) s += q[i] * q[i]; return s; }; assert.ok(e(y, 3.3, 3.9) < 1e-3 * e(y, 0.5, 1.1), "silent when the voice is"); assert.ok(Math.abs(10 * Math.log10(e(y, 0, 3) / e(V, 0, 3))) < 2, "as loud as the voice");
  const own = W.vocCore(V, sr, mid, 0, null, nop); assert.ok(own.every(Number.isFinite) && e(own, 0, 3) > 0.3 * e(V, 0, 3)); for (const n of [0, 50, 3000]) { assert.strictEqual(W.vocCore(new Float32Array(n), sr, [0], 0, null, nop).length, n); W.chdCore(new Float32Array(n), sr, 440, nop); }
});

let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function studio(files, o) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); });
  const cx = await br.newContext(o || {}), p = await cx.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const go = () => p.evaluate(() => document.querySelector('button[data-mode="vfx"]').click()); await go(); await p.setInputFiles("#vf-file", files); await p.waitForFunction((n) => PMTEST.vf().VF.tracks.length === n && !PMTEST.vf().VF.busy, [].concat(files).length);
  /* plain tracks, so what is measured is only the new part */
  await p.evaluate(() => { const X = PMTEST.vf(); X.VF.tracks.forEach((T) => { T.fx = "none"; T.clean = "off"; T.kind = "voice"; }); window.rms = (b, a, z, c) => { const d = b.getChannelData(c || 0), s = b.sampleRate; let e = 0; for (let i = Math.round(a * s); i < z * s; i++) e += d[i] * d[i]; return Math.sqrt(e / ((z - a) * s)); }; window.diff = (x, y, a, z) => { let e = 0; const s = x.sampleRate, p = x.getChannelData(0), q = y.getChannelData(0); for (let i = Math.round(a * s); i < z * s; i++) e = Math.max(e, Math.abs(p[i] - q[i])); return e; }; });
  return { p, errs, go };
}
/* two sung lines with a gap: 1 to 2.5 s and 4 to 5.5 s, then silence until 8 */
const song = new Float32Array(8 * sr); { const l = sing([{ m: 60, d: 0.75 }, { m: 64, d: 0.75 }]); song.set(l, sr); song.set(l, 4 * sr); }
const band = chords([[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], 2).map((v) => v * 0.6);

test("an effect on one part changes only that part; its echo rings on, and the saved file matches what plays", async () => {
  const { p, errs } = await studio(wavFile("a", song));
  const r = await p.evaluate(async () => {
    const X = PMTEST.vf(), T = X.VF.tracks[0], raw = async () => { const L = await X.vfReady([T]), oc = new OfflineAudioContext(2, 44100 * 9, 44100), dk = X.vfDesk(oc, oc.destination); X.vfChain(oc, dk, L[0], 0, 0); return oc.startRendering(); };
    const dry = await raw(), ln = X.vfLines(T.buf); T.parts = [{ a: 4, b: 5.5, fx: "echo", amt: 100 }]; const wet = await raw(); T.parts = [{ a: 4, b: 5.5, fx: "@open", amt: 100 }]; const op = await raw();
    T.parts = [{ a: 1, b: 2.5, fx: "echo", amt: 100 }, { a: 1.5, b: 2, fx: "phone", amt: 100 }]; const G = X.vfGates(T), sum = [1.2, 1.7, 2.3, 3].map((t) => Object.keys(G.pts).map((g) => { let v = G.pts[g][0][1]; G.pts[g].forEach((q) => { if (q[0] <= t) v = q[1]; }); return v; }));
    return { ln, before: diff(dry, wet, 0, 3.9), part: diff(dry, wet, 4.2, 5.4), tail: rms(wet, 5.7, 6.2), dryTail: rms(dry, 5.7, 6.2), op1: diff(dry, op, 4.1, 4.6), op2: diff(dry, op, 5.485, 5.5), after: diff(dry, op, 5.6, 8), sum };
  });
  assert.ok(r.ln.length === 2 && Math.abs(r.ln[1][0] - 4) < 0.3, JSON.stringify(r.ln)); assert.ok(r.before < 1e-4, "before the part " + r.before); assert.ok(r.part > 0.01); assert.ok(r.tail > 10 * r.dryTail + 1e-4, "tail " + r.tail); assert.ok(r.op1 > 0.02 && r.op2 < 0.02 && r.after < 0.01, JSON.stringify([r.op1, r.op2, r.after]));
  r.sum.forEach((s) => assert.strictEqual(s.reduce((x, y) => x + y, 0), 1, "one sound at a time: " + JSON.stringify(r.sum)));
  assert.deepStrictEqual(errs, []);
});

test("parts are added from the card, moments lead into the line, and all of it is kept", async () => {
  const { p, errs, go } = await studio(wavFile("b", song));
  await p.evaluate(() => { const V = PMTEST.vf().VF; V.tab[V.tracks[0].id] = "parts"; PMTEST.vf().vfCards(); }); await p.waitForSelector('[data-k="pt0t"]');
  await p.selectOption('[data-k="pt0w"]', "1"); await p.selectOption('[data-k="pt0t"]', "last"); await p.selectOption('[data-k="pt0n"]', "ballad"); await p.click("text=＋ Add this part"); await p.selectOption('[data-k="pt0w"]', "1"); await p.selectOption('[data-k="pt0n"]', "@stut"); await p.click("text=＋ Add this part"); await p.selectOption('[data-k="pt0n"]', "@swell"); await p.click("text=＋ Add this part");
  const r = await p.evaluate(async () => { const X = PMTEST.vf(), T = X.VF.tracks[0], P = T.parts, one = async (q) => { T.parts = q; await X.vfReady([T]); return X.vfRender("all"); }; const dry = await one([]), st = await one([P[1]]), sw = await one([P[2]]); T.parts = P; X.vfSave(); return { P: P.map((x) => [x.fx, x.a, x.b]), lead: [rms(dry, 3.4, 3.8), rms(st, 3.45, 3.95), rms(sw, 3.4, 3.8)], rise: [rms(sw, 2.7, 3), rms(sw, 3.5, 3.8)] }; });
  assert.deepStrictEqual(r.P.map((x) => x[0]), ["ballad", "@stut", "@swell"]); assert.ok(r.P[0][1] > 4.2 && r.P[0][2] > r.P[0][1], "last word " + r.P[0]); assert.ok(r.lead[0] < 1e-3 && r.lead[1] > 0.01 && r.lead[2] > 0.005, JSON.stringify(r.lead)); assert.ok(r.rise[1] > 2 * r.rise[0], "it rises: " + r.rise);
  /* plays without trouble, and changing a part while playing keeps going */
  await p.click("#vf-play"); await p.waitForFunction(() => PMTEST.vf().VF.playing); await p.selectOption('[data-k="pt0f0"]', "dream"); await p.waitForTimeout(500); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.playing), true); await p.click("#vf-play");
  await p.waitForTimeout(600); await p.reload(); await go(); await p.waitForFunction(() => PMTEST.vf().VF.tracks.length === 1); assert.deepStrictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks[0].parts.map((x) => x.fx)), ["dream", "@stut", "@swell"]); assert.deepStrictEqual(errs, []);
});

test("your own effect: made with sliders, matched in loudness, saved, used on a track, and still there after it's deleted", async () => {
  const { p, errs, go } = await studio(wavFile("c", song)); await p.evaluate(() => PMTEST.vf().vfCards());
  await p.selectOption('[data-k="fx0"]', "+my"); await p.waitForSelector("#vfm-n"); const set = (id, v) => p.evaluate(([i, x]) => { const e = document.getElementById(i); e.value = x; e.dispatchEvent(new Event("input")); e.dispatchEvent(new Event("change")); }, [id, v]);
  await set("vfm-rg", 0.5); await set("vfm-eg", 0.3); await set("vfm-dr", 0.6); await p.fill("#vfm-n", "My chorus <b>"); await p.click("text=Save my effect"); await p.waitForSelector("#vf-my", { state: "hidden" });
  const r = await p.evaluate(async () => { const X = PMTEST.vf(), T = X.VF.tracks[0], fx = T.fx; await X.vfReady([T]); const run = async (o) => { const oc = new OfflineAudioContext(2, 44100 * 9, 44100), dk = X.vfDesk(oc, oc.destination); X.vfChain(oc, dk, Object.assign({}, T, o), 0, 0); const b = await oc.startRendering(); return Math.hypot(rms(b, 0, 9), rms(b, 0, 9, 1)); }; return { fx, n: Object.values(JSON.parse(localStorage["pm.fx"])).map((x) => x.n), db: 20 * Math.log10(await run({}) / await run({ fx: "none" })), list: document.querySelector('[data-k="fx0"]').selectedOptions[0].textContent }; });
  assert.match(r.fx, /^my:f/); assert.deepStrictEqual(r.n, ["My chorus <b>"]); assert.strictEqual(r.list, "★ My chorus <b>"); assert.ok(Math.abs(r.db) < 3, "loudness " + r.db.toFixed(1) + " dB");
  await p.waitForTimeout(600); await p.evaluate(() => localStorage.removeItem("pm.fx")); await p.reload(); await go(); await p.waitForSelector('[data-k="fx0"]'); assert.deepStrictEqual(await p.evaluate(() => { const X = PMTEST.vf(), T = X.VF.tracks[0]; return [T.fx.slice(0, 3), T.fxs.n, X.vfP(T).rg]; }), ["my:", "My chorus <b>", 0.5]); assert.deepStrictEqual(errs, []);
});

test("movement effects work on a computer and phone, and rest on tablets until turned on there", async () => {
  const { p, errs } = await studio(wavFile("d", song));
  const r = await p.evaluate(async () => { const X = PMTEST.vf(), T = X.VF.tracks[0], out = {}, ref = await X.vfRender("all"); for (const m of ["chorus", "swirl", "drift"]) { T.mv = m; const b = await X.vfRender("all"); out[m] = [diff(ref, b, 1, 2.5), 20 * Math.log10(Math.hypot(rms(b, 1, 2.5), rms(b, 1, 2.5, 1)) / Math.hypot(rms(ref, 1, 2.5), rms(ref, 1, 2.5, 1)))]; } return [X.vfTab(), out]; });
  assert.strictEqual(r[0], false); for (const m in r[1]) assert.ok(r[1][m][0] > 0.02 && Math.abs(r[1][m][1]) < 4, m + " " + r[1][m]); assert.deepStrictEqual(errs, []);
  const is = async (ua, touch, w) => { const b = p.context().browser(), c = await b.newContext({ userAgent: ua, hasTouch: touch, isMobile: touch, viewport: w, screen: w }), q = await c.newPage(); if (touch) await q.addInitScript(() => Object.defineProperty(navigator, "maxTouchPoints", { value: 5 })); await q.goto(p.url()); const v = await q.evaluate(() => { const X = PMTEST.vf(), T = { mv: "swirl" }, a = [X.vfTab(), X.vfMv(T)]; localStorage["pmx-mv"] = "1"; return a.concat(X.vfMv(T)); }); await c.close(); return v; }, big = { width: 820, height: 1180 }, small = { width: 400, height: 860 };
  const off = [true, "", "swirl"], on = [false, "swirl", "swirl"];
  assert.deepStrictEqual(await is("Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit/537.36 Chrome/130.0 Safari/537.36", true, big), off, "Android tablet"); assert.deepStrictEqual(await is("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36", true, big), off, "Android tablet asking for desktop sites"); assert.deepStrictEqual(await is("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15", true, big), off, "iPad"); assert.deepStrictEqual(await is("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36", true, small), on, "phone");
});

test("echo in time lands on the beat, and the music steps back only while you sing", async () => {
  const { p, errs } = await studio([wavFile("vocals", song), wavFile("band", band)]);
  const r = await p.evaluate(async () => {
    const X = PMTEST.vf(), V = X.VF, [S, M] = V.tracks; S.kind = "voice"; M.kind = "music"; const plain = X.vfBeat(0.3); V.beat = { on: "auto", bpm: 100 }; const near = X.vfBeat(0.29); V.beat.on = "0.75"; const dot = X.vfBeat(0.3); V.beat = { on: "", bpm: 0 };
    const chain = async () => { const L = await X.vfReady([S, M]), oc = new OfflineAudioContext(2, 44100 * 8, 44100), dk = X.vfDesk(oc, oc.destination); X.vfChain(oc, dk, M, 0, 0); return oc.startRendering(); };
    const a = await chain(); V.duck = "6"; const b = await chain(); S.mute = true; const c = await chain(); S.mute = false; const db = (t) => 20 * Math.log10(rms(b, t, t + 0.4) / rms(a, t, t + 0.4)); return { plain, near, dot, sing: [db(1.4), db(4.6)], gap: [db(0.2), db(7)], muted: diff(a, c, 0, 8) };
  });
  assert.strictEqual(r.plain, 0.3); assert.ok(Math.abs(r.near - 0.3) < 1e-9 && Math.abs(r.dot - 0.45) < 1e-9, r.near + " " + r.dot); r.sing.forEach((d) => assert.ok(Math.abs(d + 6) < 0.3, "singing " + d)); r.gap.forEach((d) => assert.ok(Math.abs(d) < 0.3, "gap " + d)); assert.ok(r.muted < 1e-4);
  await p.evaluate(() => { document.getElementById("vf-mixset").open = true; }); await p.fill("#vf-bpm", "96"); await p.locator("#vf-bpm").blur(); assert.deepStrictEqual(await p.evaluate(() => PMTEST.vf().VF.beat), { on: "auto", bpm: 96 });
  /* a robot choir from the card: the band's chords, moved to the voice's own time */
  await p.click('[data-k="tb-pitch0"]'); await p.selectOption('[data-k="mk0"]', "robot"); await p.waitForFunction(() => { const V = PMTEST.vf().VF; return V.tracks.length === 3 && !V.busy && V.tracks[1].buf; }, null, { timeout: 20000 });
  const T = await p.evaluate(() => { const T = PMTEST.vf().VF.tracks[1]; let e = 0; for (const v of T.buf.getChannelData(0)) e = Math.max(e, Math.abs(v)); return { voc: T.voc, n: T.chd.length, c: T.chd[0][2], e, from: document.querySelector('[data-k="chf1"]').selectedOptions[0].textContent }; }); assert.deepStrictEqual([T.voc, T.n, T.c, T.from], [1, 4, [0, 4, 7], T.from]); assert.match(T.from, /band/); assert.ok(T.e > 0.02); assert.deepStrictEqual(errs, []);
});
