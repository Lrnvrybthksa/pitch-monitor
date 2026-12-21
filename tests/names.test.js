/* The app is one big script, so two features that pick the same name silently clash: the later one replaces the
   earlier, and the earlier feature breaks with no error (this happened with smLoad, swMsg, SEC_COL and VC).
   Every top-level function and variable name in index.html must be used once. */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const { HTML } = require("./helpers/app");

test("no two parts of the app share a top-level name", () => {
  const src = fs.readFileSync(HTML, "utf8"), seen = {}, dup = [];
  for (const m of src.matchAll(/^  (?:function ([A-Za-z0-9_$]+)\s*\(|var ([A-Za-z0-9_$]+)\s*=)/gm)) {
    const n = m[1] || m[2]; if (seen[n]) dup.push(n); seen[n] = 1;
  }
  assert.deepStrictEqual(dup, [], "names used twice: " + dup.join(", "));
});

test("no two elements share an id", () => {
  const src = fs.readFileSync(HTML, "utf8"), seen = {}, dup = [];
  for (const m of src.matchAll(/ id="([^"]+)"/g)) { if (seen[m[1]]) dup.push(m[1]); seen[m[1]] = 1; }
  assert.deepStrictEqual(dup, [], "ids used twice: " + dup.join(", "));
});
