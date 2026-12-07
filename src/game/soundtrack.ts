/*
 * Background soundtrack: an original, laid-back lounge loop, synthesised (no audio files).
 *
 * The loop is computed sample by sample into one buffer and played with `loop = true`, so every
 * pass is identical and the seam is gapless. Notes that ring past the end of the loop wrap round
 * to its start, so the seam is click-free too: what follows the last sample is exactly what
 * would have followed it. The finished loop is normalised to a fixed loudness and gently
 * limited, then played at a fixed level under the sound effects, so the volume stays steady.
 */

const BPM = 84;
const BEAT = 60 / BPM;
const BARS = 8;
const LOOP = BARS * 4 * BEAT; // ≈ 22.9 s
export const RATE = 24000;
/** Loudness of the rendered loop (RMS). */
const TARGET_RMS = 0.14;

const TAU = Math.PI * 2;
const mtof = (n: number) => 440 * 2 ** ((n - 69) / 12);
const tri = (phase: number) => { const p = phase - Math.floor(phase); return 4 * Math.abs(p - 0.5) - 1; };

/** Root (bass) and voicing (keys) for each bar; the last bar resolves Esus to E7 halfway. */
const CHORDS: { bass: number; keys: number[]; keys2?: number[] }[] = [
  { bass: 45, keys: [60, 64, 67, 71] }, // Am9
  { bass: 41, keys: [57, 60, 64, 67] }, // Fmaj9
  { bass: 48, keys: [55, 59, 64, 67] }, // Cmaj7
  { bass: 43, keys: [59, 62, 64, 69] }, // G6/9
  { bass: 45, keys: [60, 64, 67, 71] }, // Am9
  { bass: 41, keys: [57, 60, 64, 69] }, // Fmaj7
  { bass: 38, keys: [60, 64, 65, 69] }, // Dm9
  { bass: 40, keys: [62, 64, 69, 71], keys2: [62, 64, 68, 71] }, // Esus4 → E7
];

/** Melody: [beat, note, length in beats]. */
const MELODY: [number, number, number][] = [
  [0.5, 76, 1], [1.5, 79, 0.5], [2, 81, 1.5], [3.5, 79, 0.5],
  [4.5, 76, 1.5], [6, 74, 0.5], [6.5, 72, 1.5],
  [8.5, 71, 0.5], [9, 72, 0.5], [9.5, 74, 1], [10.5, 76, 2],
  [13, 74, 1], [14, 71, 1.5],
  [16.5, 76, 1], [17.5, 79, 0.5], [18, 81, 1], [19, 84, 1.5],
  [20.5, 83, 0.5], [21, 81, 1], [22, 79, 0.5], [22.5, 76, 1.5],
  [24.5, 77, 0.5], [25, 76, 0.5], [25.5, 74, 1], [26.5, 72, 1.5],
  [28.5, 71, 1], [29.5, 68, 0.5], [30, 71, 2],
];

