# Grid RPG Engine

A 2D top-down, grid-based action-adventure game engine in the spirit of
*The Legend of Zelda (NES)* and *RPG Maker 2000*, built mobile-first with
Phaser 3 + Vite. Fully isolated from the rest of this repository — this
folder can be lifted into its own repo as-is.

## Stack

- **Vite** — dev server / bundler
- **Phaser 3** — rendering, arcade physics, input
- Vanilla JS, no framework — editor UI will be plain DOM/Canvas panels
  alongside the Phaser canvas
- Data-driven: maps/entities/tilesets are plain JSON under `data/` and `assets/`

## Project layout

```
game-engine/
  assets/
    tilesets/     # uploaded tileset PNGs + slice metadata
    sprites/      # uploaded sprite sheet PNGs + animation metadata
  data/
    maps/         # map JSON (layers, collision, warps)
    entities/     # entity type definitions (enemies, NPCs, items)
  src/
    config.js         # shared constants (tile size, canvas size)
    main.js            # Phaser game bootstrap
    scenes/            # Phaser scenes (PlayScene, later: EditorScene)
    systems/            # InputController, VirtualControls, etc.
    editor/              # editor-mode UI modules (empty for now, Phase 1+)
```

## Running

```
npm install
npm run dev
```

Opens a Vite dev server (default `http://localhost:5173`). Desktop: move
with arrow keys or WASD. Touch devices: an on-screen d-pad (bottom-left)
and A/B buttons (bottom-right) appear automatically; the overlay hides the
moment a physical key is pressed and reappears on touch.

## Status

### Phase 1 — Project skeleton (done)

- Vite + Phaser 3 scaffold, folder structure per above
- `PlayScene` renders a placeholder tile grid and a controllable player
  square (orange) using Phaser arcade physics
- `InputController` unifies keyboard (arrows + WASD) and touch (virtual
  d-pad/buttons) into one polled state
- `VirtualControls` builds the DOM touch overlay, auto-hidden on desktop

**How to test:** `npm run dev`, open in a browser. Arrow keys/WASD move
the square. Open dev tools device toolbar (or load on a phone) to see the
touch d-pad/buttons and confirm they move the square too.

### Next: Phase 2 — Grid Map Editor

Tile palette, multi-layer painting (ground/decoration/collision/overhang),
warp-zone definitions, save/load map JSON.
