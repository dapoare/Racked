import { cueById, cueCss } from '../game/cues';

/** A cue drawn horizontally, tip on the right, tapering like the real thing. */
export default function CueStick({ id, className = '' }: { id: string; className?: string }) {
  const c = cueById(id);
  return (
    <span
      className={`cue-stick${c.glow ? ' glow' : ''} ${className}`}
      style={{ backgroundImage: cueCss(c), ...(c.glow ? { ['--glow' as string]: c.glow } : {}) }}
      aria-hidden="true"
    />
  );
}
