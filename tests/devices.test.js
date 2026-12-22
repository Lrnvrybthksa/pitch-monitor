/* Practice from several devices: named in the reports, added together, nothing lost and nothing counted twice. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");
const { serve } = require("./helpers/server");

const min = (m, good = 0.8, ex = []) => ({ sing: m * 60000 + 0.123 * m, good: m * 60000 * good, ex, lo: 50, hi: 60 + (m % 7) });
const key = (back) => { const d = new Date(); d.setDate(d.getDate() - back); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
let srv, b; test.before(async () => { srv = await serve(); b = await chromium.launch(); }); test.after(async () => { await b.close(); srv.close(); });
async function device(days, name) {
  const c = await b.newContext({ viewport: { width: 390, height: 800 }, acceptDownloads: true }), p = await c.newPage(), errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.accept());
  await p.goto(srv.url + "?test&nosw"); await p.waitForFunction(() => window.PMTEST && PMTEST.dv);
  if (days) { await p.evaluate((d) => localStorage.setItem("pm.days", JSON.stringify(d)), days); await p.reload(); await p.waitForFunction(() => window.PMTEST && PMTEST.dv); }
  const menu = async () => { await p.click("#menu-btn"); await p.evaluate(() => { document.getElementById("prog").open = true; }); }; await menu(); if (name) { await p.fill("#dv-name", name); await p.press("#dv-name", "Tab"); }
  const D = { p, errs, total: () => p.evaluate(() => { const a = PMTEST.dv().all; return Math.round(Object.keys(a).reduce((s, k) => s + a[k].sing, 0) / 60000); }), dv: (f) => p.evaluate(f),
    async send() { const w = p.waitForEvent("download"); await p.click("#dv-send"); const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pm-dev-")), "practice.txt"); await (await w).saveAs(f); return f; },
    async add(f) { await p.evaluate(() => { document.getElementById("dv-msg").textContent = ""; }); await p.setInputFiles("#dv-file", f); await p.waitForFunction(() => document.getElementById("dv-msg").textContent); return p.textContent("#dv-msg"); },
    async backup() { const w = p.waitForEvent("download"); await p.evaluate(() => document.getElementById("bk-save").click()); const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pm-dev-")), "backup.json"); await (await w).saveAs(f); return f; },
    async load(f) { await Promise.all([p.waitForNavigation({ timeout: 15000 }), p.setInputFiles("#bk-file", f)]); await p.waitForFunction(() => window.PMTEST && PMTEST.dv); await menu(); },
    async end() { assert.deepStrictEqual(errs, []); await c.close(); } };
  return D;
}

test("the report and the check-in say at the top which device they're from and when its history starts", async () => {
  const A = await device({ [key(40)]: min(10), [key(1)]: min(5) }, "Phone"), start = await A.dv(() => { const k = Object.keys(PMTEST.dv().days).sort()[0].split("-"); return new Date(+k[0], k[1] - 1, +k[2]).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); });
  const t = await A.dv(() => [PMTEST.dv().report(), PMTEST.dv().check()]);
  for (const x of t) { const l = x.split("\n"); assert.strictEqual(l[1], "From: Phone. This device's history starts " + start + ". Only practice from this device is included."); assert.strictEqual(x.split("From: Phone").length, 2, "said once"); }
  await A.p.reload(); await A.p.waitForFunction(() => window.PMTEST && PMTEST.dv); assert.match(await A.dv(() => PMTEST.dv().line), /^From: Phone\./, "the name is kept"); await A.end();
  const N = await device(null, "  My\n Laptop  "); assert.match(await N.dv(() => PMTEST.dv().line), /^From: My Laptop\. No practice saved/); await N.end();
});

test("two devices end up with the same total, however often and in whatever order files are added", async () => {
  const A = await device({ [key(9)]: min(10), [key(1)]: min(20, 0.5, [{ n: "Scale", s: 70 }]), [key(0)]: min(5) }, "Phone"), B = await device({ [key(5)]: min(30), [key(1)]: min(15, 0.9, [{ n: "Hum", s: 90 }]) }, "Laptop");
  const a1 = await A.send(), m = await B.add(a1); assert.match(m, /Added 35 min.*Together: 80 min/); assert.strictEqual(await B.total(), 80); assert.match(await B.add(a1), /Nothing new/); assert.strictEqual(await B.total(), 80);
  const day = await B.p.evaluate((k) => PMTEST.dv().all[k], key(1)); assert.strictEqual(Math.round(day.sing / 60000), 35); assert.strictEqual(day.ex.length, 2);
  await A.add(await B.send()); assert.strictEqual(await A.total(), 80);
  /* more practice on the phone, then the old file again after the new one */
  await A.p.evaluate((k) => { PMTEST.dv().days[k].sing += 600000; PMTEST.dv().save(); }, key(0)); await B.add(await A.send()); assert.strictEqual(await B.total(), 90); await B.add(a1); assert.strictEqual(await B.total(), 90);
  /* a third device passes both along */
  const C = await device({ [key(2)]: min(7) }, "Tablet"); await C.add(await B.send()); assert.strictEqual(await C.total(), 97); await A.add(await C.send()); assert.strictEqual(await A.total(), 97);
  const line = await B.dv(() => PMTEST.dv().line); assert.match(line, /^From: Laptop\. .*also include Phone \(history starts/);
  await B.p.reload(); await B.p.waitForFunction(() => window.PMTEST && PMTEST.dv); assert.strictEqual(await B.total(), 90, "kept after closing"); if (process.env.SHOTDIR) { await A.p.evaluate(() => document.getElementById("dv-name").scrollIntoView()); await A.p.screenshot({ path: process.env.SHOTDIR + "/dev.png" }); }
  assert.match(await A.add(a1), /made on this device/); fs.writeFileSync(a1, "hello"); assert.match(await A.add(a1), /isn't a practice file/); assert.strictEqual(await A.total(), 97);
  for (const x of [A, B, C]) await x.end();
});

