import type { TrackDef } from '../data/tracks';
import { DRIVERS, DRIVER_MAP, TEAM_MAP } from '../data/teams';
import { TYRES, type Compound } from '../game/tyres';
import { RULES } from '../game/rules';
import type { Difficulty, Settings, ChampionshipState } from '../core/storage';
import type { QualiRow, SessionResult } from '../game/types';
import { computeDriverStandings } from '../game/championship';
import { formatLapTime, escapeHtml, formatClock, flagBadge } from '../core/format';
import { icon, type IconName } from './icons';
import { DIFFICULTY_META, TYRE_OPTIONS as TYRE_PICKER } from './setupModel';

export interface PreRaceArgs {
  track: TrackDef;
  sessionLabel: string;
  grid: string[];
  gridTimes?: Record<string, number | null>;
  playerDriverId: string;
  weather: 'dry' | 'wet';
  laps: number;
  sprint: boolean;
  mandatoryPit: boolean;
  startTyre: Compound;
  strictness: keyof typeof RULES;
  difficulty: Difficulty;
  context: 'standalone' | 'championship';
  gridSource: 'simulated qualifying' | 'live qualifying';
}

export function preRaceMarkup(a: PreRaceArgs): string {
  const playerIdx = Math.max(0, a.grid.indexOf(a.playerDriverId));
  const driver = DRIVER_MAP[a.playerDriverId] ?? DRIVERS[0];
  const team = TEAM_MAP[driver.teamId];
  const rules = RULES[a.strictness];
  const pairs: string[] = [];
  for (let i = 0; i < a.grid.length; i += 2) {
    const cell = (idx: number): string => {
      const id = a.grid[idx];
      if (!id) return '<div class="grid-slot is-empty"></div>';
      const d = DRIVER_MAP[id];
      if (!d) return '<div class="grid-slot is-empty"></div>';
      const t = TEAM_MAP[d.teamId];
      const time = a.gridTimes?.[id];
      const isPlayer = id === a.playerDriverId;
      return `
        <div class="grid-slot${isPlayer ? ' is-player' : ''}${idx % 2 === 1 ? ' is-right' : ''}" style="--team:${t.color};--team2:${t.color2}">
          <span class="gs-pos">${idx + 1}</span>
          <i class="gs-bar"></i>
          <span class="gs-code">${d.code}</span>
          <span class="gs-name">${escapeHtml(d.lastName)}${isPlayer ? '<em>YOU</em>' : ''}</span>
          <span class="gs-meta">${escapeHtml(t.code)}</span>
          <span class="gs-time">${time != null ? formatLapTime(time) : ''}</span>
        </div>`;
    };
    pairs.push(`<div class="grid-pair">${cell(i)}${cell(i + 1)}</div>`);
  }
  const tyreBtns = TYRE_PICKER[a.weather].map((o) => {
    const info = TYRES[o.id];
    const sel = o.id === a.startTyre;
    return `<button class="tyre-pick${sel ? ' is-selected' : ''}" type="button" data-action="pick-start-tyre" data-tyre="${o.id}" aria-pressed="${sel}" title="${info.name} — ${o.tag}">
      <b style="color:${info.color};border-color:${info.color}">${o.id}</b><span>${o.name}</span>
    </button>`;
  }).join('');
  const rulesNote = a.mandatoryPit
    ? 'Two-compound rule: you must use two different dry compounds. Request a pit stop with <kbd>P</kbd> before entering the pit lane.'
    : a.sprint
      ? 'Sprint rules: no mandatory pit stop and reduced points for the top eight.'
      : a.weather === 'wet'
        ? 'Wet race: no two-compound rule. Visibility is low and grip is limited — smooth inputs win.'
        : 'No mandatory pit stop in this sprint-length race, but tyres still wear.';
  return `
    <div class="overlay-card grid-overlay" role="dialog" aria-modal="true" aria-label="Starting grid">
      <header class="overlay-head">
        <div>
          <span class="eyebrow">ROUND ${String(a.track.round).padStart(2, '0')} · ${escapeHtml(a.track.date)} 2026 · ${escapeHtml(a.sessionLabel)}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)}</h2>
          <p>${escapeHtml(a.track.circuitName)} · Starting grid set by ${a.gridSource}</p>
        </div>
        <span class="overlay-round-badge">${escapeHtml(a.track.countryCode)}<small>R${String(a.track.round).padStart(2, '0')}</small></span>
      </header>
      <div class="grid-overlay-body">
        <section class="grid-list" aria-label="Starting grid">
          <div class="grid-list-head"><h3>STARTING GRID</h3><span>${a.laps} LAPS · ${a.weather === 'wet' ? 'WET' : 'DRY'} · ${rules.label.toUpperCase()} FIA</span></div>
          <div class="grid-rows">${pairs.join('')}</div>
        </section>
        <aside class="pre-race-side">
          <div class="your-seat-card" style="--team:${team.color};--team2:${team.color2}">
            <canvas class="car-preview-canvas" id="grid-car-preview" data-preview-driver="${driver.id}" aria-label="${escapeHtml(driver.name)}'s car"></canvas>
            <div class="your-seat-info">
              <span class="eyebrow">YOUR SEAT</span>
              <b>${flagBadge(driver.flag)} ${escapeHtml(driver.name)}</b>
              <span>${escapeHtml(team.shortName)} · #${driver.number}</span>
            </div>
            <div class="your-grid-pos"><span>GRID</span><b>P${playerIdx + 1}</b></div>
          </div>
          <div class="pre-race-block">
            <div class="option-label">STARTING TYRE</div>
            <div class="tyre-picks" id="start-tyre-picks">${tyreBtns}</div>
          </div>
          <div class="pre-race-block race-brief">
            <div class="option-label">RACE BRIEFING</div>
            <ul class="brief-list">
              <li>${icon('flag')}<span>Five red lights, then lights out. Moving before lights out is a jump start under ${rules.label} FIA rules.</span></li>
              <li>${icon('bolt')}<span>2026 Overtake Mode: get within 1.0 s of the car ahead at the detection line, then hold <kbd>E</kbd> in the zone. Straight Mode is automatic.</span></li>
              <li>${icon('tire')}<span>${rulesNote}</span></li>
              <li>${icon('steer')}<span><b>Drive:</b> <kbd>W</kbd>/<kbd>↑</kbd> throttle · <kbd>S</kbd>/<kbd>↓</kbd> brake · <kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> steer · touch controls on mobile.</span></li>
            </ul>
          </div>
          <div class="overlay-actions">
            <button class="btn btn-primary btn-lg btn-block" type="button" data-action="start-race">${icon('play')}START RACE</button>
            <button class="btn btn-ghost btn-block" type="button" data-action="back-to-setup">BACK TO SETUP</button>
          </div>
        </aside>
      </div>
    </div>`;
}

