// Microphone pitch tracking (YIN) and the little reference synth.

const WINDOW = 1024;
const THRESHOLD = 0.15;

/** Returns a fractional MIDI note, or null when there is no clear pitch. */
export function detectPitch(buf, sampleRate, { minHz = 70, maxHz = 1200, minRms = 0.008 } = {}) {
  let sum = 0;
  for (const x of buf) sum += x * x;
  if (Math.sqrt(sum / buf.length) < minRms) return null;

  const maxTau = Math.min(buf.length - WINDOW - 1, Math.ceil(sampleRate / minHz));
  const minTau = Math.max(2, Math.floor(sampleRate / maxHz));
  const d = new Float32Array(maxTau + 1);
  d[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    let acc = 0;
    for (let i = 0; i < WINDOW; i++) {
      const diff = buf[i] - buf[i + tau];
      acc += diff * diff;
    }
    running += acc;
    d[tau] = running ? (acc * tau) / running : 1;
  }

  for (let tau = minTau; tau < maxTau; tau++) {
    if (d[tau] >= THRESHOLD) continue;
    while (tau + 1 < maxTau && d[tau + 1] < d[tau]) tau++;
    const a = d[tau - 1], b = d[tau], c = d[tau + 1];
    const denom = a - 2 * b + c;
    const exact = tau + (denom ? (a - c) / (2 * denom) : 0);
    return 69 + 12 * Math.log2(sampleRate / exact / 440);
  }
  return null;
}

export class Audio {
  ctx = null;
  #analyser = null;
  #stream = null;
  #buf = null;
  #recent = [];
  #misses = 0;
  #deafUntil = 0;

  wake() {
    this.ctx ??= new AudioContext();
    if (this.ctx.state !== 'running') this.ctx.resume();
    return this.ctx;
  }

  async openMic() {
    if (this.#stream?.getAudioTracks().some((t) => t.readyState === 'live')) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('The microphone only works on https:// or localhost pages.');
    }
    // Phone-call processing mangles sustained singing, so turn it all off.
    this.#stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const ctx = this.wake();
    this.#analyser = ctx.createAnalyser();
    this.#analyser.fftSize = 2048;
    this.#buf = new Float32Array(2048);
    ctx.createMediaStreamSource(this.#stream).connect(this.#analyser);
  }

  closeMic() {
    this.#stream?.getTracks().forEach((t) => t.stop());
    this.#stream = this.#analyser = null;
    this.#recent = [];
  }

  /** Smoothed sung pitch. Ignores the mic while our own reference tone plays. */
  read() {
    if (!this.#analyser || this.ctx.currentTime < this.#deafUntil) {
      this.#recent = [];
      return null;
    }
    this.#analyser.getFloatTimeDomainData(this.#buf);
    const midi = detectPitch(this.#buf, this.ctx.sampleRate);
    if (midi === null) {
      if (++this.#misses > 3) this.#recent = [];
    } else {
      this.#misses = 0;
      this.#recent.push(midi);
      if (this.#recent.length > 5) this.#recent.shift();
    }
    if (!this.#recent.length) return null;
    return [...this.#recent].sort((a, b) => a - b)[this.#recent.length >> 1];
  }

  play(midi, seconds = 0.9) {
    const ctx = this.wake();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.02);
    gain.gain.setTargetAtTime(0, now + seconds * 0.6, seconds * 0.12);
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + seconds * 1.3);
    this.#deafUntil = now + seconds * 1.3 + 0.1;
  }
}
