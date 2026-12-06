/** Small synthesised sound set: no audio files needed. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private budget = 0;
  muted = false;

  /** Must be called from a user gesture before anything plays. */
  unlock() {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new Ctor();
      }
      void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  /** Called once per animation frame to cap how many sounds can start in one frame. */
  frame() { this.budget = 8; }

  private tone(freq: number, vol: number, dur: number, type: OscillatorType = 'sine') {
    const ac = this.ctx;
    if (!ac || this.muted || vol < 0.015 || this.budget <= 0) return;
    this.budget--;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(Math.min(1, vol) * 0.35, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** speed: closing speed in mm/s */
  clack(speed: number) {
    const v = speed / 2600;
    this.tone(2300 + Math.random() * 500, v, 0.04, 'triangle');
    this.tone(1100, v * 0.5, 0.03);
  }
  cushion(speed: number) { this.tone(150, (speed / 3000) * 0.9, 0.09); }
  pot() {
    this.tone(120, 0.6, 0.22);
    window.setTimeout(() => this.tone(80, 0.45, 0.25), 70);
  }
  strike(power: number) { this.tone(520, 0.25 + power * 0.4, 0.05, 'triangle'); }
}
