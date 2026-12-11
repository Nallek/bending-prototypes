// Tiny procedural WebAudio SFX (no asset files).
//   const sfx = new Sfx();              // call sfx.resume() from a user gesture (bootstrap does this on start)
//   sfx.play('thud', { vol: 0.8, pitch: 1 })   one-shots: thud, crack, whoosh, splash, fire, zap, hit, ice, pop
//   const w = sfx.loop('wind'); w.set(volume01, pitchMul)   loops: wind, fire, rumble, water, hum
export class Sfx {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = AC ? new AC() : null;
    if (!this.ctx) return;
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.6;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._last = {};
  }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }
  _noiseSrc(loop = false) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = loop; return s; }
  _env(g, t, a, peak, dcy) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy);
  }
  play(name, o = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // rate-limit identical sounds (avoid clipping storms)
    if (this._last[name] && now - this._last[name] < (o.minGap ?? 0.03)) return;
    this._last[name] = now;
    const vol = o.vol ?? 0.7, p = o.pitch ?? 1;
    const c = this.ctx, out = c.createGain(); out.connect(this.master);
    const noiseBurst = (type, freq, q, a, dcy, peak) => {
      const s = this._noiseSrc(); const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      s.connect(f); f.connect(out); this._env(out, now, a, peak, dcy); s.start(now, Math.random()); s.stop(now + a + dcy + 0.05);
      return f;
    };
    const tone = (type, f0, f1, a, dcy, peak) => {
      const osc = c.createOscillator(); osc.type = type; const g = c.createGain();
      osc.frequency.setValueAtTime(f0, now); osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + a + dcy);
      osc.connect(g); g.connect(this.master); this._env(g, now, a, peak, dcy); osc.start(now); osc.stop(now + a + dcy + 0.05);
    };
    switch (name) {
      case 'thud': noiseBurst('lowpass', 400 * p, 1, 0.005, 0.35, vol); tone('sine', 110 * p, 40, 0.005, 0.3, vol * 0.9); break;
      case 'crack': noiseBurst('bandpass', 1800 * p, 0.8, 0.002, 0.18, vol); tone('square', 220 * p, 60, 0.002, 0.08, vol * 0.2); break;
      case 'whoosh': { const f = noiseBurst('bandpass', 600 * p, 1.2, 0.08, 0.3, vol * 0.8); f.frequency.exponentialRampToValueAtTime(2200 * p, now + 0.25); break; }
      case 'splash': noiseBurst('highpass', 900 * p, 0.7, 0.01, 0.45, vol * 0.8); break;
      case 'fire': { const f = noiseBurst('lowpass', 900 * p, 0.7, 0.03, 0.5, vol); f.frequency.exponentialRampToValueAtTime(250, now + 0.5); break; }
      case 'zap': tone('sawtooth', 1800 * p, 200, 0.002, 0.25, vol * 0.35); noiseBurst('highpass', 3000, 1, 0.002, 0.2, vol * 0.5); break;
      case 'hit': noiseBurst('bandpass', 700 * p, 2, 0.002, 0.12, vol); tone('triangle', 300 * p, 120, 0.002, 0.1, vol * 0.5); break;
      case 'ice': tone('sine', 2400 * p, 1800, 0.002, 0.25, vol * 0.3); noiseBurst('highpass', 4000, 2, 0.002, 0.15, vol * 0.5); break;
      case 'pop': tone('sine', 500 * p, 900, 0.005, 0.08, vol * 0.4); break;
      default: break;
    }
  }
  loop(name) {
    const self = this;
    if (!this.ctx) return { set() {}, stop() {} };
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0; g.connect(this.master);
    const src = this._noiseSrc(true);
    const f = c.createBiquadFilter();
    let osc = null;
    const base = { wind: [700, 'bandpass', 1.5], fire: [500, 'lowpass', 0.8], rumble: [140, 'lowpass', 2], water: [1200, 'bandpass', 0.6], hum: [300, 'bandpass', 8] }[name] || [800, 'bandpass', 1];
    f.type = base[1]; f.frequency.value = base[0]; f.Q.value = base[2];
    src.connect(f); f.connect(g);
    if (name === 'hum' || name === 'rumble') {
      osc = c.createOscillator(); osc.type = name === 'hum' ? 'sine' : 'triangle'; osc.frequency.value = name === 'hum' ? 140 : 45;
      const og = c.createGain(); og.gain.value = 0.5; osc.connect(og); og.connect(g); osc.start();
    }
    src.start();
    return {
      set(vol, pitch = 1) {
        if (self.ctx.state !== 'running') return;
        const t = c.currentTime;
        g.gain.setTargetAtTime(Math.max(0, Math.min(1, vol)) * 0.5, t, 0.05);
        f.frequency.setTargetAtTime(base[0] * pitch, t, 0.05);
        if (osc) osc.frequency.setTargetAtTime((name === 'hum' ? 140 : 45) * pitch, t, 0.05);
      },
      stop() { try { src.stop(); if (osc) osc.stop(); } catch (_) {} },
    };
  }
}
