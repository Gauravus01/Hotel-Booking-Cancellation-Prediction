# Lane Runner — Three.js Endless Runner Prototype

A Subway Surfers-style endless runner built with vanilla JavaScript and Three.js. Runs in any modern browser; no build step, no dependencies to install.

## Run it locally

You need a static HTTP server (the ES module imports don't work over `file://`).

```bash
# Option 1: Python (already installed almost everywhere)
cd subway-runner-game
python3 -m http.server 8080
# then open http://localhost:8080

# Option 2: Node
npx serve subway-runner-game

# Option 3: VS Code Live Server extension - right-click index.html -> Open with Live Server
```

## Controls

| Action | Desktop | Mobile |
|---|---|---|
| Switch lane left/right | Arrow keys / A,D | Swipe horizontally |
| Jump | Up / W / Space | Swipe up or tap |
| Slide | Down / S | Swipe down |

## What's in here

- **`index.html`** — page shell, HUD, start/game-over overlays, Three.js importmap
- **`style.css`** — overlay and HUD styles, mobile-friendly
- **`game.js`** — single-file game logic
  - Scene + lighting setup
  - Procedural 3-lane track with chunk recycling
  - Player capsule with jump arc and slide compression
  - Three obstacle types: low (jump over), high (slide under), full block (lane change)
  - Coin pickups in straight lines or arcs
  - Lane-based collision detection (cheaper and more forgiving than full AABB)
  - Speed ramp from 14 to 38 u/s
  - Keyboard + swipe input

## Architecture notes

The world is built from chunks of length 40 units. Six chunks are kept in memory at any time; once a chunk falls more than 18 units behind the player, it's removed and a fresh chunk is spawned ahead. This gives effectively infinite track for free.

Each chunk has 5 obstacle slots. Each slot has a 55% chance of containing 1–2 obstacles, with a hard rule that at least one lane stays open per slot. Coins fill open lanes in straight or arcing patterns.

Collision uses lane equality + z-proximity rather than full bounding-box checks. This is faster, more forgiving (the genre wants "fair" hits), and trivially correct.

## What's missing (deliberate — Scope A)

This is a playable prototype, not a shippable game. The next pass would add:

- Sound (running loop, jump, coin, hit)
- Power-ups (magnet, 2x coins, jetpack)
- Character selection
- Persistent high score (localStorage)
- Daily missions / objectives
- Polished particle effects on collect/death
- Real character art (Mixamo rig + animation)
- Trains that move (currently they're static blocks)

If we're porting this to mobile stores, the path is **Unity**, not wrapping this web build. The mechanics, tuning constants, and chunk-generation rules in `game.js` translate directly to a Unity `LevelGenerator.cs` script.

## Tuning knobs

All tunable constants live in the `CONFIG` block at the top of `game.js`:

```js
const INITIAL_SPEED = 14;     // starting speed in u/s
const MAX_SPEED = 38;          // top speed
const SPEED_RAMP = 0.45;       // speed gained per second
const JUMP_HEIGHT = 2.6;       // peak jump height in units
const JUMP_DURATION = 0.75;    // total jump time in seconds
const SLIDE_DURATION = 0.85;
```

Tweak these to change game feel without touching anything else.
