/* Song files in the backup: only when ticked, each file once, and back on another device with cards, folders and comparisons. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { serve } = require("./helpers/server");
const { execFileSync } = require("child_process");
let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = chromium ? false : "Playwright not installed";

async function open(opts, init) {
  const srv = await serve(), browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 430, height: 900 }, acceptDownloads: true }, opts)), page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (init) await page.addInitScript(init);
  await page.goto(srv.url + "?test&nosw"); await page.waitForTimeout(300);
  return { srv, browser, ctx, page, errors, close: async () => { await browser.close(); srv.close(); } };
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sgbk-")); test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/* the files as they are on the device: name, folder, bytes */
const files = (p) => p.evaluate(async () => {
  const db = await new Promise((r) => { const q = indexedDB.open("pitchy-files"); q.onsuccess = () => r(q.result); }), all = (s) => new Promise((r) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); });
  const sum = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); return u.length + ":" + u.reduce((a, x, i) => (a + x * (i % 97 + 1)) % 1000003, 0) + ":" + b.type; }, o = { rec: [], cmp: [] };
  for (const x of await all("recent")) o.rec.push([x.id, x.folder || "", x.label || "", !!x.pin, x.file || "", await sum(x.blob)]); for (const x of await all("cmp")) o.cmp.push([x.id, x.name, x.lag, x.a.name, await sum(x.a.blob), x.b.name, await sum(x.b.blob)]); db.close(); return o;
});
async function fill(p) {
  await p.evaluate(async () => {
    const X = PMTEST.vf(), F = (n, k, len) => new File([new Uint8Array(len).map((_, i) => (i * k) % 251)], n, { type: "audio/wav" });
    for (const f of [F("Bésame: vocals.wav", 3, 90000), F("Bésame instrumental.wav", 5, 80000), F("take 1.wav", 7, 70000), F("loose/one.mp3", 11, 60000)]) await X.recentRemember(f);
    X.SGC.d = { s1: { id: "s1", n: "Bésame", o: "Bésame: vocals.wav|90000", b: "Bésame instrumental.wav|80000", c: [{ id: "take 1.wav|70000", n: "Cover 1", d: 1, u: 1, s: 77 }, { id: "gone.wav|5", n: "Cover 0", d: 0, u: 0, s: 50 }], at: 1 } }; localStorage.setItem("pm.cards", JSON.stringify(X.SGC.d));
    const db = await new Promise((r) => { const q = indexedDB.open("pitchy-files"); q.onsuccess = () => r(q.result); }), tx = db.transaction(["recent", "cmp"], "readwrite"), st = tx.objectStore("recent"), g = st.get("take 1.wav|70000");
    g.onsuccess = () => { st.put(Object.assign(g.result, { folder: "Mis covers", label: "Baño", pin: true })); }; const a = F("Bésame: vocals.wav", 3, 90000), b = F("other take.wav", 13, 50000);
    tx.objectStore("cmp").put({ id: "c5", name: "Mine vs original", at: 5, lag: 1.5, key: 2, a: { name: a.name, type: a.type, blob: a }, b: { name: b.name, type: b.type, blob: b } }); await new Promise((r) => { tx.oncomplete = r; }); db.close();
  });
}
const menu = async (p) => { await p.click("#menu-btn"); await p.$eval("#ds-backup", (e) => { e.open = true; }); await p.waitForSelector("#bk-sglab:not([hidden])"); };
const save = async (p, f) => { const [d] = await Promise.all([p.waitForEvent("download"), p.click("#bk-save")]); await d.saveAs(f); return d.suggestedFilename(); };
const names = (z) => JSON.parse(execFileSync("python3", ["-I", "-c", "import zipfile,sys,json\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps(z.namelist()))", z]).toString());
const load = async (p, z) => { await Promise.all([p.waitForNavigation({ timeout: 15000 }), p.setInputFiles("#bk-file", z)]); await p.waitForFunction(() => window.PMTEST); await p.waitForTimeout(400); };

test("song files go in a backup when ticked, and come back on another device", { skip }, async () => {
  const A = await open(), p = A.page, cards = path.join(tmp, "cards.zip"), all = path.join(tmp, "all.zip"); let B = null;
  try {
    await fill(p); const before = await files(p); await menu(p);
    assert.match(await save(p, path.join(tmp, "s.json")), /\.json$/, "not ticked: small as before");
    await p.check("#bk-sg"); await p.waitForSelector("#bk-sgwl:not([hidden])"); assert.match(await p.textContent("#bk-sgtxt"), /3 files, 234 KB/); if (process.env.SHOT) await (await p.$("#ds-backup")).screenshot({ path: process.env.SHOT + "backup.png" });
    assert.match(await save(p, cards), /\.zip$/); assert.match(await p.textContent("#bk-msg"), /your progress and 3 song files/); assert.doesNotMatch(await p.textContent("#bk-msg"), /BandLab/); assert.strictEqual(names(cards).length, 4);
    await p.selectOption("#bk-sgw", "all"); await p.waitForFunction(() => /5 files/.test(document.getElementById("bk-sgtxt").textContent)); await save(p, all);
    const n = names(all); assert.strictEqual(n.length, 6, "the original in the comparison is packed once: " + n); assert.ok(n.some((x) => /^songs\/\d\d Bésame vocals\.wav$/.test(x)) && n.some((x) => /^songs\/\d\d looseone\.mp3$/.test(x)), n.join());
    /* only the cards' songs, on a clean device, then everything on top; twice changes nothing */
    B = await open(); const q = B.page; q.on("dialog", (d) => d.accept()); await load(q, cards); let g = await files(q); assert.deepStrictEqual(g.rec, before.rec.filter((x) => !/loose/.test(x[0]))); assert.strictEqual(await q.evaluate(() => Object.values(PMTEST.vf().SGC.d)[0].c[0].s), 77);
    for (let i = 0; i < 2; i++) { await load(q, all); g = await files(q); assert.deepStrictEqual(g, before); }
    assert.deepStrictEqual(A.errors, []); assert.deepStrictEqual(B.errors, []);
  } finally { await A.close(); if (B) await B.close(); }
});