export interface QualiIntroArgs {
  track: TrackDef;
  segment: 0 | 1 | 2;
  duration: number;
  cars: number;
  cutLine: number | null;
  playerDriverId: string;
  weather: 'dry' | 'wet';
  strictness: keyof typeof RULES;
}

export function qualiIntroMarkup(a: QualiIntroArgs): string {
  const driver = DRIVER_MAP[a.playerDriverId] ?? DRIVERS[0];
  const team = TEAM_MAP[driver.teamId];
  const rules = RULES[a.strictness];
  const qn = a.segment + 1;
  const advance = a.cutLine == null ? 'POLE SHOOTOUT' : `TOP ${a.cutLine} ADVANCE`;
  return `
    <div class="overlay-card intro-overlay quali-intro" role="dialog" aria-modal="true" aria-label="Qualifying Q${qn}">
      <div class="intro-flag-strip" aria-hidden="true"><i></i><i></i><i></i></div>
      <header class="overlay-head">
        <div>
          <span class="eyebrow">ROUND ${String(a.track.round).padStart(2, '0')} · QUALIFYING · Q${qn}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)}</h2>
          <p>${escapeHtml(a.track.circuitName)} · Q${qn} shootout</p>
        </div>
        <span class="overlay-round-badge">Q${qn}<small>${formatClock(a.duration)}</small></span>
      </header>
      <div class="intro-stats">
        <div><span>CARS ON TRACK</span><b>${a.cars}</b></div>
        <div><span>SESSION TIME</span><b>${formatClock(a.duration)}</b></div>
        <div><span>OBJECTIVE</span><b>${advance}</b></div>
        <div><span>TRACK GRIP</span><b>${a.weather === 'wet' ? 'WET · LOW' : 'DRY · HIGH'}</b></div>
      </div>
      <div class="intro-body">
        <div class="intro-brief">
          <h3>HOW Q${qn} WORKS</h3>
          <ul class="brief-list">
            <li>${icon('clock')}<span>Set your fastest single lap before the clock reaches zero. Your fastest valid lap decides your position.</span></li>
            <li>${icon('warning')}<span>Track limits are live: put all four wheels beyond the white line${rules.qualiCuts > 1 ? ' twice' : ''} in a lap and that lap is deleted.</span></li>
            <li>${icon('bolt')}<span>In qualifying, Overtake Mode is enabled all around the lap. Hold <kbd>E</kbd> on the straights to use the electrical boost.</span></li>
            <li>${icon('grid')}<span>You join the session on the start line. Rivals are ghost cars running simulated laps, and their times appear live on the timing tower.</span></li>
          </ul>
        </div>
        <div class="intro-driver-card" style="--team:${team.color};--team2:${team.color2}">
          <span class="eyebrow">YOUR CAR</span>
          <div class="intro-driver-row"><span class="intro-helmet" style="background:linear-gradient(135deg, ${driver.helmet[0]} 0 42%, ${driver.helmet[1]} 42% 68%, ${driver.helmet[2]} 68% 100%)"></span><div><b>${flagBadge(driver.flag)} ${escapeHtml(driver.name)}</b><span>${escapeHtml(team.name)} · #${driver.number}</span></div></div>
          <p>You start on the line when the session goes green. Press <kbd>Esc</kbd> to pause or restart the segment.</p>
        </div>
      </div>
      <div class="overlay-actions overlay-actions-row">
        <button class="btn btn-ghost" type="button" data-action="back-to-setup">${icon('chevronLeft')}EXIT</button>
        <button class="btn btn-primary btn-lg" type="button" data-action="start-quali">${icon('play')}START QUALIFYING Q${qn}</button>
      </div>
    </div>`;
}

