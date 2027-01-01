/* Cover vs. cover, finding song cards, freeing space, going back to a cover's mix, and copying effects between tracks. */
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
  const f = path.join(os.tmpdir(), process.pid + "x-" + name + ".wav"), d = Buffer.alloc(44 + x.length * 2);
  d.write("RIFF", 0); d.writeUInt32LE(36 + x.length * 2, 4); d.write("WAVEfmt ", 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(sr, 24); d.writeUInt32LE(sr * 2, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write("data", 36); d.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => d.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2)); fs.writeFileSync(f, d); return f;
}
/* three covers of the same song: a rough one, one with only the last line rough, and a good one that starts 1.5 s later and higher */
const WL = WORDS.concat(WORDS.map((w) => ({ ...w, m: w.m + 1 }))), rough = (w, i) => ({ ...w, m: w.m + (i % 3 === 1 ? 2 : 0), e: i % 2 ? -0.45 : 0.4 });
const orig = wavFile("My Song (vocals)", sing(WL).y), back = wavFile("My Song instrumental", sing(WL.map((w) => ({ ...w, m: w.m - 12 }))).y), c1 = wavFile("take one", sing(WL.map(rough), { fs: 1.1 }).y), c2 = wavFile("take two", sing(WL.map((w, i) => (i >= 42 ? rough(w, i) : { ...w, e: 0.12 })), { fs: 1.1 }).y), c3 = wavFile("take three", sing(WL.map((w, i) => (i ? w : { ...w, gap: 2.2 })), { fs: 1.1, tr: 2 }).y);
let live = []; test.afterEach(async () => { for (const f of live.splice(0)) await f(); });
async function open(o = {}) {
  const srv = await serve(), br = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }); live.push(async () => { await br.close(); srv.close(); }); const p = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }), errs = []; p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept()); await p.route("**/*", (r) => (/^(blob|data):/.test(r.request().url()) || r.request().url().startsWith(srv.url) ? r.continue() : r.abort())); await p.goto(srv.url + "?test&nosw");
  const tab = (m) => p.evaluate((x) => document.querySelector('button[data-mode="' + x + '"]').click(), m), covers = () => p.evaluate(() => { const D = PMTEST.vf().SGC.d; return Object.values(D).map((C) => [C.n, C.c.map((x) => x.s)]); }); await tab("compare");
  const load = async (n, f) => { await p.setInputFiles(n, f); }, now = (re) => p.waitForFunction((x) => new RegExp(x).test(document.getElementById("sg-now").textContent), re);
  return { p, errs, tab, covers, load, now, shot: async (sel, n) => { if (process.env.SHOT) await (await p.$(sel)).screenshot({ path: process.env.SHOT + n + ".png" }); } };
}

const wait = (p, id, re) => p.waitForFunction(([i, x]) => new RegExp(x).test(document.getElementById(i).textContent), [id, re.source], { timeout: 40000 });
async function three(o) { const X = await open(o); await X.load("#cp-f1", orig); await wait(X.p, "cp-msg", /Original ready/); await X.load("#cp-f2", c1); await X.now("Cover 1"); await X.load("#cp-f2", c2); await X.now("Cover 2"); await X.load("#cp-f2", c3); await X.now("Cover 3"); await X.p.waitForFunction(() => PMTEST.vf().SGC.rec.length === 4); return X; }

