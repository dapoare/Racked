import { music } from './music';
import { getSettings, subscribeSettings } from './settings';

/** Synthesised sound set (no audio files). One shared instance: `sfx`. */
class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private budget = 8;
  private noiseBuf: AudioBuffer | null = null;

  constructor() {
    subscribeSettings(() => this.applyVolume());
  }

  /** Must be called from a user gesture before anything plays. Safe to call often. */
  unlock() {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
        this.applyVolume();
        // The soundtrack runs through the same output, so the volume slider and sound switch cover it too.
        music.attach(this.ctx, this.master);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    } catch {
      this.ctx = null;
    }
  }

  private applyVolume() {
    const s = getSettings();
    if (this.master) this.master.gain.value = s.sound ? s.volume : 0;
  }

  /** Called once per animation frame to cap how many sounds can start in one frame. */
  frame() { this.budget = 8; }

  private tone(freq: number, vol: number, dur: number, type: OscillatorType = 'sine', delay = 0, slideTo?: number) {
    const ac = this.ctx;
    if (!ac || !this.master || vol < 0.015 || this.budget <= 0) return;
    this.budget--;
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.min(1, vol) * 0.35, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(vol: number, dur: number, freq: number, q = 1, delay = 0) {
    const ac = this.ctx;
    if (!ac || !this.master || vol < 0.015) return;
    if (!this.noiseBuf) {
      this.noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = ac.currentTime + delay, src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = this.noiseBuf;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.4, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  /* ---------- table ---------- */
  /** speed: closing speed in mm/s */
  clack(speed: number) {
    const v = speed / 2600;
    this.tone(2300 + Math.random() * 500, v, 0.04, 'triangle');
    this.tone(1100, v * 0.5, 0.03);
  }
  cushion(speed: number) {
    const v = speed / 3000;
    this.tone(150, v * 0.9, 0.09);
    this.noise(v * 0.4, 0.06, 400, 2);
  }
  pot() {
    this.tone(120, 0.6, 0.22);
    this.tone(80, 0.45, 0.25, 'sine', 0.07);
    this.noise(0.25, 0.18, 300, 1.5, 0.03);
  }
  /** Cue tip meets cue ball. `pitch` comes from the cue skin. */
  strike(power: number, pitch = 520) {
    this.tone(pitch, 0.3 + power * 0.45, 0.05, 'triangle');
    this.noise(0.15 + power * 0.25, 0.04, 2500, 3);
  }
  /** Light tick while pulling the power bar back. */
  charge(p: number) { this.tone(300 + p * 500, 0.06, 0.03, 'square'); }

  /* ---------- game events ---------- */
  turn() {
    this.tone(660, 0.18, 0.12, 'sine');
    this.tone(880, 0.16, 0.16, 'sine', 0.09);
  }
  foul() {
    this.tone(220, 0.32, 0.22, 'sawtooth', 0, 140);
    this.tone(180, 0.26, 0.28, 'sawtooth', 0.12, 110);
  }
  cheer(big = false) {
    this.noise(big ? 0.55 : 0.35, big ? 1.6 : 0.9, 1400, 0.6);
    this.noise(big ? 0.35 : 0.2, big ? 1.4 : 0.8, 3200, 0.8, 0.05);
  }
  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.28, 0.32, 'triangle', i * 0.12));
    this.cheer(true);
  }
  connect() {
    this.tone(523, 0.2, 0.12, 'triangle');
    this.tone(784, 0.22, 0.2, 'triangle', 0.1);
  }

  /* ---------- UI ---------- */
  click() { this.tone(900, 0.12, 0.035, 'square'); }
  select() { this.tone(1200, 0.12, 0.05, 'triangle'); }
}

export const sfx = new Sfx();