test("files here stay as they are, a missing one is said, and studio music goes along", { skip }, async () => {
  const A = await open(), p = A.page, z = path.join(tmp, "full.zip"), cut = path.join(tmp, "cut.zip"); let B = null;
  try {
    await fill(p);
    /* a studio mix with a voice, a song that's also a recent file, and one that isn't */
    await p.evaluate(async () => { const F = (k, len) => new Blob([new Uint8Array(len).map((_, i) => (i * k) % 251)], { type: "audio/wav" }), db = await new Promise((r) => { const q = indexedDB.open("pitchy-vocal", 1); q.onupgradeneeded = () => q.result.createObjectStore("kv"); q.onsuccess = () => r(q.result); }), tx = db.transaction("kv", "readwrite"), s = tx.objectStore("kv"); s.put({ id: "m1", name: "Mix", key: "auto", tracks: [{ id: "t1", name: "Me", kind: "voice" }, { id: "t2", name: "Band", kind: "music" }, { id: "t3", name: "Beat", kind: "music" }] }, "proj"); s.put(F(17, 4000), "a:t1"); s.put(F(5, 80000), "a:t2"); s.put(F(19, 80000), "a:t3"); await new Promise((r) => { tx.oncomplete = r; }); db.close(); });
    await menu(p); await p.check("#bk-sg"); await save(p, z); const n = names(z); assert.deepStrictEqual([n.filter((x) => /^songs/.test(x)).length, n.filter((x) => /^recordings/.test(x)).length], [3, 2], n.join());
    /* one song file is gone from the zip, and the other device already has the take under its own name */
    execFileSync("python3", ["-I", "-c", "import zipfile,sys\na=zipfile.ZipFile(sys.argv[1]);b=zipfile.ZipFile(sys.argv[2],'w')\nfor n in a.namelist():\n  if 'vocals' not in n: b.writestr(n,a.read(n))\nb.close()", z, cut]);
    B = await open(); const q = B.page; q.on("dialog", (d) => d.accept());
    await q.evaluate(async () => { await PMTEST.vf().recentRemember(new File([new Uint8Array(70000).map((_, i) => (i * 7) % 251)], "take 1.wav", { type: "audio/wav" })); const db = await new Promise((r) => { const w = indexedDB.open("pitchy-files"); w.onsuccess = () => r(w.result); }), tx = db.transaction("recent", "readwrite"), s = tx.objectStore("recent"), g = s.get("take 1.wav|70000"); g.onsuccess = () => s.put(Object.assign(g.result, { label: "Mine here" })); await new Promise((r) => { tx.oncomplete = r; }); db.close(); });
    await load(q, cut); await q.waitForFunction(() => /1 song file couldn't come back/.test((document.getElementById("pm-toast") || {}).textContent || "")); let g = await files(q); assert.strictEqual(g.rec.length, 2); const t = g.rec.find((x) => /take/.test(x[0])); assert.deepStrictEqual(t.slice(1, 4), ["Mis covers", "Mine here", true]);
    const v = await q.evaluate(async () => { const X = PMTEST.vf(), db = await new Promise((r) => { const w = indexedDB.open("pitchy-vocal", 1); w.onsuccess = () => r(w.result); }), get = (k) => new Promise((r) => { const w = db.transaction("kv").objectStore("kv").get(k); w.onsuccess = () => r(w.result); }), P = await get("proj"), o = [P.name]; for (const T of P.tracks) { const u = new Uint8Array(await (await get("a:" + T.id)).arrayBuffer()); o.push([T.name, u.length, u[1]]); } db.close(); return o; }); assert.deepStrictEqual(v, ["Mix", ["Me", 4000, 17], ["Band", 80000, 5], ["Beat", 80000, 19]]);
    /* the same backup again, whole this time: only what's missing is added */
    await load(q, z); g = await files(q); assert.strictEqual(g.rec.length, 3); assert.strictEqual(await q.evaluate(() => localStorage.getItem("pmx-bkmiss")), null); assert.deepStrictEqual(A.errors.concat(B.errors), []);
  } finally { await A.close(); if (B) await B.close(); }
});