/** Seeded random numbers, so the loop comes out the same every time. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

/** Compute one seamless loop: mono samples at RATE. Takes a few tens of milliseconds. */
export function renderLoop(): Float32Array {
  const n = Math.round(RATE * LOOP), buf = new Float32Array(n);
  const fadeLen = Math.round(0.006 * RATE);

  /** Mix a voice in. `fn` gets the time since the note started; the end is faded so nothing clicks. */
  const add = (start: number, len: number, fn: (t: number) => number) => {
    const s0 = Math.round(start * RATE), count = Math.round(len * RATE);
    for (let i = 0; i < count; i++) {
      const fade = Math.min(1, (count - i) / fadeLen, (i + 1) / 24);
      buf[(s0 + i) % n] += fn(i / RATE) * fade;
    }
  };

  /** Soft electric piano: sine body, a detuned triangle and a short octave chime. */
  const keys = (at: number, note: number, dur: number, vel: number) => {
    const f = mtof(note), a = vel * 0.16;
    add(at, dur + 0.8, (t) => {
      const env = a * Math.min(1, t / 0.015) * Math.exp(-t * 1.1) * (t > dur ? Math.exp(-(t - dur) * 6) : 1);
      return env * (Math.sin(TAU * f * t) + 0.18 * tri(f * 1.003 * t) + 0.3 * Math.exp(-t * 7) * Math.sin(TAU * 2 * f * t));
    });
  };
  const bell = (at: number, note: number, dur: number) => {
    const f = mtof(note);
    add(at, dur + 1.2, (t) => {
      const on = Math.min(1, t / 0.006);
      return on * (0.09 * Math.exp(-t * 2.2) * Math.sin(TAU * f * t) + 0.018 * Math.exp(-t * 10) * Math.sin(TAU * 4 * f * t));
    });
  };
  const bass = (at: number, note: number, dur: number, vel: number) => {
    const f = mtof(note), a = vel * 0.32;
    add(at, dur + 0.2, (t) => {
      const env = a * Math.min(1, t / 0.02) * (t > dur ? Math.exp(-(t - dur) * 25) : 1 - 0.1 * (t / dur));
      return env * (Math.sin(TAU * f * t) + 0.25 * tri(f * t));
    });
  };
  const kick = (at: number, vel: number) => {
    add(at, 0.35, (t) => {
      const phase = TAU * (42 * t + 68 * 0.04 * (1 - Math.exp(-t / 0.04)));
      return vel * 0.5 * Math.min(1, t / 0.004) * Math.exp(-t * 14) * Math.sin(phase);
    });
  };
  /** Filtered noise: high-passed for the hats, band-passed for the rim. */
  const hiss = (at: number, vel: number, kind: 'hat' | 'rim', decay: number, seed: number) => {
    const r = rng(seed), lo = kind === 'hat' ? 0.84 : 0.4, lo2 = 0.2;
    let a = 0, b = 0;
    add(at, decay, (t) => {
      const x = r() * 2 - 1;
      a += lo * (x - a); // low-passed copy
      b += lo2 * (x - b);
      const y = kind === 'hat' ? x - a : a - b;
      return vel * Math.min(1, t / 0.002) * Math.exp(-t * (5 / decay)) * y;
    });
  };

  const r = rng(42);
  const at = (beat: number) => beat * BEAT;
  CHORDS.forEach((c, bar) => {
    const s = bar * 4;
    c.keys.forEach((k) => keys(at(s), k, 2.2 * BEAT, 0.9));
    (c.keys2 ?? c.keys).forEach((k) => keys(at(s + 2.5), k, 1.4 * BEAT, 0.55));
    bass(at(s), c.bass, 1.3 * BEAT, 1);
    bass(at(s + 1.5), c.bass + 7, 0.4 * BEAT, 0.6);
    bass(at(s + 2.5), c.bass, 1.2 * BEAT, 0.85);
    kick(at(s), 0.9);
    kick(at(s + 2.5), 0.6);
    hiss(at(s + 1), 0.3, 'rim', 0.13, 100 + bar);
    hiss(at(s + 3), 0.3, 'rim', 0.13, 200 + bar);
    for (let e = 0; e < 8; e++) {
      const swing = e % 2 ? 0.08 : 0;
      hiss(at(s + e / 2 + swing), (e % 2 ? 0.05 : 0.08) * (0.85 + r() * 0.3), 'hat', 0.05, 1000 + bar * 8 + e);
    }
  });
  for (const [beat, note, len] of MELODY) bell(at(beat), note, len * BEAT);

  // Warm it up: a gentle low-pass, run round the loop twice so the filter state matches at the seam.
  const k = 1 - Math.exp((-TAU * 5200) / RATE);
  let y = 0;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { y += k * (buf[i] - y); if (pass) buf[i] = y; }

  // Fixed loudness, with a soft limiter for the odd peak.
  let sum = 0;
  for (let i = 0; i < n; i++) sum += buf[i] * buf[i];
  const gain = TARGET_RMS / (Math.sqrt(sum / n) || 1);
  for (let i = 0; i < n; i++) {
    const v = buf[i] * gain, m = Math.abs(v);
    buf[i] = m <= 0.8 ? v : Math.sign(v) * (0.8 + 0.18 * Math.tanh((m - 0.8) / 0.18));
  }
  return buf;
}