test("clearing or removing a device sticks, and doesn't touch the other device's own practice", async () => {
  const A = await device({ [key(3)]: min(10) }, "Phone"), B = await device({ [key(2)]: min(20) }, "Laptop"); await B.add(await A.send()); const bf = await B.send();
  await A.p.click("#prog-clear"); assert.strictEqual(await A.total(), 0); await A.add(bf); assert.strictEqual(await A.total(), 20, "my cleared days don't come back from the other device");
  await B.add(await A.send()); assert.strictEqual(await B.total(), 20);
  await B.p.click('#dv-list button:has-text("Remove") >> nth=0'); const D3 = await device({ [key(4)]: min(3) }, "Tablet"); await D3.add(bf); await B.add(await D3.send()); assert.strictEqual(await B.total(), 23, "a removed device isn't brought back by a third one");
  for (const x of [A, B, D3]) await x.end();
});

test("backups add practice days: nothing is replaced, and days copied by an old backup count once", async () => {
  const old = { [key(8)]: min(10), [key(7)]: min(12), [key(6)]: min(14) }, A = await device(old, "Phone"), B = await device({ [key(2)]: min(20) }, "Laptop");
  await B.load(await A.backup()); assert.strictEqual(await B.total(), 56); assert.match(await B.dv(() => PMTEST.dv().line), /^From: Laptop/, "a loaded backup doesn't rename this device"); await B.add(await A.send()); assert.strictEqual(await B.total(), 56);
  /* the phone's history was copied here by an older version of the app; since then both practiced */
  const C = await device({ ...old, [key(1)]: min(9) }, "Old laptop"); await C.add(await A.send()); assert.strictEqual(await C.total(), 45);
  /* a backup from before devices had names */
  const f = await A.backup(), o = JSON.parse(fs.readFileSync(f)); delete o.dev; fs.writeFileSync(f, JSON.stringify(o)); const E = await device({ [key(3)]: min(4) }, "Tablet"); await E.add(f); await E.add(f); assert.strictEqual(await E.total(), 40); await E.add(await A.send()); assert.strictEqual(await E.total(), 40, "recognised when the phone itself shows up");
  await A.load(f); assert.strictEqual(await A.total(), 36);
  for (const x of [A, B, C, E]) await x.end();
});

