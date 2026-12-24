/* Loads the app's audio engine (pitch finder, song analysis, splitter) straight out of index.html, so the tests always
   check the real code. The app is one big script, so the pieces are cut out between comment/function markers; if a
   marker is renamed, the error says which one. */
const fs = require("fs");
const path = require("path");

const HTML = path.join(__dirname, "..", "..", "index.html");

function cut(src, from, to) {
  const a = src.indexOf(from);
  if (a < 0) throw new Error("tests/helpers/app.js: marker not found in index.html: " + JSON.stringify(from));
  const b = src.indexOf(to, a + from.length);
  if (b < 0) throw new Error("tests/helpers/app.js: end marker not found in index.html: " + JSON.stringify(to));
  return src.slice(a, b);
}

function loadEngine(opts) {
  opts = opts || {};
  const src = fs.readFileSync(opts.file || HTML, "utf8");
  const code =
    cut(src, "  function median(a)", "  /* ---------- YIN pitch detection") +
    cut(src, "  /* ---------- YIN pitch detection", "  /* ---------- settings") +
    cut(src, "  /* Overtone score", "  function songLoadFile");
  const prefs = Object.assign({}, opts.prefs);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /* setTimeout runs at once: the app only uses it here to let the page breathe between chunks */
  const api = new Function("a4", "clamp", "setTimeout", "prefs",
    code + ";return { yin: yin, yinConf: function () { return yinConf; }, yinDiff: yinDiff, octLow: octLow, yinCands: yinCands," +
    " centerOnly: centerOnly, analyzeBuffer: analyzeBuffer, analyzeCore: analyzeCore, aisSplit: aisSplit };")(440, clamp, (f) => f(), prefs);
  api.prefs = prefs;
  return api;
}

module.exports = { loadEngine, HTML };
