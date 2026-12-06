# RACKED

Head-to-head snooker: play a friend online with a 5-digit invite code, or play the bot (Rookie, Hustler or Shark). React + TypeScript + Vite; the table is drawn on a canvas.

- Play online: one player creates a game and gets a 5-digit code (or an invite link), the other enters it. Peer-to-peer via PeerJS; while you wait you see the opponent's cue move and "{name} is thinking…"
- Play vs Bot: three levels. The bot plans by simulating candidate shots with the real physics, then adds aim and power error by level (src/game/bot.ts)
- New players pick a username and avatar on first visit (stored on the device; there are no accounts yet)
- Six cue skins, each with its own strike sound; synthesised sounds for strikes, pots, cushions, fouls, turns, big breaks and wins
- Settings: profile (name and avatar), cue, default table, sound on/off and volume, aiming guide (full, short, off)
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
    cues.ts        cue skins (gradient + strike pitch)
    settings.ts    saved player settings (localStorage), useSettings hook
    engine.ts      Game class: match state, loop, input, online turns; React reads it via useSyncExternalStore
  net/
    link.ts        PeerJS connection: host with a 5-digit code, join, heartbeat, disconnect detection
    protocol.ts    messages exchanged during an online match
  components/      Home, Lobby (online), Onboard (username), Setup (vs bot), Settings, Play (HUD, table, controls), PauseMenu, FrameEnd, Rules
```

## Tuning feel

Everything that changes how shots feel lives in `PHYS` in `src/game/constants.ts`:
cloth friction, cushion and ball bounce, maximum shot speed, and how strongly spin acts.
Pocket size is set by `CM`, `MM` and `CAPTURE` in the same file.

## Online play

The host is player 1 and picks the match length; the table style comes from the host's settings.
Both devices simulate each shot from the same start position with a fixed physics step; the shooter's
device then sends the authoritative result (score, fouls, ball positions), so the two tables can't drift apart.
Connections are brokered by the free public PeerJS server (0.peerjs.com); game data then flows directly between
the two browsers. If either player leaves or the connection drops for 12 seconds, the other sees "left the game".

## Rules simplifications

No free ball, no "foul and a miss", and the nominated colour is whichever colour the cue ball hits first.