test("long histories are kept whole, and broken data in a file is ignored", async () => {
  const D = {}; for (let i = 0; i < 400; i++) D[key(i)] = min(1); const A = await device(D, "Phone"); await A.p.evaluate(() => PMTEST.dv().save()); await A.p.reload(); await A.p.waitForFunction(() => window.PMTEST && PMTEST.dv);
  assert.strictEqual(await A.total(), 400); assert.strictEqual(await A.p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("pm.days"))).length), 120);
  await A.p.evaluate((k) => PMTEST.dv().merge({ "bad!": { days: {} }, dgood1: { name: "<b>x</b>", days: { [k]: { sing: -5, good: 9e9, ex: "no" }, nope: { sing: 1 }, "2024-01-01": { sing: 60000, good: 9e9, ex: [null, { n: 1, s: 5 }] } } } }, "dgood1"), key(0));
  assert.strictEqual(await A.total(), 401); assert.strictEqual(await A.p.evaluate(() => PMTEST.dv().all["2024-01-01"].good), 60000); await A.end();
});

test("loading a backup adds what's missing, keeps what's here, and loading it again changes nothing", async () => {
  const A = await device({ [key(2)]: min(5) }, "Phone"), B = await device({ [key(1)]: min(5) }, "Laptop"), put = (p, o) => p.evaluate((x) => Object.keys(x).forEach((k) => localStorage.setItem(k, JSON.stringify(x[k]))), o);
  const re = async (X) => { await X.p.reload(); await X.p.waitForFunction(() => window.PMTEST && PMTEST.dv); await X.p.click("#menu-btn"); await X.p.evaluate(() => { document.getElementById("prog").open = true; }); };
  await put(A.p, { "pm.notebook": [{ title: "One", id: "p1", text: "phone version" }, { title: "Two", id: "p2", text: "b" }], "pm-scores": { S: [{ d: 1, id: 1, m: 50 }, { d: 3, id: 3, m: 70 }] }, "pm-score2": { free: [{ d: 5, s: 80, p: {} }] }, "pm.earBest": { int1: 90, ch1: 40 }, "pm.prefs": { smooth: 1 }, "pm-lyrics": { S: { text: "phone" }, T: { text: "t" } } }); await re(A);
  await put(B.p, { "pm.notebook": [{ title: "One", id: "p1", text: "laptop version" }], "pm-scores": { S: [{ d: 1, id: 1, m: 50 }, { d: 2, id: 2, m: 60 }] }, "pm.earBest": { int1: 60, ch1: 70 }, "pm.prefs": { smooth: 3 }, "pm-lyrics": { S: { text: "laptop" } } }); await re(B);
  const f = await A.backup(), see = () => B.p.evaluate(() => { const g = (k) => JSON.parse(localStorage.getItem(k)); return { nb: g("pm.notebook").map((n) => n.title + ":" + n.text), sc: g("pm-scores").S.map((x) => x.id), s2: g("pm-score2").free.length, ear: g("pm.earBest"), smooth: g("pm.prefs").smooth, ly: [g("pm-lyrics").S.text, g("pm-lyrics").T.text] }; });
  await B.load(f); const one = await see(); assert.deepStrictEqual(one, { nb: ["One:laptop version", "One (from backup):phone version", "Two:b"], sc: [1, 2, 3], s2: 1, ear: { int1: 90, ch1: 70 }, smooth: 3, ly: ["laptop", "t"] }); assert.strictEqual(await B.total(), 10);
  await B.load(f); assert.deepStrictEqual(await see(), one); assert.strictEqual(await B.total(), 10);
  await B.p.evaluate(() => { document.getElementById("bk-how").value = "same"; }); await B.load(f); const s = await see(); assert.deepStrictEqual(s.nb, ["One:phone version", "Two:b"]); assert.strictEqual(s.smooth, 1); assert.strictEqual(await B.total(), 10, "practice is never replaced");
  await A.end(); await B.end();
});

