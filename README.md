# RACKED

Head-to-head snooker for two players on one device. React + TypeScript + Vite; the table is drawn on a canvas.

- Animated intro: the break, every ball potted, then the logo bursts in
- Pick avatars and one of eight table styles (Classic, Tournament, Crimson, Neon Night, Royal, Arctic, Carbon, Sunset)
- Controls: drag the table to aim, fine-aim wheel, pull-and-release power bar, drag-to-set spin; hold Space to charge on desktop
- Layout adapts to desktop, tablet, phone portrait (bottom dock) and phone landscape (side rails)
- Official logo: number 11, Stencil Tape. All twelve concepts are at `/logos.html` (Logo Lab)

## Run

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm run preview    # serve the build
```

## Layout

```
src/
  game/            engine, no React
    constants.ts   table geometry (mm, full-size 12 ft table) and physics tuning (PHYS)
    types.ts       Ball, Match, Shot, FrameResult …
    table.ts       rack, respotting, ball-in-hand placement
    physics.ts     sub-stepped simulation: friction, collisions, cushions, jaws, pockets, spin
    rules.ts       shot resolution: scoring, fouls, ball on, end of frame
    render.ts      canvas drawing: table, balls, aim guide, cue
    view.ts        fits the table to the canvas (turns upright on tall screens)
    audio.ts       synthesised sound effects
    engine.ts      Game class: match state, loop, input; React reads it via useSyncExternalStore
  components/      Home, Setup, Play (HUD, table, controls), PauseMenu, FrameEnd, Rules
```

## Tuning feel

Everything that changes how shots feel lives in `PHYS` in `src/game/constants.ts`:
cloth friction, cushion and ball bounce, maximum shot speed, and how strongly spin acts.
Pocket size is set by `CM`, `MM` and `CAPTURE` in the same file.

## Rules simplifications

No free ball, no "foul and a miss", and the nominated colour is whichever colour the cue ball hits first.
