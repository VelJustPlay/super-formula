import type { TrackDef } from '../data/tracks';
import { DRIVERS, TEAM_MAP, type Team } from '../data/teams';
import { customTeam, resolveDriver, resolveTeam, type CarCustomization } from '../game/customization';
import { TYRES, type Compound } from '../game/tyres';
import { RULES } from '../game/rules';
import type { Pace, Assists, Incidents, Settings, ChampionshipState } from '../core/storage';
import type { QualiRow, SessionResult } from '../game/types';
import { computeDriverStandings } from '../game/championship';

function drv(id: string, customCar?: CarCustomization) {
  return resolveDriver(id, customCar) ?? DRIVERS[0];
}
function teamOf(id: string, customCar?: CarCustomization): Team {
  return resolveTeam(id, customCar) ?? customTeam(customCar) ?? TEAM_MAP[id] ?? TEAM_MAP.mercedes;
}
function teamForDriver(driverId: string, teamId: string | undefined, customCar?: CarCustomization): Team {
  return resolveTeam(teamId || drv(driverId, customCar).teamId, customCar) ?? customTeam(customCar) ?? TEAM_MAP.mercedes;
}
import { formatLapTime, escapeHtml, formatClock, flagBadge } from '../core/format';
import { icon, type IconName } from './icons';
import { PACE_META, ASSIST_META, INCIDENT_META, TYRE_OPTIONS as TYRE_PICKER } from './setupModel';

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
  pace: Pace;
  assists: Assists;
  incidents?: Incidents;
  context: 'standalone' | 'championship';
  customCar?: CarCustomization;
  gridSource: 'simulated qualifying' | 'live qualifying';
  /** Track Time free driving: no lap limit, soft tyres only, no weather or tyre wear. */
  freeDrive?: boolean;
}

