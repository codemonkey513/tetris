# Tetris

A serverless, local client-only implementation of the arcade classic Tetris, built with
vanilla HTML, CSS, and JavaScript (no build tools, no dependencies, no backend). Just open
`index.html` in a browser.

This build targets a **full competitive / modern guideline** rule set with Super Rotation
System (SRS) wall kicks, 7-bag randomizer, hold, ghost piece, lock delay, T-spin detection,
combos, and back-to-back bonuses — paired with an NES-style scoring base.

---

## Table of Contents

1. [Quick Start](#quick-start)
2. [Project Structure](#project-structure)
3. [How to Play](#how-to-play)
4. [Controls](#controls)
5. [Difficulty](#difficulty)
6. [Game Rules & Mechanics](#game-rules--mechanics)
   - [Tetrominoes](#tetrominoes)
   - [Super Rotation System (SRS)](#super-rotation-system-srs)
   - [7-Bag Randomizer](#7-bag-randomizer)
   - [Hold & Ghost](#hold--ghost)
   - [Lock Delay](#lock-delay)
   - [T-Spin Detection](#t-spin-detection)
   - [Scoring](#scoring)
   - [Combos & Back-to-Back](#combos--back-to-back)
   - [Gravity / Level Progression](#gravity--level-progression)
7. [Audio](#audio)
8. [Persistence](#persistence)
9. [Architecture Notes](#architecture-notes)
10. [Configuration](#configuration)
11. [Browser Support](#browser-support)
12. [License / Credits](#license--credits)

---

## Quick Start

No installation required. Two ways to run:

**Option A — open directly (simplest):** double-click `index.html` (or drag it into a
browser). It runs from the `file://` origin with no server needed.

**Option B — serve locally (optional):**
```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

Then:

1. Pick a difficulty (Easy / Normal / Hard).
2. Click **Start** (click it again to resume from pause).

> Audio is procedurally generated with the Web Audio API and must be started by a user
> gesture — clicking **Start** unlocks it.

---

## Project Structure

```
tetris/
├── index.html        # Page shell: board canvas, HUD panels, overlays
├── style.css         # Crisp-modern dark UI styling
├── game.js           # Main loop, scoring, SRS, T-spin, combos, B2B, levels, pause
├── tetrominoes.js    # Piece shapes, rotation states, SRS kick tables, 7-bag
├── board.js          # Playfield grid, collision, line clearing
├── input.js          # Keyboard handling, DAS/ARR, both control schemes
├── audio.js          # Procedural Web Audio SFX + chiptune background music
├── render.js         # Canvas drawing: blocks, ghost, hold & next panels
└── README.md         # This file
```

Each file is a classic (non-module) script wrapped in an IIFE and registers its exports on a
shared global namespace `window.T`. Scripts are loaded in order via plain `<script src>` tags
in `index.html` — no bundler, no transpilation, no `npm install`. This keeps the split-file
structure while working both when **double-clicking `index.html`** (the `file://` origin, which
breaks ES modules due to CORS) and when served over any static HTTP server.

Load order (defined in `index.html`):

1. `tetrominoes.js` — pieces, rotations, kicks, 7-bag
2. `board.js` — playfield
3. `input.js` — keyboard / DAS/ARR
4. `audio.js` — SFX + music
5. `render.js` — canvas drawing
6. `game.js` — main loop (must load last; consumes `window.T`)

---

## How to Play

Stack falling tetrominoes to complete horizontal rows. Completed rows clear and award
points. The game speeds up as you clear more lines. The game ends when pieces stack into
the hidden buffer rows above the playfield (top-out).

- **Hold** a piece to save it for later (one swap per piece drop).
- **Hard drop** for instant placement and bonus points.
- **T-spins** (rotating the T piece into a tight slot) award big bonuses and maintain
  back-to-back chains.
- Chain consecutive line clears for **combo** bonuses.

---

## Controls

Both control schemes are active simultaneously — use whichever you prefer.

| Action            | Scheme A (Arrows) | Scheme B (WASD) |
| ----------------- | ----------------- | --------------- |
| Move left         | ←                 | A               |
| Move right        | →                 | D               |
| Soft drop         | ↓                 | S               |
| Hard drop         | Space             | Space           |
| Rotate clockwise  | ↑                 | W / X           |
| Rotate CCW        | Z                 | Q               |
| Hold              | C                 | Shift           |
| Pause / Resume     | P or Esc          | P or Esc        |

Auto-repeat uses **DAS** (Delayed Auto Shift) and **ARR** (Auto Repeat Rate) for smooth
horizontal movement when a direction key is held. Defaults are hardcoded (see
[Configuration](#configuration)).

---

## Difficulty

Difficulty presets set the **starting level** (gravity ramps from there as lines clear):

| Mode   | Start Level |
| ------ | ----------- |
| Easy   | 1           |
| Normal | 5           |
| Hard   | 10          |

---

## Game Rules & Mechanics

### Tetrominoes

The seven standard tetrominoes (I, O, T, S, Z, J, L) each have a distinct color and four
rotation states:

| Piece | Color    |
| ----- | -------- |
| I     | Cyan     |
| O     | Yellow   |
| T     | Purple   |
| S     | Green    |
| Z     | Red      |
| J     | Blue     |
| L     | Orange   |

### Super Rotation System (SRS)

Rotation follows the **SRS** standard used by modern guideline Tetris:

- Each piece has 4 rotation states: `0` (spawn), `R` (clockwise), `2` (180°), `L` (counter-clockwise).
- The I piece and O piece use 4×4 bounding boxes; J/L/S/T/Z use 3×3.
- When a simple rotation would collide, the game tests a sequence of **wall-kick offsets**
  (in order) and applies the first that fits. Separate kick tables exist for the **I** piece
  and the **JLSTZ** pieces; the O piece never rotates.
- The kick table index that succeeds is remembered — the **5th successful kick test**
  (index 4) is treated as a "proper" T-Spin trigger (see [T-Spin Detection](#t-spin-detection)).

### Spawn Behavior

The playfield has 2 hidden "buffer" rows above the 20 visible rows (used for rotation
clearance and top-out detection). Pieces spawn so that their **topmost filled cell sits at
the first visible row** (board row index `BUFFER`), not at board row 0. This means a newly
spawned piece is **immediately visible at the top of the field** rather than appearing from
off-screen after a brief delay. Spawn column is 3 (standard).

Kick tables are defined in `tetrominoes.js` (`getKicks(type, from, to)`). Coordinates are in
board space with the y-axis pointing down.

### 7-Bag Randomizer

Pieces are drawn from a shuffled "bag" containing one of each of the seven types. A new
shuffled bag is appended whenever the queue runs low. This guarantees:
- No piece droughts longer than ~12 pieces.
- No more than two of the same piece in any 7-piece window.
- Predictable, fair distribution.

The **Next** panel shows the upcoming 5 pieces.

### Hold & Ghost

- **Hold** swaps the active piece with the held one (or stores it if the hold slot is empty).
  You may hold **once per piece** — the slot is unlocked again when the next piece locks.
- The **ghost piece** shows where the active piece will land if hard-dropped, rendered as a
  faint outline on the board.

### Lock Delay

When a piece can no longer fall, a **500 ms lock delay** begins before it locks into the
playfield. Moving or rotating the piece while it's resting **resets** the lock timer (up to
15 resets — the "move limit"), preventing infinite stalling while still allowing last-second
slides and T-spin setups.

### T-Spin Detection

A T-Spin is recognized when the T piece locks and **its last successful action was a
rotation** (not a translation) and **at least 3 of the 4 corners** around the T's center are
occupied (walls and the floor count as occupied):

- **Full T-Spin** — both "front" corners (the side the T points toward) are filled, **or**
  the rotation used the 5th wall-kick test.
- **T-Spin Mini** — 3 corners filled but not both front corners.

Front corners by facing direction:

| Facing (rotation) | Front corners        |
| ----------------- | ------------------- |
| 0 (up)            | top-left, top-right |
| R (right)         | top-right, bottom-right |
| 2 (down)          | bottom-left, bottom-right |
| L (left)          | top-left, bottom-left |

### Scoring

Scoring blends an **NES-style base** (multiplied by level) with **modern guideline
bonuses**.

**Line clears (base × current level):**

| Clear    | Base points |
| -------- | ----------- |
| Single   | 40          |
| Double   | 100         |
| Triple   | 300         |
| Tetris (4) | 1200      |

**T-Spin bonuses (× current level):**

| T-Spin         | Points |
| -------------- | ------ |
| Mini, 0 lines  | 100    |
| Mini, single   | 200    |
| Mini, double   | 400    |
| Full, 0 lines  | 400    |
| Full, single   | 800    |
| Full, double   | 1200   |
| Full, triple   | 1600   |

**Drop bonuses:**

- Soft drop: **+1** per cell manually dropped.
- Hard drop: **+2** per cell.

**Combo bonus:** `50 × combo × level` — awarded on the 2nd and every subsequent consecutive
line clear.

**Back-to-Back (B2B):** Clearing a Tetris or any T-Spin (full or mini) applies a **×1.5**
multiplier to that clear if the previous clear was *also* a Tetris/T-Spin. A non-Tetris,
non-T-Spin line clear breaks the B2B chain. A T-Spin with zero lines cleared does **not**
break B2B.

### Combos & Back-to-Back

- **Combo** counts consecutive line clears. The first clear sets combo to 0 (no bonus); each
  further consecutive clear adds `50 × combo × level`.
- Any line clear that isn't a Tetris or T-Spin resets **B2B** to off.
- The HUD shows live **Combo** and **B2B** badges.

### Gravity / Level Progression

- Start level is set by the difficulty preset.
- Every **10 lines** cleared increases the level by 1 (capped at level 20).
- Gravity (seconds per cell) follows the standard guideline curve:

  | Level | s/cell | Level | s/cell |
  | ----- | ------ | ----- | ------ |
  | 1     | 1.000  | 11    | 0.043  |
  | 2     | 0.793  | 12    | 0.028  |
  | 3     | 0.618  | 13    | 0.018  |
  | 4     | 0.473  | 14    | 0.011  |
  | 5     | 0.355  | 15    | 0.007  |
  | 6     | 0.262  | 16    | 0.005  |
  | 7     | 0.190  | 17    | 0.004  |
  | 8     | 0.135  | 18    | 0.003  |
  | 9     | 0.094  | 19    | 0.002  |
  | 10    | 0.064  | 20    | 0.001  |

- While soft-dropping, gravity is divided by 20 (floored at 0.01 s/cell) for a 20× speed
  boost.

---

## Audio

All sound is **synthesized at runtime** with the Web Audio API — no audio files are loaded.

- **SFX**: move, rotate, lock, hard drop, hold, line clear, T-spin, level-up, game-over.
- **Background music**: an original looping chiptune motif (bass + arpeggio + hats) in A
  minor, scheduled with a lookahead timer for sample-accurate timing.

Toggle all sound with the **Sound: On/Off** button. Because browsers require a user gesture
to start audio, sound begins when you click **Start**.

---

## Persistence

**None.** Score, board state, and high scores are not saved — everything resets on refresh.
This is by design (serverless, local, stateless).

---

## Architecture Notes

- **Game loop** (`game.js`): `requestAnimationFrame` driven, with a fixed-logic step using a
  gravity accumulator in seconds. Frame deltas are clamped to 100 ms to avoid jumps after
  tab switches.
- **Rendering** (`render.js`): the playfield is drawn to an HTML5 Canvas; blocks use linear
  gradients with top highlights and beveled edges for a crisp modern look. Hold and Next
  pieces render to separate small canvases. HUD text (score/level/lines, combo/B2B badges)
  uses DOM elements.
- **Input** (`input.js`): tracks physical key state, distinguishes OS auto-repeat from
  intentional repeats, and implements DAS/ARR. Both arrow and WASD schemes are mapped at
  once.
- **Audio** (`audio.js`): a lookahead scheduler (`setInterval` + scheduling ~120 ms ahead)
  drives the chiptune loop; SFX are one-shot oscillators / noise bursts.
- **State**: each module owns its concern. `Game` is the single orchestrator holding the
  board, piece, bag, queue, scoring, and timing state.

### Module responsibilities

| File           | Responsibility                                                  |
| -------------- | ------------------------------------------------------------- |
| `board.js`     | Grid storage, collision tests, line clearing, top-out check   |
| `tetrominoes.js` | Piece definitions, rotation matrices, SRS kicks, 7-bag class |
| `input.js`     | Keyboard mapping, DAS/ARR auto-shift, edge-triggered actions |
| `audio.js`     | Web Audio context, SFX synthesis, chiptune scheduler          |
| `render.js`     | Canvas drawing of board, ghost, hold, and next panels        |
| `game.js`      | Main loop, piece logic, scoring, T-spin, combos, B2B, levels  |

---

## Configuration

All tuning is hardcoded "sensible defaults" (no in-game settings panel). To change them,
edit these constants in `game.js` and `input.js`:

| Setting           | File        | Default | Description                          |
| ----------------- | ----------- | ------- | ------------------------------------ |
| `LOCK_DELAY`      | `game.js`   | 500 ms  | Time before a resting piece locks    |
| `MAX_LOCK_RESETS` | `game.js`   | 15      | Max lock-timer resets per piece      |
| `NEXT_COUNT`      | `game.js`   | 5       | Number of pieces shown in Next panel |
| `GRAVITY`        | `game.js`   | table   | Seconds-per-cell per level            |
| `dasDelay`       | `input.js`  | 167 ms  | Delayed Auto Shift delay             |
| `arrRate`        | `input.js`  | 33 ms   | Auto Repeat Rate                     |
| Tempo            | `audio.js`  | 132 BPM | Background music pacing              |

Scoring constants (line-clear base values, T-spin values, combo coefficient) live in
`_applyScoring` inside `game.js`.

---

## Browser Support

Tested on current Chrome, Edge, and Firefox. Requires:

- Classic scripts + IIFEs (no ES modules, so `file://` works)
- `requestAnimationFrame`
- Web Audio API (for sound)
- HTML5 Canvas

No IE support. Mobile/touch is intentionally **not** supported — desktop keyboard only.

---

## License / Credits

- Game code: original to this repository.
- "Tetris" is a trademark of The Tetris Company; this is an independent, non-commercial
  educational implementation.
- All audio is procedurally generated at runtime; no third-party assets are used.