test("cover vs. cover: lined up, drawn over the original, switched while playing, and the parts that changed", async () => {
  const { p, errs, tab, shot } = await three(); await p.click("#cptb-results"); assert.ok(await p.isVisible('#sg-now button:has-text("⚖ Hear Cover 2 against Cover 3")')); await p.click('#sg-now button:has-text("⚖ Hear Cover 2")'); await p.waitForSelector("#vs-ch", { timeout: 40000 }); assert.strictEqual(await p.evaluate(() => document.getElementById("cp-f-files").open), false, "seen while the files are folded"); await p.click('#vs-box button:has-text("Close")'); await p.click("#cptb-results"); await p.click("text=All my covers of this song"); await p.waitForSelector('[data-k="vs1"]');
  assert.deepStrictEqual(await p.evaluate(() => ["vs1", "vs2"].map((k) => document.querySelector('[data-k="' + k + '"]').selectedOptions[0].textContent.replace(/ \(.*/, ""))), ["Cover 2", "Cover 3"]);
  await p.selectOption('[data-k="vs2"]', { index: 0 }); await p.click("text=⚖ Compare them"); await p.waitForSelector("#vs-ch", { timeout: 40000 });   /* 2 against 1: the older one goes first by itself */
  assert.match(await p.textContent("#vs-box b"), /Cover 1 vs\. Cover 2/); await p.click('#vs-box button:has-text("Close")'); assert.ok(await p.isHidden("#vs-box"));
  await p.selectOption('[data-k="vs2"]', { index: 2 }); await p.selectOption('[data-k="vs1"]', { index: 1 }); await p.click("text=⚖ Compare them"); await p.waitForSelector("#vs-ch", { timeout: 40000 });
  /* cover 3 starts 1.5 s later and two half steps higher: both lines still sit on the original's */
  const r = await p.evaluate(() => { const P = PMTEST.vf().VS.P, m = (k) => { const d = []; for (let i = 0; i < P.o.length; i++) if (P.o[i] === P.o[i] && P[k][i] === P[k][i]) d.push(Math.abs(P.o[i] - P[k][i])); d.sort((a, b) => a - b); return [d.length, d[d.length >> 1], d.filter((x) => x < 1).length / d.length]; }; return { x: m("x"), y: m("y"), n: P.o.length }; }); assert.ok(r.y[1] < 0.25 && r.y[2] > 0.9 && r.x[1] < 0.35 && r.x[2] > 0.75, JSON.stringify(r));
  const t = await p.textContent("#vs-box"); assert.match(t, /Cover 3 is \d+ points? higher/); assert.match(t, /Better in Cover 3:/); assert.match(t, /Right notes/); assert.match(t, /original's key/); assert.ok(await p.$$eval("#vs-bars rect[data-i]", (x) => x.length) >= 4);
  /* a part repeats; switching needs no restart, and only what's picked is heard */
  await p.click('#vs-box button:has-text("▶ 0:") >> nth=0'); await p.waitForFunction(() => PMTEST.vf().VS.nodes); assert.ok(await p.isVisible("#vs-loop")); const g = async (k) => { await p.click('#vs-who [data-w="' + k + '"]'); await p.waitForTimeout(150); return p.evaluate(() => { const V = PMTEST.vf().VS; window.__n = window.__n || V.nodes; return [V.nodes === window.__n].concat(["x", "y", "o"].map((k) => V.nodes.L[k].g.gain.value > 0.02)); }); };
  assert.deepStrictEqual(await g("x"), [true, true, false, false]); assert.deepStrictEqual(await g("both"), [true, true, true, false]); assert.deepStrictEqual(await g("o"), [true, false, false, true]); await g("y"); await shot("#vs-box", "versus");
  /* playing something else, or leaving the page, stops it */
  await p.click("#vs-loop"); await tab("vfx"); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VS.nodes), null); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepStrictEqual(errs, []);
});

test("listen and edit effects: one tap from the card, and the next time the same mix comes back", async () => {
  const { p, errs, tab, shot } = await three(); await p.click("#cptb-results"); await p.click('#sg-now button:has-text("Listen to it and edit the effects")'); await wait(p, "vf-msg", /^Matched/); await p.selectOption('[data-k="fx0"]', "church"); await p.waitForTimeout(500);
  await tab("compare"); await p.click("#cptb-results"); await p.click("text=All my covers of this song"); await shot(".sg-card", "card2"); await p.click('.sg-card button:has-text("🎧 Listen to Cover 3")'); await wait(p, "vf-msg", /as you left it/); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks[0].fx), "church");
  /* its effects go to another cover's mix, in another session */
  await p.click('[data-k="tb-sound0"]'); await p.click('button:has-text("📋 Copy effects") >> nth=0'); await p.reload(); await tab("compare"); await p.waitForFunction(() => PMTEST.vf().SGC.rec.length === 4); await p.click("#sg-box > summary"); await p.click(".sg-card > summary"); await p.click('.sg-cov >> nth=1 >> button:has-text("Edit effects")'); await wait(p, "vf-msg", /^Matched/);
  assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks[0].fx), "natural"); await p.click('[data-k="tb-sound0"]'); await p.click('button:has-text("Paste from Cover 3")'); assert.strictEqual(await p.evaluate(() => PMTEST.vf().VF.tracks[0].fx), "church"); await p.waitForTimeout(500); await p.click("#vf-undo"); await p.waitForFunction(() => PMTEST.vf().VF.tracks[0].fx === "natural");
  /* and the first one opens again from the shelf, not as a second copy */
  await tab("compare"); await p.click('.sg-cov >> nth=0 >> button:has-text("Edit effects")'); await p.waitForFunction(() => /Cover 3/.test(PMTEST.vf().VF.mname)); await wait(p, "vf-msg", /as you left it/); assert.deepStrictEqual(await p.evaluate(() => [PMTEST.vf().VF.mixes.length, PMTEST.vf().VF.tracks[0].fx]), [1, "church"]); assert.deepStrictEqual(errs, []);
});

