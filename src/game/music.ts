import { getSettings, subscribeSettings } from './settings';
import { RATE, renderLoop } from './soundtrack';

/** Where the soundtrack sits under the sound effects. */
const LEVEL = 0.3;

class Music {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private loading = false;
  private playing = false;
  private hidden = typeof document !== 'undefined' && document.hidden;

  constructor() {
    subscribeSettings(() => this.update());
    if (typeof document !== 'undefined') {
      // Fade out while the game is in the background; fade back in on return.
      document.addEventListener('visibilitychange', () => { this.hidden = document.hidden; this.update(); });
    }
  }

  /** Hook the soundtrack up to the game's audio output (called once audio is unlocked). */
  attach(ctx: AudioContext, out: AudioNode) {
    if (this.ctx) { this.update(); return; }
    this.ctx = ctx;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(out);
    this.update();
  }

  private update() {
    const ac = this.ctx, g = this.gain;
    if (!ac || !g) return;
    const on = getSettings().music;
    if (on && !this.playing && !this.loading) this.load();
    const target = on && !this.hidden && this.playing ? LEVEL : 0, t = ac.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(target, t + (target ? 2 : 0.5));
  }

  /** Make the loop in a background worker (so play never stutters), then start it looping. */
  private load() {
    this.loading = true;
    const play = (data: Float32Array) => {
      const ac = this.ctx, g = this.gain;
      try {
        if (ac && g) {
          const buf = ac.createBuffer(1, data.length, RATE);
          buf.getChannelData(0).set(data);
          const src = ac.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          src.connect(g);
          src.start();
          this.playing = true;
        }
      } catch {
        /* audio unavailable: play on without music */
      }
      this.loading = false;
      this.update();
    };
    // No workers (very old browsers): render here instead, just after the current tap.
    const fallback = () => window.setTimeout(() => play(renderLoop()), 50);
    try {
      const w = new Worker(new URL('./music.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<Float32Array>) => { w.terminate(); play(e.data); };
      w.onerror = () => { w.terminate(); fallback(); };
      w.postMessage(null);
    } catch {
      fallback();
    }
  }
}

export const music = new Music();
