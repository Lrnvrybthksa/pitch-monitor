/* Vocal studio: pitch touch-up, effect presets, stacked harmonies lined up in time, saving, and keeping the mix. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { HTML } = require("./helpers/app");
const { serve } = require("./helpers/server");

const src = fs.readFileSync(HTML, "utf8"), a = src.indexOf("  function ptCore("), b = src.indexOf("  /* runs vcCore, or ptCore");
const ptCore = new Function(src.slice(a, b) + "; return ptCore;")(), sr = 44100;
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
const tune = (V, amt, o) => ptCore(Object.assign({ V, sr, a4: 440, amt }, o));
const TUNE = [60, 62, 64, 65, 67, 69, 71, 72, 67, 64, 60], OFF = [0.3, -0.35, 0.4, -0.2, 0.35, -0.4, 0.25, -0.3, 0.4, -0.38, 0.3];
/* average miss per note, in cents */
function miss(v, notes) { const P = tune(v, "light", { want: 1 }).pitch; let t = 0, s = 0; for (const N of notes) { const q = [...P.slice(Math.round((t + 0.2) * 100), Math.round((t + N.d - 0.08) * 100))].filter((x) => x > 0); s += Math.abs(q.reduce((x, y) => x + y, 0) / q.length - N.m) * 100; t += N.d; } return s / notes.length; }

test("pitch touch-up moves off notes to the right ones, for low, middle and high voices", () => {
  for (const up of [-17, 0, 12]) {
    const notes = TUNE.map((m, i) => ({ m: m + up, e: OFF[i], d: 0.6 })), y = sing(notes), was = miss(y, notes), got = ["light", "medium", "strong", "robot"].map((k) => miss(tune(y, k).v, notes));
    assert.ok(was > 28, "starts " + was.toFixed(1) + "¢ off");
    assert.ok(got[0] < was - 5 && got[1] < 14 && got[2] < 6 && got[3] < 4, "voice at " + up + ": " + got.map((x) => x.toFixed(1)).join(", "));
  }
});

test("a voice that is already in tune is left exactly as it was sung", () => {
  const y = sing(TUNE.map((m) => ({ m, d: 0.5 }))), r = tune(y, "light").v; let ch = 0; y.forEach((v, i) => { if (Math.abs(v - r[i]) > 1e-3) ch++; });
  assert.strictEqual(r.length, y.length); assert.ok(ch / y.length < 0.01, ch + " samples changed");
});

test("silence and very short sounds are safe", () => { for (const n of [0, 50, 3000, sr]) { const r = tune(new Float32Array(n), "strong"); assert.strictEqual(r.v.length, n); assert.ok(r.v.every((x) => x === 0)); } });

