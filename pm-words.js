/* Pitch Monitor: words. Loaded only when it's needed (Coach › Skills › Vowels, and voice commands).
   1. Which vowel is being sung (vowelRead): the strength of each overtone is compared with what a mouth shaped for each
      vowel would let through. Works from the pitch the app already found.
   2. Which vowel to hold in a word (wordVowel): Spanish by its spelling rules, English from a list of common song words.
   3. Voice commands (cmdFeat, cmdMatch): compares what was said with your own recordings of each command.
   Nothing here records, saves or sends anything; it only does the sums. */
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.PMW = make(); })(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  /* the two main resonances of each vowel (Hz) for an average low voice; other voices are the same shape, scaled */
  var V = {
    en: { ee: [320, 2280], ih: [420, 1980], eh: [560, 1800], ae: [670, 1700], ah: [740, 1180], uh: [620, 1220], aw: [610, 930], oh: [480, 930], uu: [450, 1120], oo: [340, 980] },
    es: { ee: [300, 2200], eh: [470, 1830], ah: [700, 1300], oh: [480, 960], oo: [330, 850] }
  };
  var fftN = 0, cosT, sinT, rev;
  function fft(re, im) {
    var n = re.length, i, j, k, s, h, st, a, b, tr, ti;
    if (fftN !== n) { fftN = n; cosT = new Float64Array(n / 2); sinT = new Float64Array(n / 2); rev = new Uint32Array(n); for (i = 0; i < n / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / n); sinT[i] = Math.sin(2 * Math.PI * i / n); } for (i = 1, j = 0; i < n; i++) { k = n >> 1; for (; j & k; k >>= 1) j ^= k; j ^= k; rev[i] = j; } }
    for (i = 0; i < n; i++) if (i < rev[i]) { tr = re[i]; re[i] = re[rev[i]]; re[rev[i]] = tr; ti = im[i]; im[i] = im[rev[i]]; im[rev[i]] = ti; }
    for (s = 2; s <= n; s <<= 1) { h = s >> 1; st = n / s; for (i = 0; i < n; i += s) for (j = 0, k = 0; j < h; j++, k += st) { a = i + j; b = a + h; tr = re[b] * cosT[k] + im[b] * sinT[k]; ti = im[b] * cosT[k] - re[b] * sinT[k]; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; } }
  }
  function res(f, F, B) { var h = B * B / 4, p = F * F + h, a = f - F, b = f + F; return 10 * Math.log10(p * p / ((a * a + h) * (b * b + h))); }
  function bark(f) { return 26.81 * f / (1960 + f) - 0.53; }

  /* overtone levels in dB: the peak near each multiple of the pitch */
  function overtones(x, sr, f0) {
    var N = x.length, n = 8192, re = new Float64Array(n), im = new Float64Array(n), i, k, top = Math.min(3700, sr * 0.46), o = [], bin = sr / n, max = -200;
    for (i = 0; i < N; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / N));
    fft(re, im);
    for (k = 1; k * f0 <= top; k++) { var w = Math.min(0.4, 0.12 + 0.015 * k) * f0, a = Math.max(1, Math.round((k * f0 - w) / bin)), b = Math.round((k * f0 + w) / bin), m = 1e-14; for (i = a; i <= b; i++) m = Math.max(m, re[i] * re[i] + im[i] * im[i]); var d = 10 * Math.log10(m); o.push({ f: k * f0, d: d }); if (d > max) max = d; }
    for (i = 0; i < o.length; i++) { o[i].raw = Math.max(-80, o[i].d - max); o[i].d = Math.max(-50, o[i].d - max); o[i].w = 0.15 + Math.pow(10, o[i].d / 22); }
    return o;
  }
  /* the resonances that best explain the overtones. s: size of this voice (1 = average low voice, about 1.15 high voice) */
  function vowelRead(x, sr, f0, s) {
    s = s || 1.08; if (!(f0 > 60) || f0 > 700) return null; var H = overtones(x, sr, f0), n = H.length, i, j, k, z; if (n < 4) return null;
    var A = [], B = [], C = [], F; for (F = 230; F <= 1000; F *= 1.07) A.push(F * s); for (F = 620; F <= 2700; F *= 1.05) B.push(F * s); [2350, 2650, 3000].forEach(function (q) { C.push(q * s); });
    var tab = function (L, bw) { return L.map(function (q) { return H.map(function (h) { return res(h.f, q, bw(q)); }); }); };
    var ta = tab(A, function () { return 90; }), tb = tab(B, function (q) { return 70 + q * 0.04; }), tc = tab(C, function () { return 190; }), t4 = H.map(function (h) { return res(h.f, 3550 * s, 280); }), u = H.map(function (h) { return Math.log2(h.f / 500); });
    var W = 0, U = 0; for (k = 0; k < n; k++) { W += H[k].w; U += H[k].w * u[k]; } U /= W; var uu = 0; for (k = 0; k < n; k++) uu += H[k].w * (u[k] - U) * (u[k] - U);
    var P0 = -3, PR = 2.5 * W, best = 1e9, sw = 0, s1 = 0, s2 = 0, r = new Float64Array(n), all = [];
    for (i = 0; i < A.length; i++) for (j = 0; j < B.length; j++) { if (B[j] < A[i] * 1.22) continue; var bz = 1e9; for (z = 0; z < C.length; z++) { if (C[z] < B[j] * 1.1) continue;
      var m = 0, c = 0, e = 0, q2; for (k = 0; k < n; k++) { r[k] = H[k].d - ta[i][k] - tb[j][k] - tc[z][k] - t4[k]; m += H[k].w * r[k]; } /* the first overtone alone may stand out (breathy or soft voices) */ var ex = Math.max(-12, Math.min(12, 0.6 * (r[0] - (m - H[0].w * r[0]) / (W - H[0].w) - P0 * (u[0] - U)))); r[0] -= ex; m -= H[0].w * ex; m /= W; for (k = 0; k < n; k++) c += H[k].w * (r[k] - m) * (u[k] - U);
      var sl = (c + PR * P0) / (uu + PR); for (k = 0; k < n; k++) { q2 = r[k] - m - sl * (u[k] - U); e += H[k].w * q2 * q2; } e = (e + PR * (sl - P0) * (sl - P0)) / W; if (e < bz) bz = e; }
      if (bz < 1e8) { all.push([bz, A[i], B[j]]); if (bz < best) best = bz; } }
    /* averaged over the near-best answers, so it moves smoothly */
    var T = Math.max(1, best * 0.12); all.forEach(function (a) { var g = Math.exp(-(a[0] - best) / T); if (g < 1e-3) return; sw += g; s1 += g * Math.log(a[1]); s2 += g * Math.log(a[2]); });
    var f1 = Math.exp(s1 / sw), f2 = Math.exp(s2 / sw), v = 0; all.forEach(function (a) { var g = Math.exp(-(a[0] - best) / T); if (g >= 1e-3) v += g * (Math.pow(bark(a[1]) - bark(f1), 2) + Math.pow(bark(a[2]) - bark(f2), 2)); });
    /* what's left once the vowel is taken out: the top (1.8 to 3.7 kHz) against the bottom (under 1.1 kHz), in dB. Higher = brighter */
    var hi = 0, hn = 0, lo = 0, ln = 0; for (k = 0; k < n; k++) { var q = H[k].f, L0 = H[k].raw - res(q, f1, 90) - res(q, f2, 70 + f2 * 0.04) - res(q, 2700 * s, 190) - t4[k]; if (q >= 1800) { hi += L0; hn++; } else if (q <= 1100) { lo += L0; ln++; } }
    return { f1: f1, f2: f2, err: Math.sqrt(best), sure: Math.sqrt(v / sw), tilt: hn && ln ? hi / hn - lo / ln : null };
  }
  /* distance on the ear's own scale; how open the mouth is counts more than how far forward the tongue is */
  function dist(r, ref, s) { var a = bark(r.f1) - bark(ref[0] * s), b = bark(r.f2) - bark(ref[1] * s); return Math.sqrt(a * a * 1.6 + b * b * 0.6); }
  function vowelRank(r, lang, s) { var S = V[lang] || V.en; return Object.keys(S).map(function (k) { return { v: k, d: dist(r, S[k], s || 1.08) }; }).sort(function (a, b) { return a.d - b.d; }); }
  /* the size of a voice, from a few known vowels: R = [{ v: "ee", r: reading }, ...] */
  function voiceSize(R, lang) { var S = V[lang] || V.en, L = []; R.forEach(function (x) { if (!S[x.v] || !x.r) return; L.push(Math.log(x.r.f1 / S[x.v][0]), Math.log(x.r.f2 / S[x.v][1])); }); if (!L.length) return 1.08; L.sort(function (a, b) { return a - b; }); var m = L.length, md = m % 2 ? L[m >> 1] : (L[m / 2] + L[m / 2 - 1]) / 2; return Math.max(0.85, Math.min(1.45, Math.exp(md))); }

  /* ---------- voice commands: the shape of the sound over time, compared with your own recordings ---------- */
  var MEL = {};
  function cmdFeat(x, sr) {
    var hop = Math.round(sr * 0.0125), win = Math.round(sr * 0.025), n = 256, i, j, k; while (n < win) n <<= 1;
    var key = sr + ":" + n, M = MEL[key]; if (!M) { var ml = function (f) { return 1127 * Math.log(1 + f / 700); }, lo = ml(120), hi = ml(3800), P = []; for (i = 0; i < 26; i++) P.push(700 * (Math.exp((lo + (hi - lo) * i / 25) / 1127) - 1) * n / sr); M = MEL[key] = []; for (i = 0; i < 24; i++) { var w = []; for (k = Math.floor(P[i]); k <= Math.ceil(P[i + 2]); k++) { var g = k <= P[i + 1] ? (k - P[i]) / (P[i + 1] - P[i]) : (P[i + 2] - k) / (P[i + 2] - P[i + 1]); if (g > 0) w.push([k, g]); } if (!w.length) w.push([Math.round(P[i + 1]), 1]); M.push(w); } }
    var out = [], lv = [], pk = 0; for (i = 0; i + win <= x.length; i += hop) { var s = 0; for (j = 0; j < win; j++) s += x[i + j] * x[i + j]; s = Math.sqrt(s / win); lv.push(s); if (s > pk) pk = s; }
    var a = 0, b = lv.length - 1; while (a < b && lv[a] < pk * 0.06) a++; while (b > a && lv[b] < pk * 0.06) b--; if (b - a < 8 || pk < 1e-4) return null;
    var re = new Float64Array(n), im = new Float64Array(n);
    for (i = a; i <= b; i++) {
      re.fill(0); im.fill(0); for (j = 0; j < win; j++) re[j] = (x[i * hop + j] - 0.95 * (j ? x[i * hop + j - 1] : 0)) * (0.54 - 0.46 * Math.cos(2 * Math.PI * j / win)); fft(re, im);
      var L = M.map(function (w) { var e = 0; w.forEach(function (q) { e += (re[q[0]] * re[q[0]] + im[q[0]] * im[q[0]]) * q[1]; }); return Math.log(e + 1e-9 + pk * pk * 1e-4); }), c = [];
      for (k = 1; k <= 12; k++) { var z = 0; for (j = 0; j < 24; j++) z += L[j] * Math.cos(Math.PI * k * (j + 0.5) / 24); c.push(z / 12 * (1 + 0.4 * Math.min(k, 6))); } c.push(1.2 * Math.log(lv[i] / pk + 0.02)); out.push(c);
    }
    for (k = 0; k < 13; k++) { var m = 0; out.forEach(function (c) { m += c[k]; }); m /= out.length; out.forEach(function (c) { c[k] = Math.round((c[k] - m) * 100) / 100; }); }
    return out;
  }
  function dtw(A, B) {
    var n = A.length, m = B.length; if (n > m * 2 || m > n * 2) return 99; var prev = new Float64Array(m + 1).fill(1e9), cur = new Float64Array(m + 1), i, j, k, band = Math.max(8, Math.round(m * 0.3)); prev[0] = 0;
    for (i = 1; i <= n; i++) { cur.fill(1e9); var c = i * m / n; for (j = Math.max(1, Math.floor(c - band)); j <= Math.min(m, Math.ceil(c + band)); j++) { var d = 0, p = A[i - 1], q = B[j - 1]; for (k = 0; k < 13; k++) { var e = p[k] - q[k]; d += e * e; } d = Math.sqrt(d); cur[j] = Math.min(prev[j - 1] + 2 * d, prev[j] + d, cur[j - 1] + d); } var t = prev; prev = cur; cur = t; }
    return prev[m] / (n + m);
  }
  /* T = { again: [feat, feat, feat], ... }. How alike your own recordings are sets how close is close enough. */
  function cmdFit(T) { /* never stricter than people usually are with themselves (about 2.7) */ var within = []; Object.keys(T).forEach(function (k) { T[k].forEach(function (a, i) { var b = 99; T[k].forEach(function (c, j) { if (i !== j) b = Math.min(b, dtw(a, c)); }); if (b < 99) within.push(b); }); }); within.sort(function (a, b) { return a - b; }); return Math.max(2.6, within.length ? within[Math.floor(within.length * 0.75)] : 0); }
  function cmdMatch(F, T, fit) {
    if (!F) return null; var R = Object.keys(T).map(function (k) { var D = T[k].map(function (t) { return dtw(F, t); }).sort(function (a, b) { return a - b; }); return { k: k, d: D.length > 1 ? D[0] * 0.6 + D[1] * 0.4 : D[0] }; }).sort(function (a, b) { return a.d - b.d; });
    if (!R.length) return null; var lim = (fit || cmdFit(T)) * LIM, r = R[0]; r.ok = r.d < lim && (R.length < 2 || r.d < R[1].d * GAP); r.lim = lim; return r;
  }
  var LIM = 1.1, GAP = 0.86;
  /* finds single short words in the sound: quiet, a word, quiet. Singing and talking run on too long and are dropped. */
  function Words(sr, onWord) {
    var pre = [], cur = null, len = 0, sil = 0, loud = 0, cool = 0;
    return { push: function (x, gate) {
      var s = 0, i; for (i = 0; i < x.length; i++) s += x[i] * x[i]; s = Math.sqrt(s / x.length); var on = s > gate, dt = x.length / sr;
      if (!cur) { if (on && cool <= 0) { cur = pre.slice(); cur.push(x); len = dt; sil = 0; loud = dt; } else { if (on) cool = 0.4; else cool -= dt; pre.push(x); while (pre.length * dt > 0.15) pre.shift(); } return; }
      len += dt; if (len < 2.6) cur.push(x); if (on) { sil = 0; loud += dt; } else sil += dt;
      if (sil > 0.35) { var c = cur, l = loud; cur = null; pre = []; if (len < 2.2 && l > 0.12) { var n = 0, o; c.forEach(function (y) { n += y.length; }); o = new Float32Array(n); n = 0; c.forEach(function (y) { o.set(y, n); n += y.length; }); onWord(o); } }
      else if (len > 2.6) { cur = null; pre = []; cool = 0.4; }
    }, reset: function () { cur = null; pre = []; cool = 0.3; } };
  }
  /* ---------- which vowel to hold in a word ---------- */
  /* [vowel to hold, where it slides at the very end] : words */
  var EN = [
    ["ah", "ee", "i my night light tonight eyes eye time life mine fly sky high goodbye bye fire smile cry die dying try trying why alive inside mind find blind kind shine line fight right bright side ride wide hide like ice crying flying lie lies desire higher child wild while white write quite rise wise paradise sunshine"],
    ["ah", "oo", "now down out around sound how cloud crowd loud proud town ground found house about mouth south doubt without somehow crown drown our hour power flower shout"],
    ["eh", "ee", "day days way ways stay say away rain pain name face break breaking wait waiting same make take pray praise grace play safe fade late game change strange place space chains chain today always baby crazy maybe shame flame great faith escape brave hate wake shake ache"],
    ["aw", "ee", "boy joy voice choice noise boys enjoy destroy"],
    ["oh", "oo", "go going gone' know home alone only soul hold cold road so phone show slow blow glow close hope over told gold old broken token stone throw no oh lonely ocean both woah holy hopeless coast ghost whole don't won't own snow though open moment"],
    ["oo", "", "you moon blue true through do soon lose new to too who room cool fool school shoes truth youth knew few move proof prove view beautiful use music two cruel june tune"],
    ["ee", "", "me be see free feel feeling need dream dreams sweet leave believe he she we deep sleep keep please peace sea heat beat breathe eat green mean between week knees easy tree street real heal steal each queen reason seem season piece only' here near fear tears year years dear hear clear"],
    ["ih", "", "this with in it sing give live kiss will still wish his is if thing things bring spirit rhythm wind sin win begin skin him sister miss river little listen drink swim living ring spring king mister"],
    ["eh", "", "heaven never forever again better yes head bed red let get when them friend friends end best rest then tell well help hell bless said dead together ever breath left yesterday pretty' memory every spend them there where care air hair share anywhere everywhere bear prayer remember"],
    ["ae", "", "and hand hands stand back dance dancing man last that can have bad sad mad had glad laugh chance answer land plan at ask pass past fast black half happy magic angel' thank after understand romance glass bad"],
    ["uh", "", "love come up one enough just sun run some touch trust blood loving nothing something sometimes above us but young under wonder won rush dust stuck lucky money honey hush drunk the summer other another mother brother"],
    ["aw", "", "all call fall lost long song wrong talk walk strong falling calling because small thought bought off cross dawn gone more before door floor story for soft forget' or your war born storm morning"],
    ["ah", "", "heart far star stars are god not hot want stop dark arms hard art part apart got car rock watch father body drop lot guitar on starts stopped"],
    ["uu", "", "good look could would should book put full pull woman push stood took wood foot looking"],
    ["uh", "r", "heard world her girl hurt word words burn burning turn first heard earth learn were hers work worth thirst bird sir nervous"]
  ], enMap = null;
  function plain(w) { return String(w).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z\u00e0-\u00ff']/g, ""); }
  function enWord(w) {
    if (!enMap) { enMap = {}; EN.forEach(function (g) { g[2].split(" ").forEach(function (x) { if (x && x.slice(-1) !== "'" && !enMap[x]) enMap[x] = [g[0], g[1]]; }); }); }
    var k = plain(w), t = [k, k.replace(/'s$/, ""), k.replace(/in'$/, "ing"), k.replace(/s$/, ""), k.replace(/(ing|in'|ed)$/, ""), k.replace(/(ing|ed)$/, "e")]; for (var i = 0; i < t.length; i++) if (t[i] && Object.prototype.hasOwnProperty.call(enMap, t[i])) return { v: enMap[t[i]][0], to: enMap[t[i]][1] === "r" ? "" : enMap[t[i]][1], r: enMap[t[i]][1] === "r" };
    return null;
  }
  /* Spanish is said as it's written: find the stressed syllable, then its strong vowel */
  function esWord(w) {
    var s = String(w).toLowerCase().normalize("NFC").replace(/[^a-z\u00e1\u00e9\u00ed\u00f3\u00fa\u00fc\u00f1]/g, ""), B = { "\u00e1": "a", "\u00e9": "e", "\u00ed": "i", "\u00f3": "o", "\u00fa": "u", "\u00fc": "u" }, N = [], i, cur = null; if (!s) return null;
    s = s.replace(/qu(?=[ei\u00e9\u00ed])/g, "k").replace(/gu(?=[ei\u00e9\u00ed])/g, "g").replace(/y$/, "i"); if (s === "i") s = "i";
    for (i = 0; i < s.length; i++) { var c = s[i], b = B[c] || c, ac = "\u00e1\u00e9\u00ed\u00f3\u00fa".indexOf(c) >= 0; if ("aeiou".indexOf(b) < 0) { cur = null; continue; } var st = "aeo".indexOf(b) >= 0 || (ac && "iu".indexOf(b) >= 0), q = { b: b, st: st, ac: ac }; if (cur && !(st && cur.some(function (z) { return z.st; })) && !(cur.some(function (z) { return z.ac && "iu".indexOf(z.b) >= 0; }))) cur.push(q); else { cur = [q]; N.push(cur); } }
    if (!N.length) return null; var k = -1; N.forEach(function (n, j) { if (n.some(function (z) { return z.ac; })) k = j; }); var fin = /y$/i.test(w) ? "y" : s.slice(-1); if (k < 0) k = N.length < 2 ? 0 : /[aeiouns]/.test(fin) ? N.length - 2 : N.length - 1;
    var n = N[k], j = -1; n.forEach(function (z, h) { if (z.st) j = h; }); if (j < 0) j = n.length - 1; var MP = { a: "ah", e: "eh", i: "ee", o: "oh", u: "oo" }, to = n[j + 1]; return { v: MP[n[j].b], to: to ? MP[to.b] : "", r: false };
  }
  function wordVowel(w, lang) { return lang === "es" ? esWord(w) : enWord(w); }

  /* one sung word: F = [{ t: ms, r: reading }] while the voice was on, W = { v, to }. How much of it sat on the right vowel. */
  function judge(F, W, lang, s) {
    var S = V[lang] || V.en, A = S[W.v], G = W.to && S[W.to]; if (F.length < 5 || !A) return null; var pk = Math.max.apply(null, F.map(function (f) { return f.db == null ? 0 : f.db; })); F = F.filter(function (f) { return f.db == null || f.db > pk - 9; }); if (F.length < 5) return null; var t0 = F[0].t, T = F[F.length - 1].t - t0, X = F.filter(function (f) { return f.t - t0 > Math.min(150, T * 0.15); }), leave = 1, i, run = 0;
    if (G) { for (i = 0; i < X.length; i++) { if (dist(X[i].r, G, s) < dist(X[i].r, A, s)) { if (++run >= 3) { leave = (X[i - 2].t - t0) / T; break; } } else run = 0; } }
    var M = X.filter(function (f) { return (f.t - t0) / T <= (G ? Math.min(leave, 0.7) : 0.9); }); if (leave < 0.25 || M.length < 3) M = X.slice(0, Math.max(3, Math.ceil(X.length * 0.7)));
    var md = function (g) { var a = M.map(g).sort(function (x, y) { return x - y; }); return a[a.length >> 1]; }, r = { f1: md(function (f) { return f.r.f1; }), f2: md(function (f) { return f.r.f2; }) }, ok = 0;
    M.forEach(function (f) { var d = dist(f.r, A, s), k = vowelRank(f.r, lang, s)[0]; if (d < 1.4 || d - k.d < 0.5) ok++; });
    var R = vowelRank(r, lang, s), d1 = bark(A[0] * s) - bark(r.f1), d2 = bark(A[1] * s) - bark(r.f2), good = R[0].v === W.v || dist(r, A, s) < 1.4 || dist(r, A, s) - R[0].d < 0.5;
    return { pct: Math.round(ok / M.length * 100), heard: R[0].v, good: good, early: !!G && leave < 0.6, leave: Math.round(leave * 100), fix: good ? "" : Math.abs(d1) * 1.26 > Math.abs(d2) * 0.77 ? (d1 > 0 ? "open" : "close") : d2 > 0 ? "front" : "round", r: r, dur: T };
  }
  /* ---------- consonants: the first and last sound of a word, and whether they were heard ---------- */
  var HISS = { s: 1, z: 1, sh: 1, ch: 1, j: 1 }, POP = { t: 1, k: 1, p: 1 }, ODD = { of: ["", "v"], hour: ["", ""], honest: ["", "t"], sure: ["sh", ""], sugar: ["sh", ""], one: ["w", "n"], once: ["w", "s"], who: ["h", ""], whole: ["h", "l"], whose: ["h", "z"], echo: ["", ""], enough: ["", "f"], laugh: ["l", "f"], rough: ["r", "f"], tough: ["t", "f"], cough: ["k", "f"], choir: ["k", ""], ache: ["", "k"], pizza: ["p", ""] };
  function wordEnds(w, lang) {
    var k = lang === "es" ? String(w).toLowerCase().normalize("NFC").replace(/[^a-z\u00e0-\u00ff]/g, "") : plain(w), a, z, q; if (!k) return { a: "", z: "" };
    if (lang === "es") { a = /^ch/.test(k) ? "ch" : /^(s|z|c[ei\u00e9\u00ed])/.test(k) ? "s" : ""; q = k.slice(-1); return { a: a, z: q === "s" || q === "z" ? "s" : /[ndlr]/.test(q) ? q : "" }; }
    if (Object.prototype.hasOwnProperty.call(ODD, k)) return { a: ODD[k][0], z: ODD[k][1] };
    a = /^(chr|chor|char(?=ac)|sch)/.test(k) ? (k[0] === "s" ? "s" : "k") : /^kn|^gn/.test(k) ? "n" : /^wr/.test(k) ? "r" : /^wh/.test(k) ? "w" : /^ph/.test(k) ? "f" : /^(sh|ch|th)/.test(k) ? k.slice(0, 2) : /^(ps|c[eiy])/.test(k) ? "s" : /^[cq]/.test(k) ? "k" : /^g[ei]/.test(k) && !/^(get|give|gir|gif)/.test(k) ? "j" : /^[aeiouy]/.test(k) ? (k[0] === "y" ? "y" : "") : k[0];
    k = k.replace(/in'$/, "in").replace(/'/g, "");
    z = /(igh|ough|augh|[aeiou]h|[aeiou]w|[aeiou])$/.test(k) && !/[^aeiou]e$/.test(k) ? "" : /y$/.test(k) ? "" : /tch$|[^r]ch$|rch$/.test(k) ? "ch" : /sh$/.test(k) ? "sh" : /the?$/.test(k) ? "th" : /ng$/.test(k) ? "ng" : /mb$/.test(k) ? "m" : /(ck|que|x)$/.test(k) ? (/x$/.test(k) ? "s" : "k") : /[^aeiou]ed$/.test(k) && k.length > 4 ? (/[td]ed$/.test(k) ? "d" : /(p|k|f|s|sh|ch|x)ed$/.test(k) ? "t" : "d") : /g?ge$/.test(k) ? "j" : /ce$/.test(k) ? "s" : /[^aeiou]e$/.test(k) ? k.slice(-2, -1) : k.slice(-1);
    if (z === "c") z = "k"; if (z === "s" && /[^s]se$|[aeiouy]s$|[bdglmnrvw]s$/.test(k)) z = "z"; if (/^(me|he|she|we|be|the)$/.test(k)) z = ""; return { a: a, z: z };
  }
  /* how loud the bottom, the hiss and the pop of the sound are, every 8 ms (dB) */
  function consScan(x, sr) {
    var hop = Math.round(sr * 0.008), win = Math.round(sr * 0.016), n = 256, L = [], i, j, k; while (n < win) n <<= 1; var re = new Float64Array(n), im = new Float64Array(n), bin = sr / n, top = Math.min(10000, sr * 0.47), e = function (v) { return 10 * Math.log10(v + 1e-13); };
    for (i = 0; i + win <= x.length; i += hop) { re.fill(0); im.fill(0); for (j = 0; j < win; j++) re[j] = x[i + j] * (0.5 - 0.5 * Math.cos(2 * Math.PI * (j + 0.5) / win)); fft(re, im); var lo = 0, hi = 0, md = 0, c = 0, w = 0; for (k = Math.ceil(90 / bin); k * bin < top; k++) { var f = k * bin, p = (re[k] * re[k] + im[k] * im[k]) / n; if (f < 1000) lo += p; else if (f < 2200) md += p; if (f >= 2200) hi += p; if (f >= 1500) { c += p * f; w += p; } } L.push({ lo: e(lo), md: e(lo * 0.05 + md + hi), hi: e(hi), c: w ? c / w : 0 }); }
    return L;
  }
  /* a held "sss" or "shh": how high it sits on this mic and mouth. null = nothing hissy was heard */
  function hissRead(x, sr) { var L = consScan(x, sr), H = L.map(function (q) { return q.hi; }).sort(function (a, b) { return a - b; }), pk = H[Math.floor(H.length * 0.95)], X = L.filter(function (q) { return q.hi > pk - 10 && q.hi > q.lo - 2; }); if (X.length < 40) return null; var c = X.map(function (q) { return q.c; }).sort(function (a, b) { return a - b; }); return { c: Math.round(c[c.length >> 1]), n: X.length, pk: pk, up: Math.round(pk - H[Math.floor(H.length * 0.05)]) }; }
  /* one sung word with a little silence on both sides. E = wordEnds(). cal = { s, sh }: this voice's own hiss heights.
     st: "ok", "miss" (not heard), "long" (hiss held too long), "as" (S and SH swapped), "" (a sound this can't judge) */
  function consJudge(x, sr, E, cal) {
    var L = consScan(x, sr), n = L.length, i, pk = 0, out = { a: { s: E.a, st: "" }, z: { s: E.z, st: "" } }; if (n < 40) return out; for (i = 1; i < n; i++) if (L[i].lo > L[pk].lo) pk = i;
    var top = L[pk].lo, voiced = function (q) { return q.lo > top - 18 && q.lo > q.hi - 4; }, b = pk, e = pk, gap; for (i = pk, gap = 0; i >= 0 && gap < 5; i--) if (voiced(L[i])) { b = i; gap = 0; } else gap++; for (i = pk, gap = 0; i < n && gap < 5; i++) if (voiced(L[i])) { e = i; gap = 0; } else gap++;
    var side = L.slice(0, Math.max(0, b - 4)).concat(L.slice(e + 5)), fl = function (g) { var s = side.map(function (q) { return q[g]; }).sort(function (p, q) { return p - q; }); return s.length ? s[Math.floor(s.length * 0.15)] : -120; }, fh = Math.max(fl("hi"), top - 60), fm = Math.max(fl("md"), top - 58);
    var hiss = function (q) { return q.hi > fh + 10 && q.hi > q.lo - 3 && q.hi > top - 42; }, run = function (R) { var h = R.filter(hiss), c = h.map(function (q) { return q.c; }).sort(function (p, q) { return p - q; }); return { ms: h.length * 8, c: c.length ? c[c.length >> 1] : 0 }; };
    /* a pop: the sound drops, then jumps back for a moment */
    var pop = function (R) { var lo = 1e9, j; for (j = 0; j < R.length; j++) { if (R[j].md < lo) lo = R[j].md; else if (R[j].md > lo + 8 && R[j].md > fm + 6 && j + 1 < R.length && R[j + 1].md > lo + 6) return true; } return false; };
    var look = function (o, R, end) {
      var s = o.s, r = run(R); if (HISS[s]) { o.ms = r.ms; if (r.ms < 32) o.st = "miss"; else { o.st = "ok"; if (cal && cal.s > cal.sh * 1.12 && r.ms >= 48 && (s === "s" || s === "z" || s === "sh")) { var mid = Math.sqrt(cal.s * cal.sh), sh = r.c < mid; if (s === "sh" ? r.c > mid * 1.06 : sh && r.c < mid * 0.94) { o.st = "as"; o.as = s === "sh" ? "s" : "sh"; } } if (o.st === "ok" && end && r.ms > 450) o.st = "long"; } }
      else if (POP[s] && end) o.st = r.ms >= 16 || pop(R) ? "ok" : fm > top - 40 ? "" /* too noisy here to say it's missing */ : "miss";
      if (o.st === "miss" && (s === "z" || s === "j")) o.st = ""; /* these can be sung with hardly any hiss */
    };
    look(out.z, L.slice(Math.max(0, e - 4), e + 75), true); look(out.a, L.slice(Math.max(0, b - 60), b + 5), false); out.b = b * 8; out.e = e * 8; return out;
  }
  return { TOP: 335, wordVowel: wordVowel, wordEnds: wordEnds, hissRead: hissRead, consJudge: consJudge, consScan: consScan, judge: judge, cmdFeat: cmdFeat, cmdFit: cmdFit, cmdMatch: cmdMatch, dtw: dtw, Words: Words, V: V, fft: fft, bark: bark, vowelRead: vowelRead, vowelRank: vowelRank, voiceSize: voiceSize, dist: dist };
});
