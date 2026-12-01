# GTA: BIG DREAM SMALL DIH

A playable third-person open-world 3D browser game built incrementally with **Three.js**, **TypeScript**, **Vite**, **Rapier.js**, and the **Web Audio API**.

## Phase 1 — Playable 3D Prototype

- **Articulated 3D Character:** Procedural skeletal animations for idle, walk, sprint, jump, and landing recovery.
- **Third-Person Camera:** Pointer-lock and click-drag mouse orbit with Rapier raycast wall-collision pull-in.
- **Sunview City & Basin:** `560m x 560m` playable terrain, road grid with crosswalks and streetlights, raised sidewalks, Sunview Park & plaza fountain, multi-architecture buildings, walkable stepped deck & loading dock, and procedural canvas textures with golden-hour lighting, shadows, and atmospheric fog.
- **Rapier 3D Physics Controller:** Capsule character controller with smooth acceleration, sprint stamina, coyote-time & buffered jumping, sidewalk curb auto-step, and solid obstacle collisions.
- **HUD, Radar & Pause Menu:** Health, stamina, cash, district readout, speed/surface telemetry, live North-up mini-map radar, Web Audio procedural footsteps/ambience, and a functional Escape pause menu.

## Controls

| Key / Input | Action |
| --- | --- |
| `W A S D` | Move (camera-relative) |
| `Mouse` | Rotate camera (click viewport to lock mouse, or drag) |
| `Shift` | Sprint |
| `Space` | Jump |
| `Esc` | Pause / Resume |

## Running Locally

```bash
npm install
npm run dev
```

Open the local Vite URL (default `http://localhost:5173`) in a modern WebGL-capable browser.
