# GTA: BIG DREAM SMALL DIH (Jelly City)

A playable third-person open-world 3D browser game for **Desktop & Android** built incrementally with **Three.js**, **TypeScript**, **Vite**, **Rapier.js**, and the **Web Audio API**.

## Phase 1 — Core Third-Person Prototype
- Articulated 3D character with procedural idle, walk, sprint, jump, and landing animations.
- Third-person camera with pointer-lock / drag orbit and Rapier raycast wall-collision pull-in.
- Procedural golden-hour Sunview City (`560m × 560m`) with canvas textures, shadows, fog, and sky dome.
- Rapier kinematic character controller with coyote time, buffered jumping, and curb auto-step.
- Circular North-up Mini-Map, HUD, procedural footsteps/ambience audio, and Escape Pause Menu.

## Phase 2 — Vehicles, Driving, Traffic AI & Mobile Support
- **4 Distinct Vehicle Archetypes:** *Sunview Classic* (Sedan), *Veloce GT* (Sports), *Mesa Cruiser* (SUV), and *Ranchero Hauler* (Pickup) with multi-part procedural meshes, steerable spinning wheels, brake lights, and suspension pitch/roll feedback.
- **Enter / Exit System:** Contextual proximity prompt (`F` on desktop, tappable prompt / `ENTER CAR` on mobile) with validated safe side/end/roof exit checks.
- **Arcade Driving & Vehicle Camera:** Speed-dependent steering, handbrake drifting, nitro boost, Rapier `castShape` obstacle/vehicle collisions, speed-reactive FOV, and mouse-wheel zoom.
- **Traffic AI:** Lightweight multi-loop street traffic with right-hand lane navigation, intersection pauses, and forward obstacle/player avoidance.
- **Driving HUD & Audio:** SVG arc speedometer, gear & boost meters, dynamic Web Audio engine RPM synth, tire skid noise, collision thuds, and door/ignition sounds.
- **Android / Mobile Touch Controls:** Auto-detected (or Pause-menu toggleable) virtual thumbstick, Jump/Run/Enter buttons on foot, and Left/Right steer, Gas, Brake/Rev, Drift, Boost, Exit, and touch camera drag while driving.
- **Expanded Driving World:** Sunbelt Gas & Service Station, Northgate Parking Plaza, Harborview Auto Lot, Southport Truck Depot, bus shelters, and fire hydrants.

## Controls

| Action | Desktop | Android / Touch |
| --- | --- | --- |
| Move / Steer | `W A S D` / `Arrow Keys` | Left Thumbstick (walk) / `◀ ▶` Steer (drive) |
| Accelerate / Brake | `W` / `S` | `GAS` / `BRAKE REV` |
| Sprint / Nitro Boost | `Shift` | `RUN` / `BOOST` |
| Jump / Handbrake | `Space` | `JUMP` / `DRIFT` |
| Enter / Exit Vehicle | `F` | `ENTER CAR` / `EXIT` |
| Rotate / Zoom Camera | `Mouse` / `Scroll Wheel` | Drag open viewport |
| Pause Menu | `Esc` | `❚❚ PAUSE` |

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173` on desktop or mobile on the same network.
