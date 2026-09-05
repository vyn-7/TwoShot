// Speaking detection from live audio levels (no speech recognition,
// no network, no extra capture — analysers tap the streams already flowing).
//
// Each participant row lights up while their mic signal is hot. A muted
// local track outputs silence, so muting reads as quiet automatically.

export const SPEAK_THRESHOLD = 0.025;
const SPEAK_HOLD_MS = 450;

export function computeRms(samples) {
  if (!samples || samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = (samples[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}

export class VoiceMeter {
  constructor() {
    this.ctx = null;
    this.nodes = new Map();
    this.holdUntil = new Map();
  }

  // Browsers start audio suspended until a user gesture — call this from
  // click handlers. Safe to call repeatedly.
  resume() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return true;
    } catch {
      return false;
    }
  }

  attach(key, stream) {
    if (!stream || !this.ctx) return false;
    try {
      if (!stream.getAudioTracks().some((t) => t.readyState === 'live')) return false;
      this.detach(key);
      const src = this.ctx.createMediaStreamSource(stream);
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      this.nodes.set(key, {
        src,
        analyser,
        buf: new Uint8Array(analyser.fftSize),
        smooth: 0
      });
      return true;
    } catch {
      return false;
    }
  }

  detach(key) {
    const n = this.nodes.get(key);
    if (n) {
      try { n.src.disconnect(); } catch { /* already torn down */ }
      this.nodes.delete(key);
    }
  }

  speaking(key, now = performance.now()) {
    const n = this.nodes.get(key);
    if (!n) return false;
    n.analyser.getByteTimeDomainData(n.buf);
    const rms = computeRms(n.buf);
    // Fast attack, slow release, plus a hold window so normal speech
    // cadence doesn't flicker the indicator on every syllable gap.
    n.smooth = Math.max(rms, n.smooth * 0.6 + rms * 0.4);
    if (n.smooth > SPEAK_THRESHOLD) {
      this.holdUntil.set(key, now + SPEAK_HOLD_MS);
      return true;
    }
    return now < (this.holdUntil.get(key) || 0);
  }
}