function qualiTable(rows: QualiRow[], playerId: string, cutLine: number | null): string {
  const body: string[] = [];
  rows.forEach((r) => {
    const d = DRIVER_MAP[r.driverId];
    if (!d) return;
    const t = TEAM_MAP[r.teamId || d.teamId];
    const isPlayer = r.driverId === playerId;
    const isCut = cutLine != null && r.position === cutLine;
    const gap = r.gap != null ? `+${r.gap.toFixed(3)}` : r.bestLap != null && r.position === 1 ? 'POLE' : '—';
    body.push(`
      <div class="qt-row${isPlayer ? ' is-player' : ''}${cutLine != null && r.position > cutLine ? ' is-out' : ''}${isCut ? ' is-cut' : ''}" style="--team:${t.color}">
        <span class="qt-pos">${r.position}</span>
        <i class="qt-bar"></i>
        <span class="qt-code">${d.code}</span>
        <span class="qt-name">${escapeHtml(d.name)}${isPlayer ? '<em>YOU</em>' : ''}</span>
        <span class="qt-team">${escapeHtml(t.shortName)}</span>
        <span class="qt-time">${formatLapTime(r.bestLap)}</span>
        <span class="qt-gap">${gap}</span>
      </div>`);
  });
  return `<div class="quali-table">${body.join('')}</div>`;
}

export interface QualiResultArgs {
  track: TrackDef;
  segment: 0 | 1 | 2;
  rows: QualiRow[];
  playerDriverId: string;
  playerPosition: number;
  cutLine: number | null;
  playerAdvanced: boolean;
  final: boolean;
  nextLabel: string;
  context: 'standalone' | 'championship';
}

