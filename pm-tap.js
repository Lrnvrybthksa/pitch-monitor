/* Pitch Monitor: mic tap on the audio thread. Collects what the mic hears and hands it to the page in slices of
   `hop` samples, each stamped with the audio clock (frame number at its end), so the pitch finder runs on the
   audio's own schedule rather than the screen's. Paused (sends nothing) until the page says { on: true }. */
class PmTap extends AudioWorkletProcessor {
  constructor(o) {
    super();
    this.hop = (o && o.processorOptions && o.processorOptions.hop) || 512;
    this.b = new Float32Array(this.hop); this.n = 0; this.on = false;
    this.port.onmessage = (e) => { if (e.data && "on" in e.data) { this.on = !!e.data.on; this.n = 0; } };
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!this.on || !ch) return true;
    let i = 0;
    while (i < ch.length) {
      const k = Math.min(ch.length - i, this.hop - this.n);
      this.b.set(ch.subarray(i, i + k), this.n); this.n += k; i += k;
      if (this.n === this.hop) {
        const x = this.b; this.b = new Float32Array(this.hop); this.n = 0;
        this.port.postMessage({ x: x, f: currentFrame + i }, [x.buffer]);
      }
    }
    return true;
  }
}
registerProcessor("pm-tap", PmTap);
