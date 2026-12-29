# 🚗 Maple Drive — 3D Car Game

A full 3D autumn-bridge highway driving game, built with **Three.js** (no build-time
game engine, no external assets — everything is generated in code, including sounds).

Endless bridge road with median bushes, guardrails, cable-stayed towers, mountains,
a lake and traffic — just like the reference screenshots.

## Run

```bash
npm install
npm run dev        # open http://localhost:5173  (this is the game!)
```

Production build: `npm run build` → `dist/` (static, host anywhere).
Preview build: `npm run preview`.

## What's inside

- **Main menu → Drive / Garage / Settings / How to play**, `Esc` pause menu with
  Resume / Garage / Settings / Main menu cards, and the `Baaz 82 • 0.0 km`
  vehicle-distance pill.
- **Garage**: 5 vehicles (Kestrel 6S, Shikra R, **Baaz 82**, Tsubame RR & Komorebi
  bikes) with power / weight / top-speed stats, 8 paints (Maple, Sunset, Teal…),
  and Customise — spoiler, racing stripes, neon underglow.
  `←`/`→` paint, `C` rotate, `Esc` done.
- **Settings**: Drive (road traffic, camera Chase/Near/Hood/Far/Top, km/h–mph),
  Sound (synthesized engine + music, volumes, mute), Picture (graphics
  Auto/High/Low, rain-on-lens, instruments Full/Minimal/Off, fullscreen),
  Touch (on-screen controls, size, steering sensitivity), Help.
  `Q`/`E` category, `←`/`→` less/more, `Esc` back. All choices save to `localStorage`.
- **Driving**: speedometer with gear + RPM, traffic to overtake (crashing drops
  your speed), guardrails, distance counter. Engine, music, horn and crash sounds
  are synthesized live with WebAudio — no audio files needed.

## Controls

| Key | Action |
|---|---|
| `W A S D` / arrows | Drive / brake / steering |
| `Space` | Handbrake |
| `C` | Camera change (in garage: rotate car) |
| `Esc` / `P` | Pause menu |
| `H` | Horn |
| `Q` / `E` | Settings category |

On mobile, touch steering/gas/brake buttons appear automatically.

## Code

- `index.html` — game UI (menu, pause, garage, settings, HUD)
- `src/game/main.js` — Three.js world, vehicles, traffic, physics, audio, UI wiring
- `src/game/style.css` — cream-card UI styling, matching the screenshots