export function qualiResultMarkup(a: QualiResultArgs): string {
  const driver = DRIVER_MAP[a.playerDriverId] ?? DRIVERS[0];
  const team = TEAM_MAP[driver.teamId];
  const qn = a.segment + 1;
  let title: string;
  let kicker: string;
  let tone: 'good' | 'bad' | 'neutral';
  if (a.final) {
    title = a.playerPosition === 1 ? 'POLE POSITION!' : `YOU QUALIFY P${a.playerPosition}`;
    kicker = 'QUALIFYING COMPLETE · STARTING GRID SET';
    tone = a.playerPosition <= 3 ? 'good' : 'neutral';
  } else if (a.playerAdvanced) {
    title = `THROUGH TO Q${qn + 1}`;
    kicker = `Q${qn} COMPLETE · YOU QUALIFIED P${a.playerPosition}`;
    tone = 'good';
  } else {
    title = `ELIMINATED IN Q${qn}`;
    kicker = `Q${qn} COMPLETE · YOU QUALIFIED P${a.playerPosition}`;
    tone = 'bad';
  }
  const sub = a.final
    ? 'The full grid is locked. Check your starting slot, pick a tyre and get ready for the race.'
    : a.playerAdvanced
      ? `You were one of the top ${a.cutLine} drivers. The times are reset for the next segment — go even faster.`
      : `You finished outside the top ${a.cutLine}. The rest of qualifying was simulated and your grid slot is set.`;
  return `
    <div class="overlay-card quali-result-overlay" role="dialog" aria-modal="true" aria-label="Qualifying results">
      <header class="overlay-head">
        <div>
          <span class="eyebrow">${kicker} · ROUND ${String(a.track.round).padStart(2, '0')}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)}</h2>
          <p>${escapeHtml(a.track.circuitName)} · ${escapeHtml(a.track.date)} 2026</p>
        </div>
        <span class="overlay-round-badge">Q${qn}<small>RESULT</small></span>
      </header>
      <div class="quali-result-body">
        <div class="quali-result-banner tone-${tone}" style="--team:${team.color};--team2:${team.color2}">
          <div class="qrb-pos"><span>${flagBadge(driver.flag)} ${escapeHtml(driver.lastName).toUpperCase()}</span><b>P${a.playerPosition}</b></div>
          <div class="qrb-copy"><span class="eyebrow">${kicker}</span><h3>${title}</h3><p>${sub}</p></div>
        </div>
        <div class="quali-result-table">
          <div class="qt-head"><span>POS</span><span></span><span>DRIVER</span><span>TEAM</span><span>BEST LAP</span><span>GAP</span></div>
          ${qualiTable(a.rows, a.playerDriverId, a.cutLine)}
        </div>
      </div>
      <div class="overlay-actions overlay-actions-row">
        <button class="btn btn-ghost" type="button" data-action="quali-restart">${icon('restart')}RESTART Q${qn}</button>
        <button class="btn btn-primary btn-lg" type="button" data-action="quali-continue">${escapeHtml(a.nextLabel)}${icon('chevronRight')}</button>
      </div>
    </div>`;
}

export interface PauseArgs {
  track: TrackDef;
  mode: 'race' | 'quali';
  sessionLabel: string;
  position: number;
  lap: number;
  lapsTotal: number;
  remainingTime: number;
  phase: string;
  settings: Settings;
  context: 'standalone' | 'championship';
}

export function pauseMarkup(a: PauseArgs): string {
  const sw = (on: boolean, label: string, desc: string, action: string, extra = ''): string => `
    <button class="switch-row${on ? ' is-on' : ''}" type="button" data-action="${action}" ${extra} aria-pressed="${on}">
      <span><b>${label}</b><small>${desc}</small></span>
      <i class="switch"><em></em></i>
    </button>`;
  const info = a.mode === 'quali'
    ? `Q${(a.sessionLabel.match(/Q(\d)/)?.[1] ?? '1')} · ${formatClock(Math.ceil(a.remainingTime))} remaining`
    : `Lap ${a.lap}/${a.lapsTotal} · P${a.position}`;
  const diff = DIFFICULTY_META.find((d) => d.id === a.settings.difficulty);
  return `
    <div class="overlay-card pause-overlay" role="dialog" aria-modal="true" aria-label="Paused">
      <header class="overlay-head">
        <div>
          <span class="eyebrow">SESSION PAUSED · ${escapeHtml(a.track.countryCode)} · ${escapeHtml(info)}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)}</h2>
          <p>${escapeHtml(a.sessionLabel)} · ${a.context === 'championship' ? '2026 Championship' : 'Single race'}</p>
        </div>
        <span class="overlay-round-badge">${icon('pause')}<small>PAUSED</small></span>
      </header>
      <div class="pause-body">
        <div class="pause-col">
          <div class="option-label">QUICK SETTINGS</div>
          ${sw(a.settings.sound, 'Sound', 'Engine, tyres and race control', 'pause-toggle-sound')}
          ${sw(a.settings.racingLine, 'Racing line aid', 'Show the braking line on track', 'pause-toggle-line')}
          <div class="pause-camera">
            <span class="pause-camera-label"><b>Camera</b><small>Chase follows your car · North is fixed</small></span>
            <div class="seg-control">
              <button class="${a.settings.camera === 'chase' ? 'is-selected' : ''}" type="button" data-action="pause-set-camera" data-mode="chase">CHASE</button>
              <button class="${a.settings.camera === 'north' ? 'is-selected' : ''}" type="button" data-action="pause-set-camera" data-mode="north">NORTH</button>
            </div>
          </div>
          <div class="pause-rules">
            <div class="option-label">RACE CONTROL</div>
            <p>${icon('flag')}<span><b>FIA strictness:</b> ${RULES[a.settings.strictness].label} — ${escapeHtml(RULES[a.settings.strictness].tag)}. Locked once a session has started.</span></p>
            <div class="pause-diff">
              <div class="option-label">DIFFICULTY <em>· change it at any time</em></div>
              <div class="diff-picks">
                ${DIFFICULTY_META.map((d) => `<button class="diff-pick${a.settings.difficulty === d.id ? ' is-selected' : ''}" type="button" data-action="pause-difficulty" data-value="${d.id}" aria-pressed="${a.settings.difficulty === d.id}"><b>${d.label}</b><small>${escapeHtml(d.sub)}</small></button>`).join('')}
              </div>
              <p class="diff-explain">${escapeHtml(diff?.desc ?? '')}</p>
            </div>
          </div>
        </div>
        <div class="pause-col">
          <div class="option-label">CONTROLS</div>
          <div class="controls-table">
            <div><kbd>W</kbd><kbd>↑</kbd><span>Throttle</span></div>
            <div><kbd>S</kbd><kbd>↓</kbd><span>Brake</span></div>
            <div><kbd>A</kbd><kbd>D</kbd><kbd>←</kbd><kbd>→</kbd><span>Steer</span></div>
            <div><kbd>E</kbd><kbd>Shift</kbd><span>Overtake Mode / ERS boost</span></div>
            <div><kbd>P</kbd><span>Request or cancel a pit stop</span></div>
            <div><kbd>T</kbd><span>Cycle next tyre compound</span></div>
            <div><kbd>C</kbd><span>Switch camera (Chase / North)</span></div>
            <div><kbd>Esc</kbd><span>Pause / resume</span></div>
          </div>
          <p class="pause-touch-note">${icon('info')} On a phone or tablet, use the on-screen steering, pedals, OVERTAKE, PIT and TYRES buttons. A connected gamepad also works.</p>
        </div>
      </div>
      <div class="overlay-actions pause-actions">
        <button class="btn btn-ghost btn-danger-ghost" type="button" data-action="quit-menu">${icon('home')}QUIT TO MENU</button>
        <button class="btn btn-ghost" type="button" data-action="quit-setup">${icon('sliders')}QUIT TO SETUP</button>
        <button class="btn btn-ghost" type="button" data-action="restart-session">${icon('restart')}RESTART</button>
        <button class="btn btn-primary btn-lg" type="button" data-action="resume">${icon('play')}RESUME</button>
      </div>
    </div>`;
}

