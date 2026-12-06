import { COL, ORDER } from '../game/constants';
import type { BallKind, BallOn } from '../game/types';

const ANY_COLOUR = `conic-gradient(${ORDER.map((c) => COL[c]).join(',')})`;

/** Small ball swatch. `on` = 'colour' shows every colour. */
export default function BallChip({ on }: { on: BallOn | BallKind }) {
  return <i className="chip" style={{ background: on === 'colour' ? ANY_COLOUR : COL[on] }} aria-hidden="true" />;
}
