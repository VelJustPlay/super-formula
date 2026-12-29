# Super Formula

Super Formula is a single-player, top-down 2D racing game for PC, phone and tablet. You sit above the cockpit and race a full 2026-style season: 11 teams, 22 drivers, 24 circuits, live qualifying, pit stops, race control and a Kids mode that drives for you.

**Play online:** https://veljustplay.github.io/super-formula/

## Features

- **Top-down racing** on 24 circuit maps (17–22 corners) with kerbs, gravel, pit lanes, grandstands, pit boards, marshal posts and a start/finish gantry.
- **The 2026 grid:** 11 teams and 22 drivers with team colours, helmets, car numbers and performance levels.
- **Two ways to race:**
  - **Quick Race** – simulated qualifying sets the grid, then straight to the race.
  - **Grand Prix Weekend** – live Q1 → Q2 → Q3 qualifying (16 → 10 → pole shootout), then the race from your grid slot.
- **Full season mode:** 24 rounds, driver and team standings, sprint weekends, and a season finale.
- **Race rules:**
  - Five red lights and a jump-start check.
  - Dry-tyre two-compound rule, mandatory pit stop in longer dry races, and tyre choice (Soft, Medium, Hard, Intermediate, Wet).
  - Track limits with warnings and time penalties.
  - Race control flags and messages, blue flags, contact damage, penalties and disqualification.
  - Selectable FIA strictness: Relaxed, Standard, Strict or Zero tolerance.
- **2026-style aero:** automatic Straight Mode / Corner Mode plus electrical Overtake Mode inside the detection zones.
- **Four difficulty levels, and you can always raise them:**

  | Level | AI pace | Driving help |
  | --- | --- | --- |
  | **Kids** (default) | Slowest (86%) | The car steers, brakes and accelerates for you. No jump-start penalty, no wall damage, no track-limit warnings, and the crew calls the mandatory pit stop with a legal tyre. Just steer, or let it drive. |
  | **Rookie** | Relaxed (93%) | Light steering and braking help. |
  | **Pro** | Real pace (95.8%) | No driving aids. |
  | **Legend** | Maximum attack (98.1%) | No driving aids. |

  Change difficulty in **Race Setup** before any session, in **Settings & Controls** from the main menu, or **at any time from the pause menu during a race**. AI pace and driving aids update at once when you change it mid-session.
- **Built for every screen:** responsive layout for desktop, tablet and phone, with on-screen touch controls (steer, brake, throttle, Overtake, Pit, Tyres) on touch devices.
- **Extras:** live timing tower with intervals and tyre icons, minimap, speed/gear/ERS telemetry, team radio, engine and UI sounds, racing-line aid, chase and north camera, saved personal bests and saved championship.

## Controls

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Throttle | `W` or `↑` | Right trigger / A | GAS |
| Brake | `S` or `↓` | Left trigger / B | BRAKE |
| Steer | `A` `D` or `←` `→` | Left stick | ◀ ▶ |
| Overtake Mode / ERS boost | `E` or `Shift` | X / RB | OVERTAKE |
| Request or cancel pit stop | `P` | Y | PIT |
| Cycle next tyre compound | `T` | LB | TYRES |
| Switch camera (Chase / North) | `C` | Back | – |
| Pause / resume | `Esc` | Start | Pause button |

In **Kids** mode you can also put the controller down: the car steers, brakes and accelerates around the lap by itself. Steering with the keys still works and is blended with the auto-steer.

## Run locally

You need Node.js 20 or newer.

```bash
npm install
npm run dev        # start Vite on http://localhost:3000
npm run build      # typecheck, then build the static site into docs/
npm run preview    # preview the production build
npm test           # run the unit tests
```

The production build is written to `docs/` with relative asset paths, so it works on GitHub Pages at a project URL.

## Configuration

The game is a static, single-player app. It needs **no API keys or backend**.

Copy `.env.example` to `.env` to change local app values. `.env` is ignored by git.

| Variable | Default | Use |
| --- | --- | --- |
| `VITE_APP_NAME` | `Super Formula` | App name shown in local builds |
| `VITE_APP_VERSION` | `1.0.0` | App version |
| `VITE_APP_ENV` | `local` | Environment label |

Saved data (settings, difficulty, personal best laps, championship) stays in your browser under the local storage key `superformula.save.v1`. Use **Settings & Controls → Reset saved data** to clear it.

## 2026 season note

The 24-round calendar follows the 2026 schedule as announced by the FIA and Formula 1. Real-world changes are not reflected: the April Bahrain and Saudi Arabian rounds were cancelled, and Bahrain was later moved to Sepang. Circuit names, layouts and dates in the game are for fun and may differ from the final real calendar.

## Disclaimer

Super Formula is a free, fan-made game. It is not affiliated with, endorsed by or connected to Formula 1, the FIA, the Super Formula championship or any team. Team and driver names are used only to identify the cars in the game. No official logos are included.

## Project layout

```
index.html            page shell and loading screen
src/main.ts           boot and loading
src/data/             teams, 24 rounds, circuit geometry
src/core/             save storage, formatting, rng
src/game/             track, engine, renderer, rules, tyres, qualifying, championship
src/ui/               pages, HUD, overlays, input, audio
src/styles/           design tokens and per-screen styles
tests/                unit tests (Vitest)
docs/                 built static site for GitHub Pages
```