export interface ResultsArgs {
  result: SessionResult;
  track: TrackDef;
  context: 'standalone' | 'championship';
  championship?: ChampionshipState | null;
}

export function raceResultsMarkup(a: ResultsArgs): string {
  const r = a.result;
  const playerRow = r.classification.find((c) => c.driverId === r.playerDriverId);
  const driver = DRIVER_MAP[r.playerDriverId] ?? DRIVERS[0];
  const team = TEAM_MAP[driver.teamId];
  const pos = playerRow?.position ?? r.playerPosition;
  const dsq = playerRow?.status === 'dsq' || r.dsq;
  const podium = r.classification.slice(0, 3);
  const posLabel = dsq ? 'DISQUALIFIED' : pos === 1 ? 'WINNER' : pos <= 3 ? 'ON THE PODIUM' : pos <= 10 ? 'POINTS FINISH' : 'RACE COMPLETE';
  const points = playerRow?.points ?? r.playerPoints;
  const heroCopy = dsq
    ? (playerRow?.note || 'You did not meet the two-compound tyre rule.')
    : pos === 1
      ? 'Lights out, clean start, and you took the chequered flag. Maximum points!'
      : pos <= 3
        ? 'A brilliant drive. You will stand on the podium tonight.'
        : points > 0
          ? 'You kept it clean and brought home valuable championship points.'
          : 'A tough one. Study the data, adjust your setup and come back stronger.';
  const rows = r.classification.map((c) => {
    const d = DRIVER_MAP[c.driverId];
    if (!d) return '';
    const t = TEAM_MAP[d.teamId];
    const isPlayer = c.driverId === r.playerDriverId;
    const fastest = r.fastestLap?.driverId === c.driverId;
    const gap = c.status === 'dsq' ? 'DSQ' : c.gap === 'WINNER' ? 'WINNER' : c.gap;
    const pen = c.penalties > 0 ? `+${c.penalties}s` : '—';
    return `
      <div class="res-row${isPlayer ? ' is-player' : ''}${c.status === 'dsq' ? ' is-dsq' : ''}" style="--team:${t.color}" title="${escapeHtml(c.note ?? `${d.name} — ${t.name}`)}">
        <span class="res-pos">${c.position}</span>
        <i class="res-bar"></i>
        <span class="res-driver"><b>${escapeHtml(d.name)}${isPlayer ? '<em>YOU</em>' : ''}</b><small>${escapeHtml(t.shortName)} · #${d.number}</small></span>
        <span class="res-gap">${gap}</span>
        <span class="res-best">${formatLapTime(c.bestLap)}${fastest ? '<i class="fl-dot" title="Fastest lap">FL</i>' : ''}</span>
        <span class="res-stops">${c.stops}</span>
        <span class="res-pen">${pen}</span>
        <b class="res-pts">${c.points > 0 ? c.points : '—'}</b>
      </div>`;
  }).join('');

  const podiumHtml = podium.map((c, i) => {
    const d = DRIVER_MAP[c.driverId];
    const t = d ? TEAM_MAP[d.teamId] : null;
    if (!d || !t) return '';
    const isPlayer = c.driverId === r.playerDriverId;
    return `
      <div class="podium-card p${i + 1}${isPlayer ? ' is-player' : ''}" style="--team:${t.color}">
        <span class="pod-place">P${c.position}</span>
        <span class="pod-medal">${i === 0 ? '🏆' : i === 1 ? '🥈' : '🥉'}</span>
        <i class="pod-bar"></i>
        <b class="pod-name">${flagBadge(d.flag)} ${escapeHtml(d.lastName)}${isPlayer ? '<em>YOU</em>' : ''}</b>
        <span class="pod-team">${escapeHtml(t.shortName)}</span>
        <span class="pod-gap">${escapeHtml(c.gap)}</span>
        <span class="pod-pts">${c.points} PTS</span>
      </div>`;
  }).join('');

  let champHtml = '';
  if (a.context === 'championship' && a.championship) {
    const standings = computeDriverStandings(a.championship.results);
    const playerIdx = standings.findIndex((s) => s.id === r.playerDriverId);
    const show = standings.slice(0, 5);
    if (playerIdx >= 5) show.push(standings[playerIdx]);
    const complete = a.championship.roundIndex >= 24;
    champHtml = `
      <div class="results-champ">
        <div class="rc-head">
          <div><span class="eyebrow">CHAMPIONSHIP AFTER ROUND ${a.championship.roundIndex}</span><h3>${complete ? 'SEASON COMPLETE' : 'DRIVERS’ STANDINGS'}</h3></div>
          <span class="hint">${playerIdx + 1 <= 5 ? `You are P${playerIdx + 1} in the championship` : `You are P${playerIdx + 1} in the championship`}</span>
        </div>
        <div class="rc-list">
          ${show.map((s) => {
            const idx = standings.findIndex((x) => x.id === s.id);
            return `<div class="rc-row${s.id === r.playerDriverId ? ' is-player' : ''}"><span>${idx + 1}</span><i style="background:${s.color}"></i><b>${escapeHtml(s.name)}</b><em>${s.points} PTS</em></div>`;
          }).join('')}
        </div>
      </div>`;
  }

  let actions: string;
  if (a.context === 'championship') {
    const complete = (a.championship?.roundIndex ?? 24) >= 24;
    actions = complete
      ? `<button class="btn btn-ghost" type="button" data-action="quit-menu">${icon('home')}MAIN MENU</button>
         <button class="btn btn-primary btn-lg" type="button" data-action="season-hub">${icon('trophy')}SEASON FINALE${icon('chevronRight')}</button>`
      : `<button class="btn btn-ghost" type="button" data-action="quit-menu">${icon('home')}MAIN MENU</button>
         <button class="btn btn-ghost" type="button" data-action="season-hub">${icon('calendar')}SEASON HUB</button>
         <button class="btn btn-primary btn-lg" type="button" data-action="next-round">NEXT ROUND${icon('chevronRight')}</button>`;
  } else {
    actions = `<button class="btn btn-ghost" type="button" data-action="quit-menu">${icon('home')}MAIN MENU</button>
      <button class="btn btn-ghost" type="button" data-action="back-to-setup">${icon('sliders')}CHANGE SETUP</button>
      <button class="btn btn-primary btn-lg" type="button" data-action="race-again">${icon('restart')}RACE AGAIN</button>`;
  }

  return `
    <div class="overlay-card results-overlay" role="dialog" aria-modal="true" aria-label="Race results">
      <header class="overlay-head results-head">
        <div>
          <span class="eyebrow">ROUND ${String(a.track.round).padStart(2, '0')} · ${escapeHtml(r.sessionLabel)} · ${r.laps} LAPS · ${r.weather === 'wet' ? 'WET' : 'DRY'}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)} ${r.weather === 'wet' ? '<small class="weather-inline">RAIN RACE</small>' : ''}</h2>
          <p>${escapeHtml(a.track.circuitName)} · Final classification · ${a.context === 'championship' ? '2026 Championship round' : 'Single race'}</p>
        </div>
        <span class="overlay-round-badge">${icon('flag')}<small>${r.isSprint ? 'SPRINT' : 'CHEQUERED'}</small></span>
      </header>

      <div class="results-hero" style="--team:${team.color};--team2:${team.color2}">
        <div class="res-hero-pos${dsq ? ' is-dsq' : ''}">
          <span class="eyebrow">${flagBadge(driver.flag)} ${escapeHtml(driver.name)} · ${escapeHtml(team.shortName)}</span>
          <b>${dsq ? 'DSQ' : `P${pos}`}</b>
          <em>${posLabel}</em>
        </div>
        <div class="res-hero-copy">
          <span class="eyebrow">${icon('trophy')} ${r.sessionLabel} RESULT</span>
          <h3>${dsq ? 'No classification' : points > 0 ? `+${points} points` : 'No points today'}</h3>
          <p>${escapeHtml(heroCopy)}</p>
          <div class="res-hero-chips">
            <span>Best lap <b>${formatLapTime(playerRow?.bestLap)}</b></span>
            <span>Stops <b>${playerRow?.stops ?? 0}</b></span>
            <span>Race time <b>${formatClock(Math.floor(r.raceTime))}</b></span>
            ${r.fastestLap ? `<span class="fl-chip">Fastest lap <b>${escapeHtml(DRIVER_MAP[r.fastestLap.driverId]?.lastName ?? '')} ${formatLapTime(r.fastestLap.time)}</b></span>` : ''}
          </div>
        </div>
        <div class="res-podium">
          <span class="eyebrow">PODIUM</span>
          <div class="podium-cards">${podiumHtml}</div>
        </div>
      </div>

      <div class="results-body">
        <section class="results-table-card">
          <div class="res-head-row"><span>POS</span><span>DRIVER</span><span>TIME / GAP</span><span>BEST LAP</span><span>STOPS</span><span>PEN</span><span>PTS</span></div>
          <div class="results-rows">${rows}</div>
        </section>
        ${champHtml}
      </div>

      <div class="overlay-actions results-actions">${actions}</div>
    </div>`;
}

