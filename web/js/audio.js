import { T } from "./protocol.js?v=290";
export class StrataSoundscape {
  constructor() {
    this.ctx = null; this.enabled = false; this.master = null;
    this.windFilter = null; this.windGain = null; this.brookGain = null;
    this.rainGain = null; this.rainFilter = null;
    this.droneOscs = []; this.droneGain = null; this.rumbleGain = null;
  }

  toggle() {
    if (!this.ctx) this._init();
    this.enabled = !this.enabled;
    const now = this.ctx.currentTime;
    if (this.enabled && this.ctx.state === 'suspended') this.ctx.resume();
    this.master.gain.setTargetAtTime(this.enabled ? 0.30 : 0.0, now, 0.25);
    return this.enabled;
  }

  _init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(this.ctx.destination);
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, sr * 3, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.950 * b2 + w * 0.048;
      data[i] = (b0 + b1 + b2 + w * 0.018) * 0.5;
    }

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buf; noiseSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 380; this.windFilter.Q.value = 1.6;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0.22;
    noiseSrc.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master);
    noiseSrc.start();

    const brookSrc = this.ctx.createBufferSource();
    brookSrc.buffer = buf; brookSrc.loop = true;
    const bf = this.ctx.createBiquadFilter();
    bf.type = 'bandpass'; bf.frequency.value = 1150; bf.Q.value = 0.9;
    this.brookGain = this.ctx.createGain(); this.brookGain.gain.value = 0.06;
    brookSrc.connect(bf); bf.connect(this.brookGain); this.brookGain.connect(this.master);
    brookSrc.start();

    // Procedural rain/storm bandpass layer
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = buf; rainSrc.loop = true;
    this.rainFilter = this.ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass'; this.rainFilter.frequency.value = 1850; this.rainFilter.Q.value = 0.65;
    this.rainGain = this.ctx.createGain(); this.rainGain.gain.value = 0.0;
    rainSrc.connect(this.rainFilter); this.rainFilter.connect(this.rainGain); this.rainGain.connect(this.master);
    rainSrc.start();

    const rumbleSrc = this.ctx.createBufferSource();
    rumbleSrc.buffer = buf; rumbleSrc.loop = true;
    const rf = this.ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 95;
    this.rumbleGain = this.ctx.createGain(); this.rumbleGain.gain.value = 0.0;
    rumbleSrc.connect(rf); rf.connect(this.rumbleGain); this.rumbleGain.connect(this.master);
    rumbleSrc.start();

    const baseFreqs = [110.0, 164.81, 220.0, 311.13];
    this.droneGain = this.ctx.createGain(); this.droneGain.gain.value = 0.08;
    const dlp = this.ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 620;
    this.droneGain.connect(dlp); dlp.connect(this.master);
    for (let i = 0; i < baseFreqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle'; osc.frequency.value = baseFreqs[i];
      const g = this.ctx.createGain(); g.gain.value = i === 0 ? 0.45 : (0.18 / i);
      osc.connect(g); g.connect(this.droneGain); osc.start();
      this.droneOscs.push({ osc, g });
    }
  }

  update(t, srp, camDist, nightMix = 0) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const inCat = t[T.CAT_ACTIVE] > 0.5;
    const isFlood = inCat && Math.floor(t[T.CAT_KIND] || 0) === 5;
    const weatherKind = Math.floor(t[T.WEATHER_KIND] || 0);
    const weatherInt = Math.max(0, Math.min(1, t[T.WEATHER_INTENSITY] || 0));
    const proximity = Math.max(0, Math.min(1, 1.35 - camDist / 160));
    const megas = Math.min(1, (t[T.MEGASTRUCTURES] || 0) / 350);

    const hushMul = (weatherKind === 1 || weatherKind === 4) ? 0.72 : (weatherKind === 3 ? 1.45 : 1.0);
    this.windFilter.frequency.setTargetAtTime(220 + proximity * 500 - nightMix * 80 + (srp[1] || 0) * 80 + (weatherKind === 3 ? 180 * weatherInt : 0), now, 0.35);
    this.windGain.gain.setTargetAtTime(inCat ? 0.38 : (0.14 + proximity * 0.14) * hushMul, now, 0.3);
    if (this.brookGain) this.brookGain.gain.setTargetAtTime(isFlood ? 0.38 : 0.03 + proximity * 0.12, now, 0.35);
    if (this.rainGain && this.rainFilter) {
      const rainTarget = (weatherKind === 2 ? 0.18 : weatherKind === 3 ? 0.34 : 0.0) * weatherInt;
      this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.45);
      this.rainFilter.frequency.setTargetAtTime(weatherKind === 3 ? 1550 : 1950, now, 0.45);
    }

    const detune = (srp[3] || 0) * 14.0 - nightMix * 12.0;
    for (let i = 0; i < this.droneOscs.length; i++) {
      this.droneOscs[i].osc.detune.setTargetAtTime(detune * (i + 1) * 0.4, now, 0.6);
      if (i === 3) this.droneOscs[i].g.gain.setTargetAtTime(0.03 + megas * 0.12 + nightMix * 0.06, now, 0.6);
    }
    this.rumbleGain.gain.setTargetAtTime(isFlood ? 0.62 : (inCat ? 0.55 : (weatherKind === 3 ? 0.14 * weatherInt : 0.0)), now, 0.25);
  }

  playPebbleChime(toolId) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = 'sine';
    const f = [0, 523.25, 392.0, 659.25][toolId] || 440;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.88, now + 0.45);
    g.gain.setValueAtTime(0.16, now); g.gain.exponentialRampToValueAtTime(0.0005, now + 0.55);
    osc.connect(g); g.connect(this.master); osc.start(now); osc.stop(now + 0.6);
  }

  playWhisperChime() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(440.0, now + 0.55);
    g.gain.setValueAtTime(0.09, now); g.gain.exponentialRampToValueAtTime(0.0005, now + 0.65);
    osc.connect(g); g.connect(this.master); osc.start(now); osc.stop(now + 0.7);
  }
}
