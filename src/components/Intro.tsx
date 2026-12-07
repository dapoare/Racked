import { useCallback, useEffect, useRef, useState } from 'react';
import Logo from '../brand/Logo';
import { CAPTURE, CUE_PULL, H, POCKETS, W } from '../game/constants';
import { step } from '../game/physics';
import { drawScene, FLASH_MS, SINK_MS } from '../game/render';
import { rack } from '../game/table';
import { themeById } from '../game/themes';
import type { Ball, Flash, Sink } from '../game/types';
import { fitCanvas } from '../game/view';

/* Timeline (ms from start) */
const CUE_IN = 450;
const PULL_END = 1100;
const STRIKE = 1210;
const CASCADE = 2800;
const POT_GAP = 85;
const GATHER_MS = 650;
const REVEAL_HOLD = 2400;

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function nearestPocket(b: Ball) {
  let best = 0, bd = Infinity;
  CAPTURE.forEach(([x, y], i) => {
    const d = Math.hypot(x - b.x, y - b.y);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

export default function Intro({ theme, onDone }: { theme?: string; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [reveal, setReveal] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const done = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    setLeaving(true);
    window.setTimeout(() => onDoneRef.current(), 420);
  }, []);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tableTheme = themeById(theme);
    let view = fitCanvas(cv, false);
    const ro = new ResizeObserver(() => { view = fitCanvas(cv, false); });
    ro.observe(cv);

    const balls = rack();
    const cue = balls[0];
    const sink: Sink[] = [];
    let flashes: Flash[] = [];
    const apex = balls[1];
    const angle = Math.atan2(apex.y + 9 - cue.y, apex.x - cue.x);
    let launched = false, revealAt = 0;
    let queue: Ball[] | null = null, nextAt = 0;
    const tweens: { b: Ball; fx: number; fy: number; p: number; s: number; dur: number }[] = [];
    let gather: { s: number; fx: number; fy: number } | null = null;

    let t0 = 0, last = 0, raf = 0;

    const drop = (b: Ball, p: number, now: number) => {
      const [tx, ty] = POCKETS[p];
      sink.push({ c: b.c, x: b.x, y: b.y, tx, ty, t0: now });
      flashes.push({ x: tx, y: ty, c: b.c, t0: now });
    };

    const tick = (now: number) => {
      if (!t0) { t0 = now; last = now; }
      const t = now - t0, elapsed = (now - last) / 1000;
      last = now;
      let aim: { a: number; gap: number } | null = null;

      if (reduced) {
        if (!revealAt) { revealAt = now; setReveal(true); }
      } else {
        // 1. cue lines up, draws back and strikes
        if (t >= CUE_IN && t < PULL_END) aim = { a: angle, gap: easeInOut((t - CUE_IN) / (PULL_END - CUE_IN)) * CUE_PULL * 1.15 };
        else if (t >= PULL_END && t < STRIKE) aim = { a: angle, gap: CUE_PULL * 1.15 * (1 - ((t - PULL_END) / (STRIKE - PULL_END)) ** 2) };
        else if (t >= STRIKE && !launched) {
          launched = true;
          cue.vx = Math.cos(angle) * 5400;
          cue.vy = Math.sin(angle) * 5400;
        }

        // 2. the break, with real physics (stepped on real elapsed time so slow devices don't play it in slow motion)
        if (launched && t < CASCADE) {
          let left = Math.min(0.12, elapsed);
          while (left > 0) {
            const h = Math.min(1 / 60, left);
            left -= h;
            step(balls, h, {
              clack() {}, cushion() {}, contact() {},
              pot: (b, [px, py]) => {
                const i = POCKETS.findIndex(([x, y]) => x === px && y === py);
                drop(b, Math.max(0, i), now);
              },
            });
          }
        }

        // 3. every ball runs for the nearest pocket, one after another
        if (t >= CASCADE && !queue) {
          for (const b of balls) { b.vx = b.vy = 0; }
          const objs = balls.filter((b) => b.c !== 'cue');
          const reds = objs.filter((b) => b.c === 'red').sort(() => Math.random() - 0.5);
          const colours = objs.filter((b) => b.c !== 'red');
          const order = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'];
          colours.sort((a, b) => order.indexOf(a.c) - order.indexOf(b.c));
          queue = [...reds, ...colours];
          nextAt = t;
        }
        if (queue) {
          while (queue.length && t >= nextAt) {
            const b = queue.shift()!;
            const p = nearestPocket(b);
            const d = Math.hypot(CAPTURE[p][0] - b.x, CAPTURE[p][1] - b.y);
            tweens.push({ b, fx: b.x, fy: b.y, p, s: now, dur: Math.min(620, 240 + d * 0.16) });
            nextAt += queue.length < 6 ? POT_GAP * 2 : POT_GAP;
          }
          for (let i = tweens.length - 1; i >= 0; i--) {
            const tw = tweens[i], e = Math.min(1, (now - tw.s) / tw.dur), k = e * e;
            tw.b.x = tw.fx + (CAPTURE[tw.p][0] - tw.fx) * k;
            tw.b.y = tw.fy + (CAPTURE[tw.p][1] - tw.fy) * k;
            if (e >= 1) {
              balls.splice(balls.indexOf(tw.b), 1);
              drop(tw.b, tw.p, now);
              tweens.splice(i, 1);
            }
          }
          // 4. cue ball glides to the centre spot
          if (!queue.length && !tweens.length && !gather) {
            if (cue.off) { cue.off = false; cue.x = W / 2 - 600; cue.y = H / 2; }
            gather = { s: now, fx: cue.x, fy: cue.y };
          }
        }
        if (gather) {
          const e = easeInOut(Math.min(1, (now - gather.s) / GATHER_MS));
          cue.x = gather.fx + (W / 2 - gather.fx) * e;
          cue.y = gather.fy + (H / 2 - gather.fy) * e;
          // 5. logo bursts out of the cue ball
          if (e >= 1 && !revealAt) { revealAt = now; setReveal(true); }
        }
      }

      if (revealAt && now - revealAt > (reduced ? 1200 : REVEAL_HOLD)) { finish(); return; }

      flashes = flashes.filter((f) => now - f.t0 < FLASH_MS);
      for (let i = sink.length - 1; i >= 0; i--) if (now - sink[i].t0 >= SINK_MS) sink.splice(i, 1);
      drawScene(cv, view, balls, { theme: tableTheme, aim, guide: false, sink, flashes });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [theme, finish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); finish(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish]);

  return (
    <section className={`intro${reveal ? ' reveal' : ''}${leaving ? ' leaving' : ''}`} onClick={() => reveal && finish()}>
      <div className="intro-table"><canvas ref={canvas} aria-hidden="true" /></div>
      <div className="intro-reveal" aria-hidden={!reveal}>
        <span className="ring r1" /><span className="ring r2" /><span className="ring r3" />
        {reveal && <Logo className="intro-logo" animate />}
        <p className="intro-tag">Two players. One table. No mercy.</p>
      </div>
      <button className="skip" onClick={(e) => { e.stopPropagation(); finish(); }}>Skip intro</button>
    </section>
  );
}
