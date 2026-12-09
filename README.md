# RACKED

Head-to-head snooker: play a friend online with a 5-digit invite code, or play the bot (Rookie, Hustler or Shark). React + TypeScript + Vite; the table is drawn on a canvas.

- Play online (needs a free account: sign up or log in with email and password first): one player creates a game and gets a 5-digit code (or an invite link), the other enters it. Runs through the app's own server; while you wait you see the opponent's cue move and "{name} is thinking…"
- Play vs Bot: three levels. The bot plans by simulating candidate shots with the real physics, then adds aim and power error by level (src/game/bot.ts)
- Practice (unranked): solo drills (Long potting, Colours clearance, The line-up, Free table) or a one-frame session against the AI. You can take back any shot and restart anytime, and nothing counts as a match (src/game/drills.ts)
- New players pick a username and avatar on first visit (stored on the device; there are no accounts yet)
- Six cue skins, each with its own strike sound; synthesised sounds for strikes, pots, cushions, fouls, turns, big breaks and wins. Pick your cue before a bot match or an AI practice frame
- Settings: profile (name and avatar), cue, default table, sound on/off and volume, aiming guide (full, short, off)
- Animated intro: the break, every ball potted, then the logo bursts in
- Pick avatars and one of eight table styles (Classic, Tournament, Crimson, Neon Night, Royal, Arctic, Carbon, Sunset)
- Controls: drag the table to aim (on touch the drag turns the aim from where it is, so it never jumps and stays put when your finger reaches the screen edge; a quick tap aims straight at the spot), fine-aim wheel, pull-and-release power bar, drag-to-set spin; hold Space to charge on desktop
- Layout adapts to desktop, tablet and phones. On a touch device held upright, a match turns the whole screen to landscape by itself (no "rotate your phone" prompt), and phones get the large-board layout with the controls on side rails
- Official logo: number 10, Comic Burst. All twelve concepts are at `/logos.html` (Logo Lab)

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
    drills.ts      practice drills: layouts, solo scoring, summary stats
    render.ts      canvas drawing: table, balls, aim guide, cue
    view.ts        fits the table to the canvas (always landscape)
    rotate.ts      maps touches back to the table when an upright phone shows the match turned sideways
    audio.ts       synthesised sound effects
    cues.ts        cue skins (gradient + strike pitch)
    settings.ts    saved player settings (localStorage), useSettings hook
    engine.ts      Game class: match state, loop, input, online turns; React reads it via useSyncExternalStore
  net/
    link.ts        relay connection: host with a 5-digit code, join, heartbeat, auto-reconnect
    protocol.ts    messages exchanged during an online match
  components/      Home, Lobby (online), Onboard (username), Setup (vs bot), Practice, DrillEnd, Settings, Play (HUD, table, controls), PauseMenu, FrameEnd, Rules
```

## Tuning feel

Everything that changes how shots feel lives in `PHYS` in `src/game/constants.ts`:
cloth friction, cushion and ball bounce, maximum shot speed, and how strongly spin acts.
Pocket size is set by `CM`, `MM` and `CAPTURE` in the same file.

## Online play

The host is player 1 and picks the match length; the table style comes from the host's settings.
Both devices simulate each shot from the same start position with a fixed physics step; the shooter's
device then sends the authoritative result (score, fouls, ball positions), so the two tables can't drift apart.
Game data goes through the app's own WebSocket relay (`relay.mjs`, served at `/ws` by `server.mjs` in production and by the Vite
dev server locally), so it works on any network. A dropped connection resumes automatically: the server holds the
player's seat and any messages for 90 seconds, and the other player sees a "reconnecting" banner. Only a real quit,
or 90 seconds without coming back, shows "left".

Invite codes last 10 minutes. If nobody joins in time, the host sees the code expire, with a button for a new one,
and anyone who enters the old code is told it has expired. Leaving the lobby cancels the code right away.
For testing, `RACKED_CODE_TTL_MS` shortens the lifetime (leave it unset in production).

## Rules simplifications

No free ball, no "foul and a miss", and the nominated colour is whichever colour the cue ball hits first.

## Install on a phone

RACKED is a Progressive Web App: `public/manifest.webmanifest` (name, icons, full screen) and `public/sw.js`
(offline cache: the game shell, build files and fonts; `/api` is never cached). On phones the home screen shows an
"Add RACKED to your home screen" card: an Install button where the browser supports it (Chrome, Edge, Samsung
Internet), otherwise step-by-step instructions (Share > Add to Home Screen on iPhone). "Not now" hides it for 3 days.
Installed, it opens full screen and the bot and practice modes work offline.

## Backend (accounts, stats, leaderboard)

`backend/` is a Django 5.2 + Django REST Framework API with PostgreSQL in production (SQLite locally).
The game server passes every `/api/*` and `/admin/*` request through to it (`BACKEND_URL`), so the game, API and admin share one domain.

- Accounts: email + password (the game's Profile > Account, or "Log in" on the first screen), or Google sign-in (on when `GOOGLE_CLIENT_ID` is set). JWT access/refresh tokens; refresh tokens rotate and can be revoked
- Player profile: name (unique, any case), avatar, cue, table; change password; delete account
- Stats: online record and rating (Elo, faster for the first 10 matches), frames, best break, record against the bot
- Leaderboard, public player pages, match history
- Admin panel at `/admin` on the game's own domain (styled like the game, with a stats dashboard)

| Endpoint | |
|---|---|
| `POST /api/auth/register` `login` `google` `refresh` `logout` | sign in and out; replies with `access`, `refresh` and `user` |
| `GET /api/auth/name-available?name=` | is a player name free |
| `GET` / `PATCH` / `DELETE /api/me`, `POST /api/me/password`, `GET /api/me/matches` | the signed-in player |
| `GET /api/leaderboard`, `/api/players/<id>`, `/api/players/<id>/matches` | public |
| `POST /api/matches/bot` | the game reports a finished bot match (unranked) |
| `POST /api/matches/ticket` | a signed ticket the game hands the relay when it starts an online game |
| `POST /api/matches/online` | the relay reports an online result with both tickets (needs `X-Relay-Secret`) |

Run it locally (Python 3.12):

```
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt   (macOS/Linux: .venv/bin/pip)
.venv\Scripts\python manage.py migrate
.venv\Scripts\python manage.py runserver        API on :8000; `npm run dev` proxies /api to it
.venv\Scripts\python manage.py test players     the test suite
```

On Railway it is a second service with its root directory set to `backend` (`backend/start.sh` runs migrations,
static files and `ensure_admin`, then gunicorn; the service variable `RAILPACK_START_CMD=sh start.sh` points Railway at it), plus a PostgreSQL database. Settings are in
`backend/.env.example`. The game service needs `BACKEND_URL` (the backend's private address, e.g.
`http://racked-api.railway.internal:8080`) and the same `RACKED_RELAY_SECRET` as the backend.
