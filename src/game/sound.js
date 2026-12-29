// Sound made in the browser with the Web Audio API. No audio files are needed.
// The AudioContext is created on the first user click (browsers block audio before that).

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class Sound {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.ctx = null;
  }

  /** Create the audio graph. Call from a click handler (Play button). */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return; // very old browser: the game just stays silent
    const ctx = (this.ctx = new Ctx());
    const t = ctx.currentTime;

    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.7 : 0;
    this.master.connect(ctx.destination);

    // Shared white-noise buffer (2 s, looped) for wind, rain and crash.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = () => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      return src;
    };

    // Engine: sawtooth through a low-pass filter. Pitch and brightness follow speed and throttle.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 40;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.Q.value = 4;
    this.engineFilter.frequency.value = 400;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start(t);

    // Wind: band-passed noise that gets louder with speed.
    this.windSrc = noise();
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.Q.value = 0.7;
    this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.windSrc.start(t);

    // Rain: high-passed noise, only when the weather is wet.
    this.rainSrc = noise();
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 2500;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    this.rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.master);
    this.rainSrc.start(t);

    this.noiseBuf = buf;
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.7 : 0, this.ctx.currentTime, 0.05);
  }

  /**
   * Call every frame.
   * p = { playing, speed (m/s), maxSpeed, throttle 0..1, wet 0..1 }
   */
  update(p) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = clamp(p.speed / p.maxSpeed, 0, 1);
    const on = p.playing ? 1 : 0;
    const ramp = 0.12;
    this.engineOsc.frequency.setTargetAtTime(38 + p.speed * 4.2 + p.throttle * 18, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + p.speed * 22 + p.throttle * 350, t, 0.1);
    this.engineGain.gain.setTargetAtTime(on * (0.025 + 0.05 * p.throttle + 0.05 * f), t, ramp);
    this.windFilter.frequency.setTargetAtTime(280 + p.speed * 28, t, 0.2);
    this.windGain.gain.setTargetAtTime(on * f * 0.28, t, 0.2);
    this.rainGain.gain.setTargetAtTime(clamp(p.wet, 0, 1) * 0.12, t, 0.6);
  }

  /** Short crash: low thump plus a burst of noise that fades quickly. */
  crash() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.75);

    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(110, t);
    thump.frequency.exponentialRampToValueAtTime(35, t + 0.4);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.9, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    thump.connect(tg).connect(this.master);
    thump.start(t);
    thump.stop(t + 0.5);
  }

  /** Two-note chime for repairs and other confirmations. */
  chime() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    [880, 1320].forEach((freq, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = ctx.createGain();
      const start = t + i * 0.12;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(0.25, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
      o.connect(g).connect(this.master);
      o.start(start);
      o.stop(start + 0.45);
    });
  }
}
