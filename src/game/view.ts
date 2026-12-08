import { H, RAIL, W } from './constants';
import { localPoint } from './rotate';

export interface View {
  m: DOMMatrix;
  inv: DOMMatrix;
  /** Device pixels per millimetre. */
  k: number;
  /** Device pixel ratio used for the backing store. */
  d: number;
}

/**
 * Size the canvas backing store and fit the whole table (with rails) into it.
 * With `allowUpright`, a tall container gets the table turned upright, baulk end at the bottom.
 */
export function fitCanvas(cv: HTMLCanvasElement, allowUpright: boolean): View {
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.max(1, Math.round(w * d));
  cv.height = Math.max(1, Math.round(h * d));
  const cw = cv.width, ch = cv.height, TW = W + 2 * RAIL, TH = H + 2 * RAIL, pad = 0.97;
  const upright = allowUpright && h > w * 1.15;
  let k: number, m: DOMMatrix;
  if (upright) {
    k = Math.min(cw / TH, ch / TW) * pad;
    const ox = (cw - TH * k) / 2 + RAIL * k, oy = (ch - TW * k) / 2 + RAIL * k;
    m = new DOMMatrix([0, -k, k, 0, ox, oy + W * k]);
  } else {
    k = Math.min(cw / TW, ch / TH) * pad;
    const ox = (cw - TW * k) / 2 + RAIL * k, oy = (ch - TH * k) / 2 + RAIL * k;
    m = new DOMMatrix([k, 0, 0, k, ox, oy]);
  }
  return { m, inv: m.inverse(), k, d };
}

export const toScreen = (m: DOMMatrix, x: number, y: number) => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });

/** Client (CSS pixel) coordinates to table millimetres. */
export function toTable(cv: HTMLCanvasElement, v: View, clientX: number, clientY: number) {
  const p = localPoint(cv, clientX, clientY);
  return new DOMPoint(p.x * v.d, p.y * v.d).matrixTransform(v.inv);
}