export function settingsMarkup(settings: Settings, savedBestCount: number, championshipActive: boolean): string {
  const sw = (on: boolean, label: string, desc: string, action: string): string => `
    <button class="switch-row${on ? ' is-on' : ''}" type="button" data-action="${action}" aria-pressed="${on}">
      <span><b>${label}</b><small>${desc}</small></span>
      <i class="switch"><em></em></i>
    </button>`;
  const strictness = (['relaxed', 'standard', 'strict', 'zero'] as const).map((id) => {
    const r = RULES[id];
    return `<button class="strict-pick${settings.strictness === id ? ' is-selected' : ''}" type="button" data-action="settings-strictness" data-value="${id}" aria-pressed="${settings.strictness === id}"><b>${r.label}</b><small>${escapeHtml(r.tag)}</small></button>`;
  }).join('');
  const difficulty = DIFFICULTY_META.map((d) => `
    <button class="diff-pick${settings.difficulty === d.id ? ' is-selected' : ''}" type="button" data-action="settings-difficulty" data-value="${d.id}" aria-pressed="${settings.difficulty === d.id}"><b>${d.label}</b><small>${escapeHtml(d.sub)}</small></button>`).join('');
  return `
    <div class="overlay-card settings-overlay" role="dialog" aria-modal="true" aria-label="Settings">
      <header class="overlay-head">
        <div>
          <span class="eyebrow">SETTINGS · SAVED ON THIS DEVICE</span>
          <h2>${icon('settings')} RACE PREFERENCES</h2>
          <p>Defaults for new sessions, plus audio, camera and driving assists.</p>
        </div>
        <button class="overlay-close icon-btn" type="button" data-action="close-settings" aria-label="Close settings">${icon('close')}</button>
      </header>
      <div class="settings-body">
        <div class="settings-col">
          <div class="option-label">AUDIO &amp; ASSISTS</div>
          ${sw(settings.sound, 'Sound', 'Procedural engine, tyre, ERS and race control audio', 'settings-sound')}
          ${sw(settings.racingLine, 'Racing line aid', 'Show the dynamic braking and apex line on the track', 'settings-racing-line')}
          <div class="pause-camera">
            <span class="pause-camera-label"><b>Camera</b><small>Chase follows your car; North keeps the map upright</small></span>
            <div class="seg-control">
              <button class="${settings.camera === 'chase' ? 'is-selected' : ''}" type="button" data-action="settings-camera" data-value="chase">CHASE</button>
              <button class="${settings.camera === 'north' ? 'is-selected' : ''}" type="button" data-action="settings-camera" data-value="north">NORTH</button>
            </div>
          </div>
          <div class="settings-note">${icon('info')}<span>During a race, press <kbd>C</kbd> to switch camera and <kbd>Esc</kbd> to open the quick settings in the pause menu.</span></div>
        </div>
        <div class="settings-col">
          <div class="option-label">DEFAULT FIA STRICTNESS</div>
          <div class="strict-picks">${strictness}</div>
          <p class="strict-explain">${escapeHtml(RULES[settings.strictness].summary)}</p>
          <div class="option-label">DEFAULT AI DIFFICULTY</div>
          <div class="diff-picks">${difficulty}</div>
          <p class="diff-explain">${escapeHtml(DIFFICULTY_META.find((d) => d.id === settings.difficulty)?.desc ?? '')}</p>
        </div>
        <div class="settings-col settings-col-wide">
          <div class="option-label">CONTROLS</div>
          <div class="controls-table settings-controls">
            <div><kbd>W</kbd><kbd>↑</kbd><span>Throttle</span></div>
            <div><kbd>S</kbd><kbd>↓</kbd><span>Brake</span></div>
            <div><kbd>A</kbd><kbd>D</kbd><kbd>←</kbd><kbd>→</kbd><span>Steer</span></div>
            <div><kbd>E</kbd><kbd>Shift</kbd><span>Overtake Mode / ERS boost</span></div>
            <div><kbd>P</kbd><span>Request or cancel a pit stop</span></div>
            <div><kbd>T</kbd><span>Cycle next tyre compound</span></div>
            <div><kbd>C</kbd><span>Switch camera</span></div>
            <div><kbd>Esc</kbd><span>Pause / resume</span></div>
          </div>
          <p class="settings-touch-line">${icon('steer')}<span><b>Phone &amp; tablet:</b> on-screen steering, GAS, BRAKE, OVERTAKE, PIT and TYRES controls appear automatically. <b>Gamepad:</b> right trigger throttle, left trigger brake, stick steer, A overtake, X tyres, Y pit, LB/RB camera, Start pause.</span></p>
          <p class="settings-saved-line">${icon('check')}<span>${savedBestCount} personal best lap${savedBestCount === 1 ? '' : 's'} saved${championshipActive ? ' · championship in progress' : ''}. <b>Reset saved data</b> clears best laps and saves, but keeps your settings.</span> <button class="btn btn-ghost btn-sm btn-danger-ghost" type="button" data-action="settings-reset-save">RESET SAVED DATA</button></p>
        </div>
      </div>
      <div class="overlay-actions">
        <button class="btn btn-primary btn-lg" type="button" data-action="close-settings">${icon('check')}DONE</button>
      </div>
    </div>`;
}