async function open(args) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"].concat(args || []) }), p = await br.newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort()));
  await p.goto(srv.url + "?test&nosw");
  return { p, errs, studio: () => p.evaluate(() => document.querySelector('button[data-mode="vfx"]').click()), close: async () => { await br.close(); srv.close(); } };
}
function wavFile(name, x) {
  const f = path.join(os.tmpdir(), "pm-" + process.pid + "-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
const voice = sing(TUNE.map((m, i) => ({ m, e: OFF[i], d: 0.5 })));

test("effects work on any file, sound about equally loud, and the mix is saved and kept", async () => {
  const { p, errs, studio, close } = await open();
  try {
    await studio(); await p.setInputFiles("#vf-file", wavFile("vocals", voice)); await p.waitForSelector('[data-k="fx0"]');
    const L = await p.evaluate(async () => {
      const X = PMTEST.vf(), T = X.VF.tracks[0], out = {}; await X.vfReady([T]);
      for (const k in X.FX) { const oc = new OfflineAudioContext(2, 44100 * 6, 44100), dk = X.vfDesk(oc, oc.destination), n = oc.createBufferSource(); n.buffer = T.buf; n.connect(X.vfStrip(oc, dk, Object.assign({}, T, { fx: k }), 0).inp); n.start(); const b = await oc.startRendering(); let s = 0, pk = 0; for (let c = 0; c < 2; c++) for (const v of b.getChannelData(c)) { s += v * v; pk = Math.max(pk, Math.abs(v)); } out[k] = [10 * Math.log10(s), pk]; }
      return out;
    });
    if (process.env.DBG) console.log(JSON.stringify(Object.fromEntries(Object.entries(L).map(([k, v]) => [k, (v[0] - L.none[0]).toFixed(1)])))); for (const k in L) { assert.ok(Math.abs(L[k][0] - L.none[0]) < 4, k + " loudness " + (L[k][0] - L.none[0]).toFixed(1) + " dB"); assert.ok(L[k][1] < 1.01, k + " peak " + L[k][1]); }
    await p.click('[data-k="tb-pitch0"]'); await p.selectOption('[data-k="tune0"]', "strong"); await p.selectOption('[data-k="fx0"]', "ballad");
    const pk = await p.evaluate(async () => { const b = await PMTEST.vf().vfRender("all"); let m = 0; for (const v of b.getChannelData(0)) m = Math.max(m, Math.abs(v)); return m; });
    assert.ok(pk > 0.5 && pk <= 0.951, "peak " + pk);
    const dl = p.waitForEvent("download"); await p.click("#vf-mp3"); assert.match((await dl).suggestedFilename(), /mix.*\.(mp3|wav)$/);
    await p.waitForTimeout(600); await p.reload(); await studio(); await p.waitForSelector('[data-k="fx0"]');
    const T = await p.evaluate(async () => { const X = PMTEST.vf(), l = await X.vfReady(X.VF.tracks); return [l.length, l[0].fx, l[0].tune, l[0].buf.duration]; });
    assert.deepStrictEqual(T.slice(0, 3), [1, "ballad", "strong"]); assert.ok(Math.abs(T[3] - 5.5) < 0.05);
    assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("a harmony lands where it was sung, from any starting point", async () => {
  const { p, errs, studio, close } = await open();
  try {
    await studio();
    const E = await p.evaluate(async () => {
      await PMTEST.begin(); const X = PMTEST.vf(), m = PMTEST.master(), ac = m.context, md = ac.createMediaStreamDestination(), S = ac.sampleRate, out = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
      m.connect(md); navigator.mediaDevices.getUserMedia = () => Promise.resolve(md.stream.clone());   /* the "mic" hears exactly what plays */
      const b = ac.createBuffer(1, S * 7, S), d = b.getChannelData(0); let z = 0; for (let i = 0; i < d.length; i++) { z += 0.2 * ((Math.random() * 2 - 1) - z); d[i] = z * (Math.sin(i / 9000) > 0 ? 0.5 : 0.05); }
      await X.vfAdd({ name: "Song", kind: "music" }, new Blob([1]), b); X.VF.tracks[0].blob = new Blob([1]);
      for (const pos of [0, 2.5]) {
        X.VF.pos = pos; document.getElementById("vf-rec").click(); while (!X.VF.rec) await wait(20); await wait(2200); document.getElementById("vf-rec").click(); while (X.VF.tracks.length < 2) await wait(20); await wait(300);
        const T = X.VF.tracks[1]; T.clean = "off"; T.buf = null; await X.vfReady([T]); const y = T.buf.getChannelData(0), o = Math.round((T.at + 0.08) * S); let best = 0, bv = 0;
        for (let l = -7000; l <= 7000; l++) { let s = 0; for (let i = S >> 1; i < (S >> 1) + 6000; i += 2) s += y[i] * (d[i + o + l] || 0); if (s > bv) { bv = s; best = l; } }
        out.push(best / S * 1000); X.VF.tracks.length = 1;
      }
      return out;
    });
    /* usually within 3 ms; a busy test computer can slip by one 10 ms chunk of mic sound */
    assert.ok(Math.abs(E[0] - E[1]) < 15, "same spot each time: " + E); assert.ok(E.every((x) => Math.abs(x) < 80), "delays " + E);
    assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("my last take opens in the studio, and backups carry the voices", async () => {
  const { p, errs, studio, close } = await open(["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + wavFile("mic", voice)]);
  try {
    await p.click("#toggle"); await p.waitForTimeout(3500); await p.click("#toggle"); await p.waitForSelector("#rv-vfx", { state: "visible" }); await p.click("#rv-vfx");
    await p.waitForFunction(() => PMTEST.vf().VF.tracks.length > 0);
    assert.deepStrictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks.map((t) => [t.name, t.kind])), [["My take", "voice"]]);
    await p.waitForTimeout(600);
    const back = await p.evaluate(async () => {
      const U = PMTEST.up(), R = await U.bkRecs(), X = PMTEST.vf(), n = R.vocal.length;
      await X.vfmSwitch(null, true); while (X.VF.tracks.length) await new Promise((r) => setTimeout(r, 20)); await new Promise((r) => setTimeout(r, 300));
      const zip = {}; R.files.forEach((f) => { zip[f.name] = () => Promise.resolve(f.blob); }); await U.bkRestoreRecs({ rec: [], vocal: R.vocal }, zip, ""); return n;
    }).catch((e) => String(e));
    assert.strictEqual(back, 1);
    await p.reload(); await studio(); await p.waitForSelector('[data-k="fx0"]');
    assert.ok(await p.evaluate(async () => { const X = PMTEST.vf(); return (await X.vfReady(X.VF.tracks))[0].buf.duration > 2; }));
    assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("automatic harmonies sing the right notes of the key", () => {
  const MJ = [0, 2, 4, 5, 7, 9, 11];
  for (const up of [-12, 2]) {
    const notes = TUNE.map((m, i) => ({ m: m + up, e: OFF[i], d: 0.6 })), y = sing(notes), root = ((up % 12) + 12) % 12;
    for (const H of [2, -2, 4, -3, 7, -7]) for (const o of [{}, { keys: new Array(12).fill(1), root }]) {
      const r = tune(y, "medium", Object.assign({ harm: H }, o)), want = notes.map((N) => { const pc = (((N.m - root) % 12) + 12) % 12, q = MJ.indexOf(pc) + H; return { m: N.m - pc + MJ[((q % 7) + 7) % 7] + 12 * Math.floor(q / 7), d: N.d }; });
      const off = miss(r.v, want); assert.ok(off < 16, "voice " + up + ", step " + H + ": " + off.toFixed(1) + "¢ off");
      const e = (v) => v.reduce((s, q) => s + q * q, 0); assert.ok(Math.abs(10 * Math.log10(e(r.v) / e(y))) < 1.5, "as loud as the lead");
    }
  }
});

test("a choir from one voice: made, played, saved, and still there after the lead is removed", async () => {
  const { p, errs, studio, close } = await open();
  try {
    await studio(); await p.setInputFiles("#vf-file", wavFile("vocals", voice)); await p.click('[data-k="tb-pitch0"]'); await p.waitForSelector('[data-k="mk0"]'); await p.selectOption('[data-k="mk0"]', "all");
    await p.waitForFunction(() => /choir is ready/.test(document.getElementById("vf-msg").textContent), null, { timeout: 30000 });
    const r = await p.evaluate(async () => {
      const X = PMTEST.vf(), V = X.VF, n = V.tracks.map((t) => t.name), at = V.tracks.map(X.vfAt); await X.vfRender("voices");
      X.vfRemove(V.tracks[0]); while (V.tracks.length > 3) await new Promise((q) => setTimeout(q, 20)); await new Promise((q) => setTimeout(q, 700)); return { n, at, at2: V.tracks.map(X.vfAt) };
    });
    assert.deepStrictEqual(r.n.slice(1), ["Third above", "Fifth above", "Octave below"]); r.at2.forEach((x, i) => assert.ok(Math.abs(x - r.at[i + 1]) < 1e-6));
    await p.reload(); await studio(); await p.waitForSelector('[data-k="harm0"]');
    assert.deepStrictEqual(await p.evaluate(async () => { const X = PMTEST.vf(); return (await X.vfReady(X.VF.tracks)).map((t) => [t.harm, t.buf.duration > 5]); }), [[2, true], [4, true], [-7, true]]);
    assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("fixing one line replaces only that line, in time, and can be undone", async () => {
  const { p, errs, studio, close } = await open();
  try {
    await studio();
    const r = await p.evaluate(async () => {
      await PMTEST.begin(); const X = PMTEST.vf(), V = X.VF, m = PMTEST.master(), ac = m.context, md = ac.createMediaStreamDestination(), S = ac.sampleRate, wait = (ms) => new Promise((q) => setTimeout(q, ms)), $ = (id) => document.getElementById(id), until = async (f) => { for (let i = 0; i < 1500 && !f(); i++) await wait(20); if (!f()) throw new Error("timed out: " + f); };
      m.connect(md); navigator.mediaDevices.getUserMedia = () => Promise.resolve(md.stream.clone());
      /* a voice of three "lines" with pauses, and noise as the music, which the "mic" hears */
      const v = ac.createBuffer(1, S * 9, S), d = v.getChannelData(0); for (let i = 0; i < d.length; i++) { const t = i / S; d[i] = [[0.5, 2], [3.5, 5], [6.5, 8]].some((l) => t >= l[0] && t < l[1]) ? 0.2 * Math.sin(2 * Math.PI * 220 * t) : 0; }
      const n = ac.createBuffer(1, S * 9, S), e = n.getChannelData(0); let z = 0; for (let i = 0; i < e.length; i++) { z += 0.2 * ((Math.random() * 2 - 1) - z); e[i] = z * 0.5; }
      const wav = (b) => { const x = b.getChannelData(0), o = new DataView(new ArrayBuffer(44 + x.length * 2)), s = (k, t) => [...t].forEach((c, i) => o.setUint8(k + i, c.charCodeAt(0))); s(0, "RIFF"); o.setUint32(4, 36 + x.length * 2, true); s(8, "WAVEfmt "); o.setUint32(16, 16, true); o.setUint16(20, 1, true); o.setUint16(22, 1, true); o.setUint32(24, S, true); o.setUint32(28, S * 2, true); o.setUint16(32, 2, true); o.setUint16(34, 16, true); s(36, "data"); o.setUint32(40, x.length * 2, true); x.forEach((q, i) => o.setInt16(44 + i * 2, q * 32767, true)); return new Blob([o.buffer], { type: "audio/wav" }); };
      const T = await X.vfAdd({ name: "Lead", kind: "voice", clean: "off", fx: "none", recd: 1 }, wav(v), v); await X.vfAdd({ name: "Music", kind: "music" }, wav(n), n);
      const lines = X.vfLines(v).map((l) => l.map((q) => +q.toFixed(1)));
      document.querySelector('[data-k="tb-pitch0"]').click(); [...document.querySelectorAll("#vf-list button")].find((b) => /Fix one line/.test(b.textContent)).click(); await until(() => V.fix); $("vfx-line").value = "1"; $("vfx-line").dispatchEvent(new Event("change"));
      $("vfx-rec").click(); await until(() => V.rec); await until(() => V.fix.old && V.playing); const y = T.buf.getChannelData(0).slice(), dur = T.buf.duration; $("vfx-old"); 
      let out = 0; for (let i = 0; i < d.length; i++) { const t = i / S; if (t < 3.25 || t > 5.4) out = Math.max(out, Math.abs(y[i] - d[i])); }
      /* where the new sound lies against the music it was "sung" to */
      let best = 0, bv = 0; const o = Math.round(3.9 * S); for (let l = -5000; l <= 5000; l++) { let s = 0; for (let i = 0; i < 8000; i += 2) s += y[o + i] * e[o + i + l]; if (s > bv) { bv = s; best = l; } }
      let old = 0, tot = 0; for (let i = o; i < o + S / 2; i++) { old += y[i] * Math.sin(2 * Math.PI * 220 * i / S); tot += y[i] * y[i]; }
      $("vfx-new").click(); await until(() => T.fixed); const orig = !$("vfx-orig").hidden; $("vfx-orig").click(); await until(() => !T.fixed && T.buf && !V.busy); const back = T.buf.getChannelData(0); let df = 0; for (let i = 0; i < d.length; i++) df = Math.max(df, Math.abs(back[i] - d[i]));
      return { lines, dur, out, late: best / S * 1000, left: Math.abs(old) / Math.sqrt(tot * S / 4), orig, df };
    });
    assert.deepStrictEqual(r.lines, [[0.5, 2], [3.5, 5], [6.5, 8]]); assert.ok(Math.abs(r.dur - 9) < 0.01); assert.ok(r.out < 0.001, "outside the line changed by " + r.out);
    assert.ok(Math.abs(r.late - 40) < 40, "timing " + r.late); assert.ok(r.left < 0.2, "old line still there: " + r.left); assert.ok(r.orig && r.df < 0.001, "undo " + r.df);
    assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});

test("trim cuts the silence, fades shape the ends, and both are saved with the mix", async () => {
  const { p, errs, studio, close } = await open();
  try {
    await studio(); const x = new Float32Array(sr * 9); for (let i = 2 * sr; i < 6 * sr; i++) x[i] = 0.3 * Math.sin(2 * Math.PI * 220 * i / sr); await p.setInputFiles("#vf-file", wavFile("song", x)); await p.waitForSelector('[data-k="fx0"]');
    const lv = () => p.evaluate(async () => { const b = await PMTEST.vf().vfRender("all"), d = b.getChannelData(0), at = (t) => { let m = 0; for (let i = Math.round(t * b.sampleRate), e = i + 1200; i < e && i < d.length; i++) m = Math.max(m, Math.abs(d[i])); return m; }; return { dur: b.duration, a: [0.05, 0.4, 0.7, 1.2, 2.5, 3.8, 4.3].map(at) }; });
    await p.evaluate(() => { document.getElementById("vf-trim").open = true; }); await p.click("#vf-tauto"); await p.waitForFunction(() => PMTEST.vf().VF.trim.b != null);
    let r = await lv(); assert.ok(Math.abs(r.dur - 4.96) < 0.1, "length " + r.dur); assert.ok(r.a[0] < 0.01 && r.a[1] > 0.8 && r.a[4] > 0.8, JSON.stringify(r));
    await p.evaluate(() => { for (const [id, v] of [["vf-fi", 1], ["vf-fo", 2]]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("input")); e.dispatchEvent(new Event("change")); } });
    r = await lv(); assert.ok(r.a[1] < 0.55 && r.a[1] < r.a[2] && r.a[2] < r.a[3] && r.a[5] < r.a[4] * 0.75 && r.a[6] < r.a[5], JSON.stringify(r));
    await p.click("#vf-play"); await p.waitForFunction(() => PMTEST.vf().VF.playing); assert.ok(await p.evaluate(() => PMTEST.vf().vfNow() >= 1.7)); await p.waitForFunction(() => !PMTEST.vf().VF.playing, null, { timeout: 9000 });
    await p.reload(); await studio(); await p.waitForSelector('[data-k="fx0"]'); assert.ok(await p.evaluate(() => { const V = PMTEST.vf().VF.trim; return V.a > 1.8 && V.fi === 1 && V.fo === 2; }));
    await p.evaluate(() => { document.getElementById("vf-trim").open = true; }); await p.click("#vf-tx"); assert.ok((await p.textContent("#vf-trl")) === "whole mix, with fades"); assert.deepStrictEqual(errs, []);
  } finally { await close(); }
});