export function preRaceMarkup(a: PreRaceArgs): string {
  const playerIdx = Math.max(0, a.grid.indexOf(a.playerDriverId));
  const driver = drv(a.playerDriverId, a.customCar);
  const team = teamOf(driver.teamId, a.customCar);
  const rules = RULES[a.strictness];
  const pace = PACE_META.find((d) => d.id === a.pace)?.label ?? '';
  const assists = ASSIST_META.find((d) => d.id === a.assists)?.label ?? '';
  const incidents = INCIDENT_META.find((d) => d.id === a.incidents)?.label ?? '';
  const pairs: string[] = [];
  for (let i = 0; i < a.grid.length; i += 2) {
    const cell = (idx: number): string => {
      const id = a.grid[idx];
      if (!id) return '<div class="grid-slot is-empty"></div>';
      const d = resolveDriver(id, a.customCar);
      if (!d) return '<div class="grid-slot is-empty"></div>';
      const t = teamOf(d.teamId, a.customCar);
      const time = a.gridTimes?.[id];
      const isPlayer = id === a.playerDriverId;
      return `
        <div class="grid-slot${isPlayer ? ' is-player' : ''}${idx % 2 === 1 ? ' is-right' : ''}" style="--team:${t.color};--team2:${t.color2}">
          <span class="gs-pos">${idx + 1}</span>
          <i class="gs-bar"></i>
          <span class="gs-code">${d.code}</span>
          <span class="gs-name">${escapeHtml(d.lastName)}${isPlayer ? '<em>you</em>' : ''}</span>
          <span class="gs-meta">${escapeHtml(t.code)}</span>
          <span class="gs-time">${time != null ? formatLapTime(time) : ''}</span>
        </div>`;
    };
    pairs.push(`<div class="grid-pair">${cell(i)}${cell(i + 1)}</div>`);
  }
  const tyreOptions = a.freeDrive ? [{ id: 'S' as const, name: 'Soft · no wear' }] : TYRE_PICKER[a.weather];
  const tyreBtns = tyreOptions.map((o) => {
    const info = TYRES[o.id];
    const sel = o.id === a.startTyre;
    return `<button class="tyre-pick${sel ? ' is-selected' : ''}" type="button" data-action="pick-start-tyre" data-tyre="${o.id}" aria-pressed="${sel}" title="${info.name}">
      <b style="color:${info.color};border-color:${info.color}">${o.id}</b><span>${o.name}</span>
    </button>`;
  }).join('');
  const pitNote = a.freeDrive
    ? 'Soft tyres only. They do not wear out in Track Time. Free driving: no lap limit, no cuts, no penalties and no rain.'
    : a.mandatoryPit
      ? `You must use two dry tyre compounds. Press <kbd>P</kbd> before the pit lane to come in.`
      : a.weather === 'wet'
        ? 'Wet race. No pit stop needed.'
        : 'No pit stop needed in this race, but tyres still wear.';
  const sessionInfo = `${a.freeDrive ? 'Free driving' : `${a.laps} laps`} · ${a.weather === 'wet' ? 'wet' : 'dry'} · pace ${pace.toLowerCase()} · assists ${assists.toLowerCase()}${!a.freeDrive && incidents ? ` · incidents ${incidents.toLowerCase()}` : ''}`;
  return `
    <div class="overlay-card grid-overlay" role="dialog" aria-modal="true" aria-label="Starting grid">
      <header class="overlay-head">
        <div>
          <span class="eyebrow">${a.track.isCustom ? 'Private map' : `Round ${a.track.round}`} · ${escapeHtml(a.sessionLabel)}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)}</h2>
          <p>${escapeHtml(a.track.circuitName)}</p>
        </div>
        <span class="overlay-round-badge">${escapeHtml(a.track.countryCode)}<small>${a.track.isCustom ? 'PRIVATE' : `R${String(a.track.round).padStart(2, '0')}`}</small></span>
      </header>
      <div class="grid-overlay-body">
        <section class="grid-list" aria-label="Starting grid">
          <div class="grid-list-head"><h3>Starting grid</h3><span>${sessionInfo}</span></div>
          <div class="grid-rows">${pairs.join('')}</div>
        </section>
        <aside class="pre-race-side">
          <div class="your-seat-card" style="--team:${team.color};--team2:${team.color2}">
            <canvas class="car-preview-canvas" id="grid-car-preview" data-preview-driver="${driver.id}" aria-label="${escapeHtml(driver.name)}'s car"></canvas>
            <div class="your-seat-info">
              <span class="eyebrow">Your car</span>
              <b>${flagBadge(driver.flag)} ${escapeHtml(driver.name)}</b>
              <span>${escapeHtml(team.shortName)} · #${driver.number}</span>
            </div>
            <div class="your-grid-pos"><span>Grid</span><b>P${playerIdx + 1}</b></div>
          </div>
          <div class="pre-race-block">
            <div class="option-label">${a.freeDrive ? 'Tyres' : 'Starting tyre'}</div>
            <div class="tyre-picks" id="start-tyre-picks">${tyreBtns}</div>
          </div>
          <div class="pre-race-block race-brief">
            <div class="option-label">Good to know</div>
            <ul class="brief-list">
              <li>${icon('flag')}<span>Wait for the five red lights to go out. A jump start gives a +${rules.falseStartPenalty}s penalty.</span></li>
              <li>${icon('tire')}<span>${pitNote}</span></li>
              <li>${icon('steer')}<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to drive, <kbd>E</kbd> overtake, <kbd>P</kbd> pit. On a phone, use the joystick, GAS and BRAKE.</span></li>
            </ul>
          </div>
          <div class="overlay-actions">
            <button class="btn btn-primary btn-lg btn-block" type="button" data-action="start-race">${icon('play')}${a.freeDrive ? 'Start driving' : 'Start race'}</button>
            <button class="btn btn-ghost btn-block" type="button" data-action="back-to-setup">Back to setup</button>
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
  customCar?: CarCustomization;
}

export function qualiIntroMarkup(a: QualiIntroArgs): string {
  const driver = drv(a.playerDriverId, a.customCar);
  const team = teamOf(driver.teamId, a.customCar);
  const rules = RULES[a.strictness];
  const qn = a.segment + 1;
  const advance = a.cutLine == null ? 'Pole position' : `Top ${a.cutLine} go through`;
  return `
    <div class="overlay-card intro-overlay quali-intro" role="dialog" aria-modal="true" aria-label="Qualifying Q${qn}">
      <header class="overlay-head">
        <div>
          <span class="eyebrow">${a.track.isCustom ? 'Private map' : `Round ${a.track.round}`} · Qualifying</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)}</h2>
          <p>${escapeHtml(a.track.circuitName)} · Q${qn}</p>
        </div>
        <span class="overlay-round-badge">Q${qn}<small>${formatClock(a.duration)}</small></span>
      </header>
      <div class="intro-stats">
        <div><span>Cars</span><b>${a.cars}</b></div>
        <div><span>Time</span><b>${formatClock(a.duration)}</b></div>
        <div><span>Goal</span><b>${advance}</b></div>
        <div><span>Track</span><b>${a.weather === 'wet' ? 'Wet' : 'Dry'}</b></div>
      </div>
      <div class="intro-body">
        <div class="intro-brief">
          <h3>How it works</h3>
          <ul class="brief-list">
            <li>${icon('clock')}<span>Set your fastest lap before the time runs out.</span></li>
            <li>${icon('warning')}<span>Keep all four wheels inside the white line${rules.qualiCuts > 1 ? ' twice' : ''}, or the lap is deleted.</span></li>
            <li>${icon('bolt')}<span>Hold <kbd>E</kbd> on the straights for Overtake Mode. It works anywhere in qualifying.</span></li>
          </ul>
        </div>
        <div class="intro-driver-card" style="--team:${team.color};--team2:${team.color2}">
          <span class="eyebrow">Your car</span>
          <div class="intro-driver-row"><span class="intro-helmet" style="background:${driver.helmet[0]};border-bottom:5px solid ${driver.helmet[1]};border-right:5px solid ${driver.helmet[2]}"></span><div><b>${flagBadge(driver.flag)} ${escapeHtml(driver.name)}</b><span>${escapeHtml(team.name)} · #${driver.number}</span></div></div>
          <p>Other drivers run simulated laps. Their times show on the timing tower.</p>
        </div>
      </div>
      <div class="overlay-actions overlay-actions-row">
        <button class="btn btn-ghost" type="button" data-action="back-to-setup">${icon('chevronLeft')}Exit</button>
        <button class="btn btn-primary btn-lg" type="button" data-action="start-quali">${icon('play')}Start Q${qn}</button>
      </div>
    </div>`;
}

function qualiTable(rows: QualiRow[], playerId: string, cutLine: number | null, customCar?: CarCustomization): string {
  const body: string[] = [];
  rows.forEach((r) => {
    const d = resolveDriver(r.driverId, customCar);
    if (!d) return;
    const t = teamForDriver(r.driverId, r.teamId, customCar);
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
  customCar?: CarCustomization;
}

export function qualiResultMarkup(a: QualiResultArgs): string {
  const driver = drv(a.playerDriverId, a.customCar);
  const team = teamOf(driver.teamId, a.customCar);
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
          <span class="eyebrow">${kicker} · ${a.track.isCustom ? 'PRIVATE MAP' : `ROUND ${String(a.track.round).padStart(2, '0')}`}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)}</h2>
          <p>${escapeHtml(a.track.circuitName)} · ${a.track.isCustom ? 'Private map' : `${escapeHtml(a.track.date)} 2026`}</p>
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
          ${qualiTable(a.rows, a.playerDriverId, a.cutLine, a.customCar)}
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
  /** Online races cannot be restarted alone; the button is hidden for them. */
  allowRestart?: boolean;
  /** Track Time free driving: the button ends the run and opens the lap list. */
  freeDrive?: boolean;
}

export function pauseMarkup(a: PauseArgs): string {
  const info = a.mode === 'quali'
    ? `Q${(a.sessionLabel.match(/Q(\d)/)?.[1] ?? '1')} · ${formatClock(Math.ceil(a.remainingTime))} remaining`
    : a.freeDrive
      ? 'Free driving · no time limit'
      : `Lap ${a.lap}/${a.lapsTotal} · P${a.position}`;
  const rules = RULES[a.settings.strictness];
  return `
    <div class="overlay-card pause-overlay" role="dialog" aria-modal="true" aria-label="Paused">
      <header class="overlay-head">
        <div>
          <span class="eyebrow">Paused · ${escapeHtml(info)}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)}</h2>
          <p>${escapeHtml(a.sessionLabel)} · ${a.context === 'championship' ? 'Championship' : 'Single race'}</p>
        </div>
        <span class="overlay-round-badge">${icon('pause')}<small>Paused</small></span>
      </header>
      <div class="pause-body pause-body-simple">
        <div class="pause-col">
          <div class="option-label">Driver pace <em>· how fast the other drivers go</em></div>
          <div class="diff-picks">
            ${PACE_META.map((d) => `<button class="diff-pick${a.settings.pace === d.id ? ' is-selected' : ''}" type="button" data-action="pause-pace" data-value="${d.id}" aria-pressed="${a.settings.pace === d.id}"><b>${d.label}</b><small>${escapeHtml(d.sub)}</small></button>`).join('')}
          </div>
          <p class="diff-explain">${escapeHtml(PACE_META.find((d) => d.id === a.settings.pace)?.desc ?? '')}</p>
          <div class="option-label" style="margin-top:14px">Driving assists <em>· how much the car helps you</em></div>
          <div class="diff-picks">
            ${ASSIST_META.map((d) => `<button class="diff-pick${a.settings.assists === d.id ? ' is-selected' : ''}" type="button" data-action="pause-assists" data-value="${d.id}" aria-pressed="${a.settings.assists === d.id}"><b>${d.label}</b><small>${escapeHtml(d.sub)}</small></button>`).join('')}
          </div>
          <p class="diff-explain">${escapeHtml(ASSIST_META.find((d) => d.id === a.settings.assists)?.desc ?? '')}</p>
          <div class="option-label" style="margin-top:14px">Race incidents <em>· yellow flags, crashes and DNFs</em></div>
          <div class="diff-picks">
            ${INCIDENT_META.map((d) => `<button class="diff-pick${a.settings.incidents === d.id ? ' is-selected' : ''}" type="button" data-action="pause-incidents" data-value="${d.id}" aria-pressed="${a.settings.incidents === d.id}"><b>${d.label}</b><small>${escapeHtml(d.sub)}</small></button>`).join('')}
          </div>
          <p class="diff-explain">${escapeHtml(INCIDENT_META.find((d) => d.id === a.settings.incidents)?.desc ?? '')}</p>
        </div>
        <div class="pause-col">
          <div class="option-label">Race control</div>
          <p class="pause-rules-line">${icon('flag')}<span><b>Rules:</b> ${rules.label} — ${escapeHtml(rules.tag)}. Locked for this session.</span></p>
          <p class="pause-rules-line">${icon('warning')}<span><b>Jump start:</b> +${rules.falseStartPenalty}s. Wait for lights out.</span></p>
          <p class="pause-rules-line">${icon('steer')}<span>${a.freeDrive ? '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> drive, <kbd>E</kbd> overtake, <kbd>C</kbd> camera. On a phone, use the joystick. Drive as many laps as you want. Clean laps save automatically; press End run to see all your lap times.' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> drive, <kbd>E</kbd> overtake, <kbd>P</kbd> pit, <kbd>T</kbd> tyre, <kbd>C</kbd> camera. On a phone, use the joystick.'}</span></p>
          <p class="pause-rules-line">${icon('sliders')}<span><b>HUD:</b> Edit HUD lets you move, hide or show any panel, and move the joystick and pedals on a phone.</span></p>
          <p class="pause-rules-line">${icon('info')}<span>Sound, voice and camera are in Settings on the main menu.</span></p>
        </div>
      </div>
      <div class="overlay-actions pause-actions">
        <button class="btn btn-ghost btn-danger-ghost" type="button" data-action="quit-menu">${icon('home')}Quit to menu</button>
        <button class="btn btn-ghost" type="button" data-action="edit-hud">${icon('sliders')}Edit HUD</button>
        ${a.mode === 'race' && a.phase === 'racing'
          ? (a.freeDrive
            ? `<button class="btn btn-primary" type="button" data-action="finish-free-drive" title="End the run and see your lap times. Clean laps are already saved.">${icon('flag')}End run</button>`
            : `<button class="btn btn-ghost btn-danger-ghost" type="button" data-action="retire-race" title="End your race and park the car">${icon('flag')}Retire from race</button>`)
          : ''}
        ${a.allowRestart === false || a.freeDrive ? '' : `<button class="btn btn-ghost" type="button" data-action="restart-session">${icon('restart')}Restart</button>`}
        <button class="btn btn-primary btn-lg" type="button" data-action="resume">${icon('play')}Resume</button>
      </div>
    </div>`;
}

export interface ResultsArgs {
  result: SessionResult;
  track: TrackDef;
  context: 'standalone' | 'championship';
  championship?: ChampionshipState | null;
  customCar?: CarCustomization;
}

export function raceResultsMarkup(a: ResultsArgs): string {
  const r = a.result;
  const playerRow = r.classification.find((c) => c.driverId === r.playerDriverId);
  const customCar = a.customCar ?? a.championship?.customCar;
  const driver = drv(r.playerDriverId, customCar);
  const team = teamOf(driver.teamId, customCar);
  const pos = playerRow?.position ?? r.playerPosition;
  const dsq = playerRow?.status === 'dsq' || r.dsq;
  const dnf = !dsq && playerRow?.status === 'dnf';
  const podium = r.classification.slice(0, 3);
  const posLabel = dsq ? 'DISQUALIFIED' : dnf ? 'DID NOT FINISH' : pos === 1 ? 'WINNER' : pos <= 3 ? 'ON THE PODIUM' : pos <= 10 ? 'POINTS FINISH' : 'RACE COMPLETE';
  const points = playerRow?.points ?? r.playerPoints;
  const heroCopy = dsq
    ? (playerRow?.note || 'You did not meet the two-compound tyre rule.')
    : dnf
      ? `Your race ended early: ${(playerRow?.note || 'did not finish').toLowerCase()}. Take the car home next time!`
      : pos === 1
      ? 'Lights out, clean start, and you took the chequered flag. Maximum points!'
      : pos <= 3
        ? 'A brilliant drive. You will stand on the podium tonight.'
        : points > 0
          ? 'You kept it clean and brought home valuable championship points.'
          : 'A tough one. Study the data, adjust your setup and come back stronger.';
  const rows = r.classification.map((c) => {
    const d = resolveDriver(c.driverId, customCar);
    if (!d) return '';
    const t = teamForDriver(c.driverId, c.teamId, customCar);
    const isPlayer = c.driverId === r.playerDriverId;
    const fastest = r.fastestLap?.driverId === c.driverId;
    const gap = c.status === 'dsq' ? 'DSQ' : c.status === 'dnf' ? 'DNF' : c.gap === 'WINNER' ? 'WINNER' : c.gap;
    const pen = c.penalties > 0 ? `+${c.penalties}s` : '—';
    return `
      <div class="res-row${isPlayer ? ' is-player' : ''}${c.status === 'dsq' ? ' is-dsq' : ''}${c.status === 'dnf' ? ' is-dnf' : ''}" style="--team:${t.color}" title="${escapeHtml(c.note ?? `${d.name} — ${t.name}`)}">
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
    const d = resolveDriver(c.driverId, customCar);
    const t = d ? teamForDriver(c.driverId, c.teamId, customCar) : null;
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
    const standings = computeDriverStandings(a.championship.results, a.championship.customCar);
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
          <span class="eyebrow">${a.track.isCustom ? 'PRIVATE MAP' : `ROUND ${String(a.track.round).padStart(2, '0')}`} · ${escapeHtml(r.sessionLabel)} · ${r.laps} LAPS · ${r.weather === 'wet' ? 'WET' : 'DRY'}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)} ${r.weather === 'wet' ? '<small class="weather-inline">RAIN RACE</small>' : ''}</h2>
          <p>${escapeHtml(a.track.circuitName)} · Final classification · ${a.context === 'championship' ? '2026 Championship round' : a.track.isCustom ? 'Private map' : 'Single race'}</p>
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
            ${r.fastestLap ? `<span class="fl-chip">Fastest lap <b>${escapeHtml(drv(r.fastestLap.driverId, customCar).lastName)} ${formatLapTime(r.fastestLap.time)}</b></span>` : ''}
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
  const pace = PACE_META.map((d) => `
    <button class="diff-pick${settings.pace === d.id ? ' is-selected' : ''}" type="button" data-action="settings-pace" data-value="${d.id}" aria-pressed="${settings.pace === d.id}"><b>${d.label}</b><small>${escapeHtml(d.sub)}</small></button>`).join('');
  const assists = ASSIST_META.map((d) => `
    <button class="diff-pick${settings.assists === d.id ? ' is-selected' : ''}" type="button" data-action="settings-assists" data-value="${d.id}" aria-pressed="${settings.assists === d.id}"><b>${d.label}</b><small>${escapeHtml(d.sub)}</small></button>`).join('');
  const incidents = INCIDENT_META.map((d) => `
    <button class="diff-pick${settings.incidents === d.id ? ' is-selected' : ''}" type="button" data-action="settings-incidents" data-value="${d.id}" aria-pressed="${settings.incidents === d.id}"><b>${d.label}</b><small>${escapeHtml(d.sub)}</small></button>`).join('');
  return `
    <div class="overlay-card settings-overlay" role="dialog" aria-modal="true" aria-label="Settings">
      <header class="overlay-head">
        <div>
          <span class="eyebrow">Saved on this device</span>
          <h2>${icon('settings')} Settings</h2>
          <p>Sound, camera, driver pace, driving assists and rules. You can change pace and assists at any time, even in a race.</p>
        </div>
        <button class="overlay-close icon-btn" type="button" data-action="close-settings" aria-label="Close settings">${icon('close')}</button>
      </header>
      <div class="settings-body">
        <div class="settings-col">
          <div class="option-label">Sound and help</div>
          ${sw(settings.sound, 'Sound', 'Engine, tyres and race-control beeps', 'settings-sound')}
          ${sw(settings.voice, 'Mechanic voice', 'Maya on the pit wall reads radio messages aloud', 'settings-voice')}
          ${sw(settings.racingLine, 'Racing line aid', 'Show the braking and apex line on the track', 'settings-racing-line')}
          <div class="pause-camera">
            <span class="pause-camera-label"><b>Camera</b><small>Chase follows your car; North keeps the map upright</small></span>
            <div class="seg-control">
              <button class="${settings.camera === 'chase' ? 'is-selected' : ''}" type="button" data-action="settings-camera" data-value="chase">Chase</button>
              <button class="${settings.camera === 'north' ? 'is-selected' : ''}" type="button" data-action="settings-camera" data-value="north">North</button>
            </div>
          </div>
        </div>
        <div class="settings-col">
          <div class="option-label">Default rules</div>
          <div class="strict-picks">${strictness}</div>
          <p class="strict-explain">${escapeHtml(RULES[settings.strictness].summary)}</p>
          <div class="option-label">DEFAULT DRIVER PACE</div>
          <div class="diff-picks">${pace}</div>
          <p class="diff-explain">${escapeHtml(PACE_META.find((d) => d.id === settings.pace)?.desc ?? '')}</p>
          <div class="option-label">DEFAULT DRIVING ASSISTS</div>
          <div class="diff-picks">${assists}</div>
          <p class="diff-explain">${escapeHtml(ASSIST_META.find((d) => d.id === settings.assists)?.desc ?? '')}</p>
          <div class="option-label">DEFAULT RACE INCIDENTS</div>
          <div class="diff-picks">${incidents}</div>
          <p class="diff-explain">${escapeHtml(INCIDENT_META.find((d) => d.id === settings.incidents)?.desc ?? '')}</p>
        </div>
        <div class="settings-col settings-col-wide">
          <div class="option-label">Controls</div>
          <div class="controls-table settings-controls">
            <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>Drive (or arrow keys)</span></div>
            <div><kbd>E</kbd><kbd>Shift</kbd><span>Overtake Mode / ERS boost</span></div>
            <div><kbd>P</kbd><span>Request or cancel a pit stop</span></div>
            <div><kbd>T</kbd><span>Cycle next tyre compound</span></div>
            <div><kbd>C</kbd><span>Switch camera</span></div>
            <div><kbd>Esc</kbd><span>Pause / resume</span></div>
          </div>
          <p class="settings-touch-line">${icon('steer')}<span><b>Phone &amp; tablet:</b> an on-screen joystick steers. GAS and BRAKE pedals drive. OVERTAKE, PIT and TYRES buttons sit above them. <b>Gamepad:</b> right trigger throttle, left trigger brake, stick steer, A overtake, X tyres, Y pit, LB/RB camera, Start pause.</span></p>
          <p class="settings-saved-line">${icon('check')}<span>${savedBestCount} personal best lap${savedBestCount === 1 ? '' : 's'} saved${championshipActive ? ' · championship in progress' : ''}. <b>Reset saved data</b> clears best laps and saves, but keeps your settings.</span> <button class="btn btn-ghost btn-sm btn-danger-ghost" type="button" data-action="settings-reset-save">Reset saved data</button></p>
        </div>
      </div>
      <div class="overlay-actions">
        <button class="btn btn-primary btn-lg" type="button" data-action="close-settings">${icon('check')}Done</button>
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
