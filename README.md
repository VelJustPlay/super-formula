# Super Formula

Super Formula is a top-down 2D racing game for PC, phone and tablet. You sit above the cockpit and race a full 2026-style season: 11 teams, 22 drivers, 24 real circuits, live qualifying, realistic pit stops, a pit wall mechanic who talks to you, and a Kids mode that drives for you. You can play solo, chase a best lap in **Track Time**, or race friends in private **online rooms**. The interface is flat and simple: no gradients, two font families and only a few screens.

**Play online:** https://veljustplay.github.io/super-formula/

## Features

- **Top-down racing** on 24 real circuits (based on real geo coordinates) with kerbs, gravel, short pit lanes along the main straight on the real side of each circuit, grandstands, pit boards, marshal posts and a start/finish gantry. Cars have higher cornering grip and very light steering drag, so they keep their speed and can still gain speed in a corner.
- **The 2026 grid:** 11 teams and 22 drivers with team colours, helmets, car numbers and performance levels.
- **Smart rival drivers:** every rival plans ahead for corners, braking points and traffic. They can pass, defend or lift, each uses its own racing line, and they drive with the same car physics as you.
- **Two ways to race:**
  - **Quick Race** – simulated qualifying sets the grid, then straight to the race.
  - **Grand Prix Weekend** – live Q1 → Q2 → Q3 qualifying (16 → 10 → pole shootout), then the race from your grid slot.
- **Track Time:** solo **free driving** on any circuit with no lap limit. Soft tyres only, with no tyre wear, no rain and no engineer radio. Every clean lap saves at once: your fastest valid lap goes on the circuit **leaderboard** as soon as you set it (when logged in), and your lap times show on screen. A lap does not count if the car reaches 400 km/h or more. Cheated laps (too fast or impossible movement) never save. Open the pause menu and press **End run** to see your full lap list. A faint **ghost car** of your best clean lap for that circuit (saved on your device) races you every lap; a faster clean lap replaces it. The leaderboard is shown only in Track Time.
- **Online races:** create or join a private room with a 5-letter code, pick a circuit and race 3 or 5 laps against friends. Other players appear as semi-transparent cars with their **username** above the car, in the race order panel and on the results screen.
- **Accounts (optional, Firebase):** sign up with a **username, email and password**. You must verify your email before the first login; the game shows a **10-minute** countdown after it sends the link. Log in with your email and password. Your username is shown to other players. Playing without an account stays possible.
- **Full season mode:** 24 rounds, driver and team standings, sprint weekends, and a season finale.
- **Pit wall with Maya, your race mechanic:**
  - Live radio messages in the pit wall panel and with voice (browser speech) on every screen.
  - Live chips for tyres, next pit lap and gap, plus position, lap-time and pit-window calls.
  - **Realistic pit stops:** about 2.3–3.0 seconds stationary, crew around the car, staged calls ("Box box", "Jack up", "Tyres off", "Stop complete").
- **Starting lights and the rulebook:**
  - Five red lights. Hold still until lights out.
  - If you start too early, you get a jump-start penalty under every rule set: **+5 s** (Relaxed, Standard) or **+10 s** (Strict, Zero tolerance).
  - Dry-tyre two-compound rule, mandatory pit stop in longer dry races, and tyre choice (Soft, Medium, Hard, Intermediate, Wet).
  - Track limits judged like real racing: a wheel on the kerb is legal, two wheels over the white line is legal, and only a clear cut at a corner counts (all four wheels clearly over the line, for 0.4 s, at speed). Standard rules: 5 warnings, then +5 s; a qualifying lap is deleted after two cuts.
  - Pit entry: box request with a live distance to the pit entry, a PIT board and entry line on track, and a stop box in the pit lane. Rivals move to the pit side and slow down before the entry line.
  - Smart stewards: incidents and cuts are reviewed before a decision, with warnings, time penalties or no further action.
  - All flags: green, yellow, blue and chequered. Yellow flags come out for spins, off-track moments and crashes, and waving yellow flag posts slow rivals in that sector.
  - Driver mistakes (off-track moments, spins, crashes), engine trouble and retirements (DNF). Every race has at least one yellow flag; at Normal level or higher a rival also retires.
  - The player's car can break too: barrier hits and heavy contact add damage, a big hit ends the race, and engine trouble can stop the car for good. You can also retire from the pause menu.
  - Blue flags: lapped cars get blue flags and let the faster car through. Rivals move off the racing line and lift when you are about to lap them. Blue flag marshal posts wave on track. If a car is lapping you, a full-assist car moves over by itself.
  - Contact damage, penalties and disqualification.
  - Edit HUD: from the pause menu, drag any panel to any place on the screen and hide or show it. This also works for the joystick, pedals and buttons on a phone.
  - Phone layout keeps the centre of the screen clear so you can see your car and the track, and easier steering with a wide centre dead zone and straight-line help.
  - Selectable FIA strictness: Relaxed, Standard, Strict or Zero tolerance.
  - **Race incidents:** choose how often yellow flags, crashes and DNFs happen: **Rare**, **Normal** (default), **High** or **Chaos**. Change it in Race Setup, in Settings, or in the pause menu during a race.
