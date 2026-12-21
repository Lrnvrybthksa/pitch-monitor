/* Made-up recordings with a known melody, so accuracy can be scored exactly.
   A "voice": harmonic tone with vowel-like resonances, scoops, vibrato after 0.15 s and slow wobble, mixed in the middle.
   A "band": bass (near the middle), wide chord pad (hard left/right) and a piano arpeggio (panned), changing every 2 s. */
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

function makeSong(seed, o) {
  o = Object.assign({ voice: 1, band: 0, dur: 16, high: false, mono: false, twomic: 0 }, o);
  const R = rng(seed), sr = 44100, dur = o.dur, N = sr * dur;
  const L = new Float32Array(N), Rr = new Float32Array(N), truth = new Float32Array(Math.ceil(dur * 100)).fill(NaN);
  const add = (i, v, pan) => { L[i] += v * Math.cos(pan * Math.PI / 2); Rr[i] += v * Math.sin(pan * Math.PI / 2); };
  let t = 0.3; const key = 50 + Math.floor(R() * 10), scale = [0, 2, 4, 5, 7, 9, 11, 12, 14];
  while (t < dur - 1) {
    const nd = 0.25 + R() * 0.6, m = key + scale[Math.floor(R() * scale.length)] + (o.high ? 12 : 0), t1 = Math.min(dur - 0.5, t + nd);
    let ph = 0; const i0 = Math.floor(t * sr), i1 = Math.floor(t1 * sr);
    for (let i = i0; i < i1; i++) {
      const tt = (i - i0) / sr, env = Math.min(1, tt / 0.03, (i1 - i) / sr / 0.04);
      const vib = tt > 0.15 ? 0.35 * Math.sin(2 * Math.PI * 5.6 * tt) : 0, jit = 0.05 * Math.sin(2 * Math.PI * 1.3 * tt + m);
      const mm = m + vib + jit, f = 440 * Math.pow(2, (mm - 69) / 12); ph += 2 * Math.PI * f / sr;
      let v = 0;
      for (let h = 1; h <= 12; h++) {
        const fh = f * h; if (fh > 7000) break;
        const form = Math.exp(-Math.pow((fh - 700) / 400, 2)) + 0.7 * Math.exp(-Math.pow((fh - 1200) / 500, 2)) + 0.4 * Math.exp(-Math.pow((fh - 2800) / 700, 2)) + 0.08;
        v += form * Math.sin(h * ph) / Math.sqrt(h);
      }
      add(i, o.voice * env * v * 0.3, 0.5);
      if (env > 0.5) truth[Math.floor(i / sr * 100)] = mm;
    }
    t = t1 + (R() < 0.3 ? 0.15 + R() * 0.3 : 0.02);
  }
  if (o.band) {
    for (let b0 = 0; b0 < dur; b0 += 2) {
      const root = key - 24 + [0, 5, 7, 9][Math.floor(R() * 4)], chord = [root + 24, root + 28, root + 31, root + 36];
      for (let i = Math.floor(b0 * sr); i < Math.min(N, Math.floor((b0 + 2) * sr)); i++) {
        const tt = i / sr - b0, fb = 440 * Math.pow(2, (root - 69) / 12);
        let vb = 0; for (let h = 1; h <= 6; h++) vb += Math.sin(2 * Math.PI * fb * h * tt) / h;
        add(i, 0.5 * o.band * vb * Math.exp(-tt * 1.2), 0.55);
        chord.forEach((c, ci) => { const fc = 440 * Math.pow(2, (c - 69) / 12); let v = 0; for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * fc * h * tt * (1 + 0.0007 * ci)) / h; add(i, 0.17 * o.band * v, ci % 2 ? 0.05 : 0.95); });
        const pn = chord[Math.floor(tt * 4) % 4] + 12, tp = tt % 0.5, fp = 440 * Math.pow(2, (pn - 69) / 12);
        let vp = 0; for (let h = 1; h <= 6; h++) vp += Math.sin(2 * Math.PI * fp * h * tp) / (h * h);
        add(i, 0.35 * o.band * vp * Math.exp(-tp * 5), 0.15);
      }
    }
  }
  for (let i = 0; i < N; i++) { const n = (R() - 0.5) * 0.004; L[i] += n; Rr[i] += n; }
  if (o.mono) for (let i = 0; i < N; i++) { const m = (L[i] + Rr[i]) / 2; L[i] = m; Rr[i] = m; }
  /* two mics a few cm apart (a phone): the right side hears everything o.twomic samples later */
  if (o.twomic) for (let i = N - 1; i >= o.twomic; i--) Rr[i] = 0.75 * L[i - o.twomic] + 0.01 * (R() - 0.5);
  const buf = { sampleRate: sr, length: N, duration: dur, numberOfChannels: 2, getChannelData: (c) => (c ? Rr : L) };
  return { buf, truth };
}

/* share of sung 10 ms frames given the right note (within half a semitone), octave mistakes, and notes shown in gaps */
async function score(analyze, song) {
  const r = await analyze(song.buf, () => {});
  let tot = 0, hit = 0, oct = 0, gaps = 0, fa = 0;
  r.track.forEach((m, k) => {
    const tr = song.truth[Math.round((k * r.hop + 512 / 16000) * 100)];
    if (tr === tr) {
      tot++;
      if (m != null) { const d = Math.abs(m - tr); if (d < 0.5) hit++; else if (Math.abs(d - 12) < 0.5 || Math.abs(d - 24) < 0.5) oct++; }
    } else { gaps++; if (m != null) fa++; }
  });
  return { acc: hit / tot, oct: oct / tot, fa: fa / gaps };
}

/* 16-bit PCM WAV bytes (mono or stereo) */
function wav(channels, sr) {
  const n = channels[0].length, nc = channels.length, h = Buffer.alloc(44 + n * 2 * nc);
  h.write("RIFF", 0); h.writeUInt32LE(36 + n * 2 * nc, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20);
  h.writeUInt16LE(nc, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2 * nc, 28); h.writeUInt16LE(2 * nc, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(n * 2 * nc, 40);
  let p = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) { h.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(channels[c][i] * 12000))), p); p += 2; }
  return h;
}

module.exports = { makeSong, score, wav, rng };