test("song cards can be searched and sorted, and freeing space never takes a score or a file a card needs", async () => {
  const { p, errs, tab, shot } = await open(); await p.evaluate(async () => {
    const X = PMTEST.vf(), D = X.SGC.d, F = async (n, z) => { const f = new File([new Uint8Array(z)], n); await X.recentRemember(f); return n + "|" + z; }, card = async (n, sc) => { const o = await F(n + " vocals.wav", 1e6), c = []; for (let i = 0; i < sc.length; i++) c.push({ id: await F(n + " take " + i + ".wav", 2e6 + i), n: "Cover " + (i + 1), d: 1e12 + i, u: 1e12 + i, s: sc[i] }); D["s" + o] = { id: "s" + o, n, o, b: "", c, at: Object.keys(D).length + 1 }; };
    await card("Bésame", [50, 60, 90, 61, 62, 63]); await card("Algo de mí", [40, 55]); await card("Zapatos", [80, 70]); localStorage.setItem("pm.cards", JSON.stringify(D));
    /* another singer on this device uses the oldest take too */
    localStorage.setItem("pm.who.g1|pm.cards", JSON.stringify({ q: { o: "Bésame take 1.wav|2000001", c: [] } })); await F("old thing.wav", 3e6);
  }); await p.reload(); await tab("compare"); await p.click("#sg-box > summary"); const names = () => p.$$eval(".sg-card > summary b", (x) => x.map((y) => y.textContent));
  await p.waitForFunction(() => document.querySelectorAll(".sg-card").length === 3); await p.selectOption("#sg-sort", "best"); assert.deepStrictEqual(await names(), ["Bésame", "Zapatos", "Algo de mí"]); await p.selectOption("#sg-sort", "low"); assert.strictEqual((await names())[0], "Algo de mí"); await p.selectOption("#sg-sort", "name"); assert.deepStrictEqual(await names(), ["Algo de mí", "Bésame", "Zapatos"]); await p.selectOption("#sg-sort", "up"); assert.strictEqual((await names())[0], "Algo de mí");
  await p.locator("#sg-q").pressSequentially("besa"); assert.deepStrictEqual(await names(), ["Bésame"]); await p.fill("#sg-q", "xyz"); assert.match(await p.textContent("#sg-list"), /No song or cover has “xyz”/); await p.fill("#sg-q", ""); assert.strictEqual((await names()).length, 3);
  await p.click("#sp-box summary"); await p.waitForSelector("#sp-in button"); const L = await p.$$eval("#sp-in label", (x) => x.map((l) => [l.textContent, l.querySelector("input").checked])); await shot("#sp-box", "space");
  assert.strictEqual(L.length, 2, JSON.stringify(L)); assert.match(L[0][0], /Bésame · Cover 1 \(50\)/); assert.strictEqual(L[0][1], true); assert.match(L[1][0], /old thing/); assert.strictEqual(L[1][1], false, "a new file isn't ticked by itself");
  await p.click("text=🧹 Free 1.9 MB"); await wait(p, "sp-note", /Freed 1\.9 MB/); const r = await p.evaluate(async () => { const q = await PMTEST.vf().spRead(), C = Object.values(PMTEST.vf().SGC.d).find((x) => x.n === "Bésame"); return [C.c.map((x) => x.s), PMTEST.vf().SGC.rec.length, q.G[0][1].length]; }); assert.deepStrictEqual(r, [[50, 60, 90, 61, 62, 63], 13, 0]); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepStrictEqual(errs, []);
});