export function confettiMarkup(count = 90): string {
  const colors = ['#ff2d3f', '#ffcf4a', '#2ee6a6', '#4ee1ff', '#ff4fa3', '#ffffff', '#c266ff'];
  const pieces: string[] = [];
  for (let i = 0; i < count; i++) {
    const left = (i / count) * 100 + (Math.sin(i * 12.9898) * 2.2);
    const delay = (i % 13) * 0.11 + (i % 5) * 0.05;
    const dur = 2.4 + ((i * 7) % 10) * 0.13;
    const rot = ((i * 53) % 720) - 360;
    const drift = ((i * 29) % 200) - 100;
    const w = 5 + (i % 4) * 1.6;
    const h = 9 + (i % 3) * 3.5;
    pieces.push(`<i class="confetti-piece" style="left:${Math.max(2, Math.min(98, left)).toFixed(2)}%;--delay:${delay.toFixed(2)}s;--dur:${dur.toFixed(2)}s;--rot:${rot}deg;--drift:${drift}px;--c:${colors[i % colors.length]};width:${w}px;height:${h}px"></i>`);
  }
  return `<div class="confetti-layer" aria-hidden="true">${pieces.join('')}</div>`;
}

const ICON_CACHE: Partial<Record<string, string>> = {};
export function actionIcon(name: IconName): string {
  if (!ICON_CACHE[name]) ICON_CACHE[name] = icon(name);
  return ICON_CACHE[name];
}