test("a device that runs out of space while loading a backup keeps everything it had", async () => {
  const A = await device({ [key(2)]: min(5) }, "Phone"), f = await A.backup(), o = JSON.parse(fs.readFileSync(f)); o.data["pm-lyrics"] = JSON.stringify({ S: { text: "x".repeat(6e6) } }); o.data["pm.melodies"] = '[{"name":"new"}]'; fs.writeFileSync(f, JSON.stringify(o));
  const B = await device({ [key(1)]: min(7) }, "Laptop"); await B.p.evaluate(() => localStorage.setItem("pm.melodies", '[{"name":"mine"}]')); await B.p.reload(); await B.p.waitForFunction(() => window.PMTEST && PMTEST.dv);
  await B.p.setInputFiles("#bk-file", f); await B.p.waitForFunction(() => /couldn't be loaded/.test(document.getElementById("bk-msg").textContent)); assert.strictEqual(await B.p.evaluate(() => localStorage.getItem("pm.melodies")), '[{"name":"mine"}]'); assert.strictEqual(await B.total(), 7); await A.end(); await B.end();
});

/* pasting a plan the way it's done in the app */
const paste = (X, t) => X.p.evaluate((v) => { const i = document.getElementById("pl-in"); i.value = v; i.dispatchEvent(new Event("input")); document.getElementById("pl-save").click(); }, t);
const plan = (X, k) => X.p.evaluate((q) => { const p = PMTEST.dv().CO.plans[q]; return p ? p.items.map((it) => (it.done ? "x " : "- ") + (it.id || it.n)) : null; }, k);
const tick = (X, k, i, on = true) => X.p.evaluate(([q, j, o]) => { const d = PMTEST.dv(); d.tick(d.CO.plans[q].items[j], o); d.CO.hw.length; }, [k, i, on]);
const did = (X, n, s) => X.p.evaluate(([a, b]) => { PMTEST.dv().CO.eh.push({ d: Date.now(), n: a, g: "High notes", s: b, v: PMTEST.dv().DEV.id }); }, [n, s]);
const PLAN = (k) => "PLAN\nDAY " + k + " | 18:00 | Easy start\n- Hiss timer | 3 min\n- Short high holds | 5 min | start A3\n- Ear games | 5 min\nHOMEWORK: Short high holds | 80% | by " + key(-5) + "\nHOMEWORK: Drink water before singing | by " + key(-5) + "\nEND";

test("a plan pasted on the phone shows on the tablet, ticks go both ways, and both results are kept", async () => {
  const A = await device(null, "Phone"), B = await device({ [key(0)]: min(6) }, "Tablet"), k = key(0); await paste(A, PLAN(k)); const start = await plan(A, k); assert.strictEqual(start.length, 3, JSON.stringify(start));
  assert.match(await B.add(await A.send()), /plan and results are up to date/); assert.deepStrictEqual(await plan(B, k), start); assert.strictEqual(await B.p.evaluate(() => PMTEST.dv().CO.hw.length), 2);
  /* different items ticked, and the same exercise done, on both */
  await tick(A, k, 0); await tick(A, k, 1); await did(A, "Short high holds", 81); await tick(B, k, 1); await tick(B, k, 2); await did(B, "Short high holds", 64);
  const fa = await A.send(); await B.add(fa); await A.add(await B.send()); await B.add(fa);
  for (const X of [A, B]) {
    assert.deepStrictEqual((await plan(X, k)).map((x) => x[0]), ["x", "x", "x"]); assert.deepStrictEqual(await X.p.evaluate((q) => PMTEST.dv().res(q, PMTEST.dv().CO.plans[q].items[1]).map((e) => e.s), k), [81, 64]);
    const t = await X.p.evaluate(() => { PMTEST.dv().dayView(); return document.getElementById("co-day").innerText || document.getElementById("co-day").textContent; });
    assert.match(t, /Hiss timer · 3 min\s*Ticked on Phone\s*▶/); assert.match(t, /Ticked on Phone and Tablet\. 81% on Phone at .* · 64% on Tablet at /); assert.match(t, /Ticked on Tablet/); assert.match(t, /Tablet 6 min/);
    const c = await X.dv(() => PMTEST.dv().check()); assert.match(c, /Last 7 days by device:\n- .*Tablet 6 min.*Short high holds 81% on Phone at .*, Short high holds 64% on Tablet at/); assert.match(c, /\[done on Phone and Tablet\] Short high holds/);
  }
  /* the homework follows from the results too, wherever they were sung */
  assert.ok(await A.p.evaluate(() => PMTEST.dv().CO.hw.some((h) => h.n === "Short high holds")));
  if (process.env.SHOTDIR) { await A.p.click("#menu-close"); await A.p.click('[data-mode="coach"]'); await A.p.click('[data-cot="plans"]'); await A.p.waitForTimeout(400); await A.p.evaluate(() => document.getElementById("co-cal").scrollIntoView()); await A.p.screenshot({ path: process.env.SHOTDIR + "/plan.png" }); await A.p.click("#menu-btn"); }
  /* unticking goes along, and it all survives closing the app */
  await A.p.waitForTimeout(5); await tick(A, k, 2, false); await B.add(await A.send()); assert.strictEqual((await plan(B, k))[2][0], "-"); await A.add(await B.send()); assert.strictEqual((await plan(A, k))[2][0], "-");
  await B.p.reload(); await B.p.waitForFunction(() => window.PMTEST && PMTEST.dv); assert.deepStrictEqual((await plan(B, k)).map((x) => x[0]), ["x", "x", "-"]); await A.end(); await B.end();
});

test("the newer plan wins and keeps the ticks, and removed things stay removed", async () => {
  const A = await device(null, "Phone"), B = await device(null, "Tablet"), k = key(0), k2 = key(-1); await paste(A, PLAN(k)); await paste(A, PLAN(k2)); const old = await A.send(); await B.add(old); await tick(B, k, 1);
  await A.p.waitForTimeout(5); await paste(A, "PLAN\nDAY " + k + " | 19:00 | New\n- Short high holds | 5 min\n- Calm breath | 2 min\nEND"); await A.add(await B.send()); await B.add(await A.send());
  for (const X of [A, B]) assert.deepStrictEqual(await plan(X, k), ["x Short high holds", "- box"]);
  /* the removed day and homework don't come back with an older file */
  await A.p.evaluate((q) => { const d = PMTEST.dv(); document.querySelector('[data-mode="coach"]').click(); d.topRender(); [...document.querySelectorAll("#co-hw button")].filter((b) => b.textContent === "✕")[0].click(); }, k2); const left = await A.p.evaluate(() => PMTEST.dv().CO.hw.length); assert.strictEqual(left, 1);
  await A.p.evaluate(([q]) => { PMTEST.dv().CO.plx[q] = Date.now(); delete PMTEST.dv().CO.plans[q]; }, [k2]); await A.add(await B.send()); assert.strictEqual(await plan(A, k2), null); assert.strictEqual(await A.p.evaluate(() => PMTEST.dv().CO.hw.length), 1);
  await B.add(await A.send()); assert.strictEqual(await plan(B, k2), null); assert.strictEqual(await B.p.evaluate(() => PMTEST.dv().CO.hw.length), 1); await A.end(); await B.end();
});

test("exercises from the coach and song scores go along, once each, and odd files do no harm", async () => {
  const A = await device(null, "Phone"), B = await device(null, "Tablet"), k = key(0); await paste(A, "PLAN\nDAY " + k + " | 19:00 | Low\n- Short high holds | 5 min\nEXERCISE: Low bounce | steps 0 4 0 -1 0 | hold 0.6 | start A3 | Say mum\nEND");
  await A.p.evaluate(() => localStorage.setItem("pm-scores", JSON.stringify({ Tune: [{ d: Date.now(), id: 5, m: 77, v: PMTEST.dv().DEV.id }] }))); await B.p.evaluate(() => localStorage.setItem("pm-scores", JSON.stringify({ Tune: [{ d: Date.now(), id: 6, m: 66, v: PMTEST.dv().DEV.id }] })));
  const f = await A.send(); await B.add(f); await B.add(f); assert.deepStrictEqual(await B.p.evaluate(() => JSON.parse(localStorage.getItem("pm-scores")).Tune.map((x) => x.m).sort()), [66, 77]); assert.strictEqual(await B.p.evaluate(() => PMTEST.co3().EX.filter((e) => e.cx).length), await A.p.evaluate(() => PMTEST.co3().EX.filter((e) => e.cx).length)); assert.ok(await B.p.evaluate(() => PMTEST.co3().EX.some((e) => e.cx)));
  await B.p.evaluate((q) => PMTEST.dv().plAdd({ plan: { plans: { bad: 1, [q]: { at: 9e15, items: [null, { t: "br", id: "zzz" }, { t: "note", n: "<img src=x onerror=boom()>" }] } }, hw: [{ kind: "x" }, 5], asks: "no", cx: [{ name: "Bad", steps: ["a"] }], eh: [{ d: "x" }, null] }, scores: { "pm-scores": { T: [null, { d: 1 }] } } }), key(-2)); assert.deepStrictEqual(await plan(B, key(-2)), ["-  img src=x onerror=boom() "]);
  await A.end(); await B.end();
});