- **2026-style aero:** automatic Straight Mode / Corner Mode plus electrical Overtake Mode inside the detection zones.
- **Two separate settings: driver pace and driving assists.** You can change both at any time, even during a race.
  - **Driver pace** sets how fast the other drivers go: **Easy** (default, 86%), **Normal** (92%), **Fast** (96%) or **Expert** (98.5%).
  - **Driving assists** sets how much your car helps you: **Full** (default, the car steers, brakes and accelerates for you), **Some** (steering and braking help) or **Off** (no help).
  - With **Full** assists there is no wall damage and no track-limit warnings, and the crew calls the mandatory pit stop with a legal tyre. The jump-start penalty still applies.
  - Change both in **Race Setup**, in **Settings** from the main menu, or from the **pause menu** during a race.
- **Built for every screen:** PC and laptop use keyboard or gamepad. Phone and tablet show an **on-screen joystick** for steering, with GAS and BRAKE pedals and action buttons.
- **Extras:** live timing tower with intervals and tyre icons, minimap, speed/gear/ERS telemetry, engine and UI sounds, racing-line aid, chase and north camera, saved personal bests and saved championship.
- **Legal & Privacy page** in the main menu: fan-made and trademark notice, terms of use, privacy policy, online data rules, cookies and local storage, third-party credits, and contact. The same text is in [LEGAL.md](LEGAL.md).

## Controls

| Action | Keyboard (PC / laptop) | Gamepad | Touch (phone / tablet) |
| --- | --- | --- | --- |
| Throttle | `W` or `↑` | Right trigger / A | GAS pedal |
| Brake | `S` or `↓` | Left trigger / B | BRAKE pedal |
| Steer | `A` `D` or `←` `→` | Left stick | Drag the on-screen joystick left or right |
| Overtake Mode / ERS boost | `E` or `Shift` | X / RB | OVERTAKE |
| Request or cancel pit stop | `P` | Y | PIT |
| Cycle next tyre compound | `T` | LB | TYRES |
| Switch camera (Chase / North) | `C` | Back | – |
| Pause / resume | `Esc` | Start | Pause button |

In **Kids** mode you can also put the controller down: the car steers, brakes and accelerates around the lap by itself. Input still works and is blended with the auto-steer.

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

The game is a static site. Solo modes need **no API keys or backend**. Accounts, the Track Time leaderboard and online races use **Firebase** and are optional: without the Firebase values, the online pages show “Not available right now” and the rest of the game works as before.

To turn on the online features, follow the full step-by-step guide in [FIREBASE_SETUP.md](FIREBASE_SETUP.md), then copy `.env.example` to `.env` and fill in the five Firebase web-app values. `.env` is ignored by git.

| Variable | Default | Use |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | – | Firebase web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | – | Firebase Auth domain |
| `VITE_FIREBASE_DATABASE_URL` | – | Firebase Realtime Database URL |
| `VITE_FIREBASE_PROJECT_ID` | – | Firebase project ID |
| `VITE_FIREBASE_APP_ID` | – | Firebase web app ID |
| `VITE_APP_NAME` | `Super Formula` | App name shown in local builds |
| `VITE_APP_VERSION` | `1.0.0` | App version |
| `VITE_APP_ENV` | `local` | Environment label |

The Firebase values are read at **build time**. After you add them, run `npm run build` and publish again. Do not paste the values in chat or commit `.env`. The database rules are in [`firebase/database.rules.json`](firebase/database.rules.json).

The Track Time leaderboard stores only each player's fastest clean lap per circuit. Online race results are not added to it. The email verification link opens the game directly, and the game verifies the email with Firebase. The “Check your email” screen shows a 10-minute countdown. A verified email can always log in.

Saved data (settings, voice, driver pace, driving assists, personal best laps, championship) stays in your browser under the local storage key `superformula.save.v1`. Use **Settings → Reset saved data** to clear it. A pending email-verification timer uses `superformula.verify.v1`, and Firebase keeps the login session in local storage. No cookies or analytics are used.

## 2026 season note

The 24-round calendar follows the 2026 schedule as announced by the FIA and Formula 1. Real-world changes are not reflected: the April Bahrain and Saudi Arabian rounds were cancelled, and Bahrain was later moved to Sepang. Circuit names, layouts and dates in the game are for fun and may differ from the final real calendar.

## Legal

Super Formula is a free, fan-made game. It is not affiliated with, endorsed by or connected to Formula 1, the FIA, the Super Formula championship or any team. Team and driver names are used only to identify the cars in the game. No official logos are included. Read the full notice in the game under **Legal & Privacy**, or in [LEGAL.md](LEGAL.md). For data requests, questions or rights-holder requests, open an issue at https://github.com/VelJustPlay/super-formula/issues.

## Project layout

```
index.html            page shell and loading screen
LEGAL.md              legal, privacy and data notice (mirrors the in-game page)
src/main.ts           boot and loading
src/data/             teams, 24 rounds, circuit geometry
src/core/             save storage, formatting, rng
src/game/             track, engine, renderer, rules, tyres, qualifying, championship
src/net/              Firebase client, auth, Track Time leaderboard, online rooms
src/ui/               pages, HUD, overlays, legal, input, audio
src/styles/           design tokens and per-screen styles
firebase/database.rules.json   Realtime Database rules for Firebase
FIREBASE_SETUP.md     step-by-step Firebase guide
tests/                unit tests (Vitest)
docs/                 built static site for GitHub Pages
```
