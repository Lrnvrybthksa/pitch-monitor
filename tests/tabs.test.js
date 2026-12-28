/* Less work: closed sections are not drawn, tabs show first and draw after, small numbers change calmly. */
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), os = require("os"), path = require("path");
const { serve } = require("./helpers/server"), { makeSong, wav } = require("./helpers/synth");
let chromium = null; try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed", file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pm-tabs-")), "Uno.wav");
fs.writeFileSync(file, wav([makeSong(21, { dur: 15, mono: true }).buf.getChannelData(0)], 44100));
let close = null; test.afterEach(async () => { if (close) { const x = close; close = null; await x(); } });
const open = async (seed) => {
  const srv = await serve(), b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + file] }), p = await (await b.newContext({ viewport: { width: 800, height: 1100 } })).newPage(), errors = []; close = async () => { await b.close(); srv.close(); };
  p.on("pageerror", (e) => errors.push(e.message)); await p.addInitScript((q) => { Object.keys(q).forEach((k) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(q[k])); }); }, seed || {}); await p.goto(srv.url + "?test&nosw"); await p.waitForTimeout(700);
  return { p, tab: (m) => p.evaluate((m) => document.querySelector('[data-mode="' + m + '"]').click(), m), end: async () => { await close(); close = null; assert.deepStrictEqual(errors, []); } };
};
/* a canvas with more than one color on it has been drawn */
const drawn = (p, id) => p.waitForFunction((id) => { const c = document.getElementById(id); if (!c || !c.width) return false; const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 4; i < d.length; i += 4) if (d[i] !== d[i - 4] || d[i + 3] !== d[i - 1]) n++; return n > 20; }, id, { timeout: 5000 });
/* counts what is drawn on a canvas from now on */
const watch = (p, id) => p.evaluate((id) => { const g = document.getElementById(id).getContext("2d"), f = g.clearRect; window.__n = 0; g.clearRect = function () { window.__n++; return f.apply(this, arguments); }; }, id);
test("each tab's drawings show up after a switch, there and back", { skip }, async () => {
  const A = await open(); for (let k = 0; k < 2; k++) for (const [m, c] of [["jam", "jm-grid"], ["exercise", "map"], ["guitar", "gt-fb"], ["build", "sb-map"], ["coach", "co-chart"]]) { await A.tab(m); if (!(await A.p.$("#" + c))) throw new Error("no canvas " + c); await drawn(A.p, c); await A.tab("free"); }
  /* after a while on a tab without the chart, it's back at once, not empty */
  await A.tab("coach"); await A.p.waitForTimeout(700); assert.ok(await A.p.evaluate(() => { document.querySelector('[data-mode="free"]').click(); return document.getElementById("trace").width > 300; })); await A.end();
});
test("the menu draws only open sections; opening one draws it; the skin mark moves", { skip }, async () => {
  const k = (i) => { const q = new Date(Date.now() - i * 864e5); return q.getFullYear() + "-" + ("0" + (q.getMonth() + 1)).slice(-2) + "-" + ("0" + q.getDate()).slice(-2); }, days = {}; for (let i = 0; i < 9; i++) days[k(i)] = { sing: 9e5, good: 7e5, ex: [] };
  const A = await open({ "pm.days": days }); await A.p.evaluate(() => { document.getElementById("prog").open = false; document.getElementById("ds-skins").open = false; }); await A.p.waitForTimeout(100); await watch(A.p, "vz-cv"); await A.p.click("#menu-btn"); await A.p.waitForTimeout(400);
  assert.strictEqual(await A.p.evaluate(() => window.__n), 0, "closed: not drawn"); await A.p.evaluate(() => { document.getElementById("prog").open = true; }); await drawn(A.p, "vz-cv"); assert.match(await A.p.$eval("#vz-sum", (e) => e.textContent), /9 days of singing/);
  await A.p.evaluate(() => { document.getElementById("ds-skins").open = true; }); await A.p.waitForFunction(() => document.querySelectorAll("#theme-grid button").length > 20); const on = () => A.p.$$eval('#theme-grid [aria-pressed="true"]', (e) => e.map((x) => x.textContent));
  await A.p.evaluate(() => { window.__b = document.querySelector("#theme-grid button"); }); await A.p.click('#theme-grid button:has-text("Ocean")'); const one = await on(); assert.strictEqual(one.length, 1); assert.match(one[0], /Ocean/); assert.ok(await A.p.evaluate(() => window.__b.isConnected), "the skins are not rebuilt");
  await A.p.fill("#skin-q", "red"); assert.ok(await A.p.$$eval("#theme-grid button", (e) => e.length > 0 && e.length < 30)); await A.p.fill("#skin-q", ""); assert.ok(await A.p.$$eval("#theme-grid button", (e) => e.length > 20)); await A.end();
});
test("singing with a song: a closed note map rests, an open one follows; small numbers stay calm; the keyboard catches up", { skip }, async () => {
  const A = await open(); await A.tab("song"); await A.p.setInputFiles("#song-file", file); await A.p.waitForFunction(() => PMTEST.n5().song.track && !document.getElementById("nm-box").hidden, null, { timeout: 25000 }); await A.p.evaluate(() => { document.getElementById("nm-box").open = false; }); await A.p.waitForTimeout(200); await watch(A.p, "nm-cv");
  await A.p.evaluate(() => { document.getElementById("toggle").click(); document.getElementById("song-play").click(); window.__t = 0; new MutationObserver(() => window.__t++).observe(document.getElementById("readout"), { childList: true }); }); await A.p.waitForTimeout(3000);
  const r = await A.p.evaluate(() => [window.__n, window.__t, document.getElementById("song-time").textContent, +document.getElementById("song-seek").value]); assert.strictEqual(r[0], 0, "closed map: not drawn"); assert.ok(r[1] >= 4 && r[1] <= 30, "Hz changes: " + r[1]); assert.match(r[2], /^0:0[2-4] \//); assert.ok(r[3] > 1.5, "the slider moves");
  assert.match(await A.p.$eval("#st-pct", (e) => e.textContent), /^\d+%$/); await A.p.evaluate(() => { document.getElementById("nm-box").open = true; document.getElementById("nm-cv").scrollIntoView({ block: "center" }); }); await A.p.waitForFunction(() => window.__n > 4, null, { timeout: 4000 }); await drawn(A.p, "nm-cv");
  await A.tab("free"); await A.p.waitForFunction(() => document.querySelector("#kb-card .sung"), null, { timeout: 8000 }); await A.p.evaluate(() => document.getElementById("toggle").click()); await A.p.waitForFunction(() => !document.querySelector("#kb-card .sung"), null, { timeout: 4000 }); await A.end();
});
test("changing the instrument finishes its work, and every groove, exercise and rhythm has a clean tip", { skip }, async () => {
  const A = await open(); await A.p.waitForTimeout(100);
  const bad = await A.p.evaluate(() => { const P = PMTEST.pw(), B = (n, L) => L.filter((x) => !x.tip || /undefined|NaN|null/.test(x.tip)).map((x) => n + ": " + x.name + ": " + x.tip); return B("groove", P.STYLES).concat(B("exercise", P.EX), B("rhythm", P.RHY)); }); assert.deepStrictEqual(bad, []);
  /* the last step of the change puts the chart back around the middle of what the instrument plays */
  const vals = await A.p.$$eval("#player option", (o) => o.map((x) => x.value)); assert.ok(vals.includes("bass") && vals.includes("tsax")); await A.tab("free"); const mid = () => A.p.evaluate(() => { const c = document.getElementById("trace"); return c.toDataURL().length; }), one = await mid(); await A.p.selectOption("#player", "bass"); await A.p.waitForTimeout(700); assert.notStrictEqual(await mid(), one, "the chart moved"); await A.p.selectOption("#player", vals[0]);
  await A.tab("jam"); await A.p.click("#gv-play"); await A.p.waitForFunction(() => document.querySelector("#gv-chips .cur"), null, { timeout: 8000 }); await A.p.selectOption("#player", vals[1]); await A.p.waitForTimeout(700); await A.p.waitForFunction(() => document.querySelector("#gv-chips .cur"), null, { timeout: 8000 }); await A.end();
});
test("harmony and duet lines stay in the key for every instrument", { skip }, async () => {
  /* C major sounding: written C for a voice, D for tenor and soprano sax, A for alto. A third over C, D, E, F, G, A, B is E, F, G, A, B, C, D */
  const A = await open(); for (const [v, root] of [["voice", 0], ["guitar", 0], ["bass", 0], ["tsax", 2], ["ssax", 2], ["asax", 9]]) {
    await A.p.selectOption("#player", v); const r = await A.p.evaluate((root) => { const k = document.getElementById("key-root"); k.value = root; k.dispatchEvent(new Event("change")); const P = PMTEST.pw(), N = [60, 62, 64, 65, 67, 69, 71]; return [N.map((m) => P.hsNote(m, "up3")), N.map((m) => P.duetNote(m, 2)), N.map((m) => P.hsNote(m, "dn3"))]; }, root);
    assert.deepStrictEqual(r, [[64, 65, 67, 69, 71, 72, 74], [64, 65, 67, 69, 71, 72, 74], [57, 59, 60, 62, 64, 65, 67]], v);
  } await A.end();
});
