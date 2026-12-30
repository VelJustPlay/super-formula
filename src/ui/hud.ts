import type { SessionSnapshot, SessionMessage, LapLogEntry } from '../game/types';
import { TYRES } from '../game/tyres';
import { formatClock, formatLapTime, escapeHtml } from '../core/format';
import { Leaderboard } from './leaderboard';
import { Minimap } from './minimap';
import { HudEditor } from './hudEditor';
import { icon } from './icons';
import type { HudLayout } from '../core/storage';

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing HUD element #${id}`);
  return node as T;
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function setClass(node: HTMLElement, name: string): void {
  if (node.className !== name) node.className = name;
}

export function hudMarkup(): string {
  return `
  <div id="hud" class="hud">
    <div class="hud-topleft">
      <div class="pos-card glass">
        <div class="pos-row">
          <div class="pos-badge">
            <span class="pos-label">POS</span>
            <strong id="hud-pos">P1</strong>
            <span class="pos-total" id="hud-total">/22</span>
          </div>
          <span class="flag-chip is-green" id="hud-flag">GREEN</span>
        </div>
        <div class="pos-team-bar" id="hud-team-bar"></div>
        <div class="pos-meta">
          <span class="lap-wrap"><span id="hud-lap-label">LAP</span> <b id="hud-lap">1</b><span id="hud-lap-sep">/</span><span id="hud-laps-total">58</span></span>
          <span class="pos-clock" id="hud-clock">00:00</span>
        </div>
        <div class="penalty-badge" id="penalty-badge" hidden></div>
      </div>
    </div>

    <div class="hud-topcenter">
      <div class="start-lights" id="start-lights" aria-hidden="true">
        <div class="start-lights-panel">
          <span class="start-light"><i></i></span>
          <span class="start-light"><i></i></span>
          <span class="start-light"><i></i></span>
          <span class="start-light"><i></i></span>
          <span class="start-light"><i></i></span>
          <span class="lights-text"><span class="lights-label" id="lights-label">GET READY</span><small class="lights-sub" id="lights-sub">JUMP START = +5s</small></span>
        </div>
      </div>
      <div class="zone-hint" id="zone-hint">STRAIGHT MODE READY</div>
      <div class="pit-banner glass" id="pit-banner" hidden>
        <div class="pit-banner-row"><span class="pit-banner-icon">${icon('tire')}</span><span id="pit-banner-text">PIT LANE</span><b id="pit-banner-timer"></b></div>
        <div class="pit-progress"><i id="pit-progress-bar"></i></div>
      </div>
    </div>

    <div class="hud-topright">
      <div class="tower glass" id="tower">
        <div class="tower-head">
          <div class="tower-heading">
            <span class="tower-title" id="tower-title">LIVE TIMING</span>
            <span class="tower-sub" id="tower-sub">INTERVAL</span>
          </div>
          <div class="tower-actions">
            <button class="tower-btn" id="tower-toggle" type="button" hidden>ALL 22</button>
            <button class="icon-btn tower-icon" id="hud-camera" type="button" aria-label="Switch camera" title="Camera (C)">${icon('camera')}</button>
            <button class="icon-btn tower-icon" id="hud-pause" type="button" aria-label="Pause" title="Pause (Esc)">${icon('pause')}</button>
          </div>
        </div>
        <div class="leaderboard" id="leaderboard" aria-label="Live leaderboard"></div>
      </div>
    </div>

    <div class="pitwall glass" id="pitwall" aria-label="Pit wall mechanic">
      <div class="pw-head">
        <span class="pw-avatar" aria-hidden="true">M</span>
        <div class="pw-id"><b>PIT WALL · MAYA</b><small>MECHANIC · LIVE RACE RADIO</small></div>
        <span class="pw-live"><i></i>LIVE</span>
      </div>
      <div class="pw-chips">
        <span>TYRES <b id="pw-tyres">—</b></span>
        <span>PIT <b id="pw-pit">—</b></span>
        <span>GAP <b id="pw-gap">—</b></span>
      </div>
      <div class="radio-stack" id="radio-stack" aria-live="polite"></div>
    </div>

    <div class="tt-hud glass" id="tt-hud" hidden aria-label="Track Time lap times">
      <div class="tt-hud-head">
        <span class="tt-hud-title">LAP TIMES</span>
        <span class="tt-hud-sub" id="tt-hud-sub"></span>
      </div>
      <div class="tt-hud-rows" id="tt-hud-rows"></div>
    </div>

    <div class="hud-minimap glass" id="minimap-card">
      <div class="minimap-head">
        <div class="minimap-heading">
          <span class="minimap-title" id="minimap-name">CIRCUIT</span>
          <span class="minimap-lap" id="minimap-lap">LAP 1/58</span>
        </div>
        <span class="minimap-badge">TRACK MAP</span>
      </div>
      <div class="minimap-wrap">
        <canvas id="minimap-canvas" aria-label="Circuit minimap with all driver positions"></canvas>
        <span class="minimap-north">N</span>
      </div>
      <div class="minimap-legend">
        <span><i class="lg-dot lg-player"></i>YOU</span>
        <span><i class="lg-dot lg-rival"></i>RIVALS</span>
        <span><i class="lg-dot lg-zone"></i>PASS ZONE</span>
      </div>
    </div>

    <div class="telemetry glass" id="telemetry">
      <div class="tele-main">
        <div class="speed-block">
          <span class="speed-val" id="hud-speed">0</span>
          <span class="speed-unit">KM/H</span>
        </div>
        <div class="gear-block">
          <span class="gear-label">GEAR</span>
          <span class="gear-val" id="hud-gear">N</span>
        </div>
        <div class="pedals" aria-hidden="true">
          <div class="pedal pedal-thr"><i id="thr-bar"></i></div>
          <div class="pedal pedal-brk"><i id="brk-bar"></i></div>
          <div class="pedal-labels"><span>THR</span><span>BRK</span></div>
        </div>
        <div class="aero-chip" id="hud-aero">CORNER MODE</div>
      </div>

      <div class="tele-grid">
        <div class="tele-cell tyre-cell">
          <span class="cell-label">TYRE</span>
          <div class="tyre-row">
            <span class="tyre-ring" id="tyre-ring"><b id="tyre-letter">M</b></span>
            <div class="tyre-info">
              <span class="tyre-name" id="tyre-name">MEDIUM</span>
              <span class="tyre-age" id="tyre-age">0 LAPS</span>
            </div>
          </div>
          <div class="wear-track"><i id="tyre-wear-bar"></i></div>
          <span class="tyre-wear-text" id="tyre-wear-text">100% LEFT</span>
        </div>
        <div class="tele-cell ers-cell">
          <div class="ers-head"><span class="cell-label">ERS</span><b id="ers-text">100%</b></div>
          <div class="ers-track"><i id="ers-bar"></i></div>
          <div class="limits-row"><span class="cell-label">TRACK LIMITS</span><b id="track-limits-chip">CUTS 0/3</b></div>
          <div class="gaps">
            <span>AHEAD <b id="hud-gap-ahead">—</b></span>
            <span>BEHIND <b id="hud-gap-behind">—</b></span>
          </div>
        </div>
      </div>

      <div class="tele-times">
        <div class="time-cell"><span>CURRENT</span><b id="hud-lap-time">0:00.000</b></div>
        <div class="time-cell"><span>LAST</span><b id="hud-last-lap">—</b></div>
        <div class="time-cell"><span>BEST</span><b id="hud-best-lap">—</b></div>
      </div>

      <div class="tele-strategy">
        <button class="strat-btn" id="strat-tyre" type="button" title="Next tyre (T)">
          <span class="strat-dot" id="strat-dot"></span>
          <span class="strat-label">NEXT</span>
          <b id="strat-tyre-letter">M</b>
          <span class="strat-used" id="strat-used"></span>
          <kbd>T</kbd>
        </button>
        <button class="strat-btn strat-pit" id="strat-pit" type="button" title="Request pit stop (P)">
          <span class="strat-pit-icon">${icon('pit')}</span>
          <span class="strat-label" id="strat-pit-label">BOX</span>
          <span class="strat-pit-state" id="strat-pit-state">PIT STOP</span>
          <kbd>P</kbd>
        </button>
      </div>
    </div>

    <div class="controls-hint" id="controls-hint">
      <span><kbd>W</kbd><kbd>↑</kbd> THROTTLE</span>
      <span><kbd>S</kbd><kbd>↓</kbd> BRAKE</span>
      <span><kbd>A</kbd><kbd>D</kbd> STEER</span>
      <span><kbd>E</kbd> OVERTAKE</span>
      <span><kbd>P</kbd> PIT</span>
      <span><kbd>T</kbd> TYRE</span>
      <span><kbd>C</kbd> CAMERA</span>
      <span><kbd>ESC</kbd> PAUSE</span>
    </div>

    <div class="touch-controls" id="touch-controls">
      <div class="tc-stick" id="tc-stick" role="slider" aria-label="Steering joystick: push left or right to steer" aria-valuemin="-1" aria-valuemax="1" aria-valuenow="0">
        <span class="tc-stick-arrow tc-stick-left" aria-hidden="true">${icon('chevronLeft')}</span>
        <span class="tc-stick-arrow tc-stick-right" aria-hidden="true">${icon('chevronRight')}</span>
        <div class="tc-stick-knob" id="tc-stick-knob"></div>
      </div>
      <div class="tc-group tc-actions">
        <button class="tc-btn tc-action tc-tyre" type="button" data-touch="tyre"><span>TYRES</span><small id="tc-tyre-letter">M</small></button>
        <button class="tc-btn tc-action tc-pit" type="button" data-touch="pit"><span>PIT</span><small id="tc-pit-label">BOX</small></button>
        <button class="tc-btn tc-action tc-boost" type="button" data-touch="overtake"><span>OVERTAKE</span><small id="tc-boost-label">ERS</small></button>
      </div>
      <div class="tc-group tc-pedals">
        <button class="tc-btn tc-pedal tc-brake" type="button" data-touch="brake"><span>BRAKE</span></button>
        <button class="tc-btn tc-pedal tc-gas" type="button" data-touch="throttle"><span>GAS</span></button>
      </div>
    </div>
  </div>`;
}

/**
 * All in-session overlay widgets. The HUD receives snapshots at ~15 Hz and
 * only touches DOM nodes whose values changed.
 */
export class Hud {
  readonly root: HTMLElement;
  private pos = byId('hud-pos');
  private total = byId('hud-total');
  private flag = byId('hud-flag');
  private teamBar = byId('hud-team-bar');
  private lapLabel = byId('hud-lap-label');
  private lapVal = byId('hud-lap');
  private lapSep = byId('hud-lap-sep');
  private lapsTotal = byId('hud-laps-total');
  private clock = byId('hud-clock');
  private penalty = byId('penalty-badge');
  private startLights = byId('start-lights');
  private lightsLabel = byId('lights-label');
  private lightsSub = byId('lights-sub');
  private pwTyres = byId('pw-tyres');
  private pwPit = byId('pw-pit');
  private pwGap = byId('pw-gap');
  private lightEls: HTMLElement[];
  private zoneHint = byId('zone-hint');
  private pitBanner = byId('pit-banner');
  private pitBannerText = byId('pit-banner-text');
  private pitBannerTimer = byId('pit-banner-timer');
  private pitProgressBar = byId('pit-progress-bar');
  private radioStack = byId('radio-stack');
  private speed = byId('hud-speed');
  private gear = byId('hud-gear');
  private thrBar = byId('thr-bar');
  private brkBar = byId('brk-bar');
  private aero = byId('hud-aero');
  private tyreRing = byId('tyre-ring');
  private tyreLetter = byId('tyre-letter');
  private tyreName = byId('tyre-name');
  private tyreAge = byId('tyre-age');
  private tyreWearBar = byId('tyre-wear-bar');
  private tyreWearText = byId('tyre-wear-text');
  private ersText = byId('ers-text');
  private ersBar = byId('ers-bar');
  private limitsChip = byId('track-limits-chip');
  private gapAhead = byId('hud-gap-ahead');
  private gapBehind = byId('hud-gap-behind');
  private lapTime = byId('hud-lap-time');
  private lastLap = byId('hud-last-lap');
  private bestLap = byId('hud-best-lap');
  private pitwall = byId('pitwall');
  private ttHud = byId('tt-hud');
  private ttHudSub = byId('tt-hud-sub');
  private ttHudRows = byId('tt-hud-rows');
  private ttKey = '';
  private stratDot = byId('strat-dot');
  private stratLetter = byId('strat-tyre-letter');
  private stratUsed = byId('strat-used');
  private stratTyre = byId<HTMLButtonElement>('strat-tyre');
  private stratPit = byId<HTMLButtonElement>('strat-pit');
  private stratPitLabel = byId('strat-pit-label');
  private stratPitState = byId('strat-pit-state');
  private tcTyre = document.getElementById('tc-tyre-letter');
  private tcPit = document.getElementById('tc-pit-label');
  private tcBoost = document.getElementById('tc-boost-label');
  private leaderboard: Leaderboard;
  private minimap: Minimap;
  private editor: HudEditor;
  private onEditDone?: () => void;
  private lastSnap: SessionSnapshot | null = null;
  private lastBodyKey = '';
  private lastMsgKey = '';
  private lastLights = -1;
  private lastLightsOut = false;
  private minimapRaf = 0;
  private minimapActive = false;
  private resizeTimer = 0;

  constructor(container: HTMLElement, opts: { layout?: HudLayout; onSaveLayout?: (layout: HudLayout) => void; onEditDone?: () => void } = {}) {
    this.root = container.querySelector<HTMLElement>('#hud')!;
    this.lightEls = [...this.root.querySelectorAll<HTMLElement>('.start-light')];
    this.leaderboard = new Leaderboard(byId('leaderboard'), {
      toggle: byId<HTMLButtonElement>('tower-toggle'),
      title: byId('tower-title'),
      sub: byId('tower-sub'),
    });
    this.minimap = new Minimap(byId<HTMLCanvasElement>('minimap-canvas'), byId('minimap-name'), byId('minimap-lap'));
    this.onEditDone = opts.onEditDone;
    this.editor = new HudEditor(this.root, opts.layout, {
      onSave: (layout) => opts.onSaveLayout?.(layout),
      onDone: () => this.onEditDone?.(),
    });
    window.addEventListener('resize', this.onResize);
  }

  /** Edit HUD: the player drags panels to new places and hides or shows them. */
  setEditMode(on: boolean): void {
    this.editor.setEditing(on);
  }

  get isEditingHud(): boolean {
    return this.editor.editing;
  }

  private onResize = (): void => {
    window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      if (this.lastSnap) {
        this.leaderboard.relayout();
        this.leaderboard.update(this.lastSnap);
      }
    }, 90);
  };

  prepare(trackId: string, clearMessages = true, customTracks?: import('../game/customTracks').CustomTrack[]): void {
    this.editor.setEditing(false);
    this.lastSnap = null;
    this.lastBodyKey = '';
    if (clearMessages) {
      this.lastMsgKey = '';
      this.radioStack.innerHTML = '';
    }
    this.lastLights = -1;
    this.lastLightsOut = false;
    this.leaderboard.reset();
    this.minimap.setTrack(trackId, customTracks);
    this.root.classList.remove('is-blue', 'mode-quali');
    this.ttKey = '';
    this.ttHud.hidden = true;
    this.pitwall.hidden = false;
    setText(this.ttHudSub, '');
    this.ttHudRows.innerHTML = '';
  }

  /** Text under "LAP TIMES": the auto-save state for this Track Time run. */
  setTrackTimeStatus(text: string): void {
    setText(this.ttHudSub, text);
  }

  show(): void {
    this.minimapActive = true;
    if (!this.minimapRaf) {
      const loop = (t: number): void => {
        if (!this.minimapActive) { this.minimapRaf = 0; return; }
        this.minimap.render(t);
        this.minimapRaf = requestAnimationFrame(loop);
      };
      this.minimapRaf = requestAnimationFrame(loop);
    }
  }

  hide(): void {
    this.minimapActive = false;
    if (this.minimapRaf) {
      cancelAnimationFrame(this.minimapRaf);
      this.minimapRaf = 0;
    }
  }

  update(snap: SessionSnapshot): void {
    this.lastSnap = snap;
    const p = snap.player;
    const isQuali = snap.mode === 'quali';
    /** Track Time free driving: no lap limit and no pit wall. */
    const freeDrive = !isQuali && snap.totalLaps === 0;
    const playerCar = snap.cars.find((c) => c.isPlayer);

    this.root.classList.toggle('mode-quali', isQuali);
    this.root.classList.toggle('is-blue', snap.flag === 'blue');

    // Position card.
    setText(this.pos, `P${snap.playerPosition}`);
    setText(this.total, `/${snap.totalCars}`);
    if (playerCar) {
      if (this.teamBar.style.background !== playerCar.teamColor) this.teamBar.style.background = playerCar.teamColor;
    }
    if (isQuali) {
      setText(this.lapLabel, 'QUALIFYING');
      setText(this.lapVal, `Q${(snap.sessionLabel.match(/Q(\d)/)?.[1] ?? '1')}`);
      setText(this.lapSep, '');
      setText(this.lapsTotal, '');
      const secs = Math.ceil(snap.remainingTime);
      setText(this.clock, formatClock(secs));
      this.clock.classList.toggle('is-urgent', snap.remainingTime > 0 && snap.remainingTime <= 30 && snap.phase === 'racing');
    } else {
      setText(this.lapLabel, 'LAP');
      setText(this.lapVal, String(snap.currentLap));
      // Free driving (Track Time) has no lap limit, so show only the current lap.
      setText(this.lapSep, snap.totalLaps > 0 ? '/' : '');
      setText(this.lapsTotal, snap.totalLaps > 0 ? String(snap.totalLaps) : '');
      // Track Time: the clock shows your best clean lap (the leaderboard time), not the total run time.
      if (freeDrive) setText(this.clock, p.bestLap != null ? `BEST ${formatLapTime(p.bestLap)}` : 'BEST —');
      else setText(this.clock, formatClock(Math.floor(snap.raceTime)));
      this.clock.classList.remove('is-urgent');
    }

    // Flag chip.
    let flagText = 'GREEN';
    let flagCls = 'flag-chip is-green';
    if (snap.flag === 'blue') { flagText = 'BLUE FLAG'; flagCls = 'flag-chip is-blue'; }
    else if (snap.flag === 'chequered') { flagText = 'CHEQUERED'; flagCls = 'flag-chip is-chequered'; }
    else if (snap.flag === 'yellow') { flagText = 'YELLOW'; flagCls = 'flag-chip is-yellow'; }
    else if (snap.phase === 'lights' || snap.phase === 'prestart') { flagText = isQuali ? 'GREEN' : 'GRID'; flagCls = 'flag-chip is-grid'; }
    else if (isQuali) { flagText = 'GREEN'; flagCls = 'flag-chip is-green'; }
    setText(this.flag, flagText);
    setClass(this.flag, flagCls);

    // Penalty badge.
    if (!isQuali && p.penaltySeconds > 0) {
      setText(this.penalty, `+${p.penaltySeconds}s PENALTY`);
      this.penalty.hidden = false;
    } else if (this.penalty.hidden === false) {
      this.penalty.hidden = true;
    }

    // Start lights.
    const showLights = !isQuali && snap.phase === 'lights' && !snap.paused;
    const showOut = !isQuali && snap.phase === 'racing' && snap.raceTime < 1.7 && !snap.paused;
    this.startLights.classList.toggle('is-visible', showLights || showOut);
    this.startLights.classList.toggle('is-out', showOut);
    if (showLights) {
      if (this.lastLights !== snap.lightsOn || this.lastLightsOut) {
        this.lastLights = snap.lightsOn;
        this.lightEls.forEach((el, i) => el.classList.toggle('is-on', i < snap.lightsOn));
      }
      setText(this.lightsLabel, snap.lightsOn > 0 ? 'HOLD — WAIT FOR LIGHTS OUT' : 'GET READY');
      setText(this.lightsSub, `JUMP START = +${snap.jumpStartPenalty}s PENALTY`);
    } else if (showOut) {
      if (this.lastLights !== 0 || !this.lastLightsOut) {
        this.lastLights = 0;
        this.lastLightsOut = true;
        this.lightEls.forEach((el) => el.classList.remove('is-on'));
      }
      setText(this.lightsLabel, 'LIGHTS OUT — GO!');
      setText(this.lightsSub, 'GO, GO, GO!');
    } else {
      this.lastLights = -1;
      this.lastLightsOut = false;
    }

    // Zone hint.
    const showZone = snap.phase === 'racing' && !isQuali;
    this.zoneHint.hidden = !showZone;
    if (showZone || isQuali) {
      setText(this.zoneHint, snap.overtakeZoneText);
      let zCls = 'zone-hint';
      if (p.overtakeActive) zCls += ' is-active';
      else if (p.overtakeEligible) zCls += ' is-armed';
      else if (p.inAeroZone) zCls += ' is-zone';
      if (snap.wetness > 0.4) zCls += ' is-wet';
      if (isQuali) zCls = 'zone-hint is-quali';
      setClass(this.zoneHint, zCls);
    }

    // Pit lane banner.
    const showPit = !isQuali && p.inPit && snap.phase === 'racing';
    this.pitBanner.hidden = !showPit;
    if (showPit) {
      if (p.pitState === 'stationary') {
        setText(this.pitBannerText, 'PIT STOP — TYRE CHANGE');
        setText(this.pitBannerTimer, `${Math.max(0, p.pitTimer).toFixed(1)}s`);
        const frac = p.pitStopTotal > 0 ? 1 - Math.max(0, p.pitTimer) / p.pitStopTotal : 0;
        this.pitProgressBar.style.width = `${Math.round(Math.min(1, Math.max(0, frac)) * 100)}%`;
        this.pitProgressBar.style.background = TYRES[p.tyre].color;
      } else {
        setText(this.pitBannerText, p.pitState === 'exiting' ? 'PIT RELEASED — WATCH THE LIMITER' : 'PIT LANE — 80 KM/H LIMITER');
        setText(this.pitBannerTimer, '');
        this.pitProgressBar.style.width = '100%';
        this.pitProgressBar.style.background = '#ffcf4a';
      }
    }

    // Telemetry.
    setText(this.speed, String(Math.round(p.speedKmh)));
    setText(this.gear, p.gear === 0 ? 'N' : String(p.gear));
    const thr = Math.round(Math.max(0, Math.min(1, p.throttle)) * 100);
    const brk = Math.round(Math.max(0, Math.min(1, p.brake)) * 100);
    const thrStyle = `${thr}%`;
    const brkStyle = `${brk}%`;
    if (this.thrBar.style.height !== thrStyle) this.thrBar.style.height = thrStyle;
    if (this.brkBar.style.height !== brkStyle) this.brkBar.style.height = brkStyle;
    let aeroText = p.straightMode ? 'STRAIGHT MODE' : 'CORNER MODE';
    let aeroCls = 'aero-chip';
    if (p.inPit) { aeroText = 'PIT LIMITER'; aeroCls += ' is-pit'; }
    else if (p.overtakeActive) { aeroText = 'OVERTAKE MODE'; aeroCls += ' is-boost'; }
    else if (p.straightMode) aeroCls += ' is-straight';
    else if (p.inAeroZone) aeroCls += ' is-arming';
    setText(this.aero, aeroText);
    setClass(this.aero, aeroCls);

    // Tyre panel.
    const tc = TYRES[p.tyre];
    setText(this.tyreLetter, p.tyre);
    if (this.tyreRing.dataset.c !== p.tyre) {
      this.tyreRing.dataset.c = p.tyre;
      this.tyreRing.style.color = tc.color;
      this.tyreRing.style.borderColor = tc.color;
      this.tyreRing.style.boxShadow = `0 0 16px ${tc.color}55, inset 0 0 0 2px ${tc.color}33`;
    }
    setText(this.tyreName, tc.short);
    setText(this.tyreAge, `${p.tyreAgeLaps} LAP${p.tyreAgeLaps === 1 ? '' : 'S'}`);
    const lifeLeft = Math.max(0, Math.min(100, 100 - p.tyreWear));
    const wearPct = `${lifeLeft.toFixed(0)}%`;
    if (this.tyreWearBar.style.width !== wearPct) this.tyreWearBar.style.width = wearPct;
    const wearColor = lifeLeft > 55 ? '#2ee6a6' : lifeLeft > 28 ? '#ffcf4a' : '#ff2d3f';
    if (this.tyreWearBar.style.background !== wearColor) this.tyreWearBar.style.background = wearColor;
    setText(this.tyreWearText, `${lifeLeft.toFixed(0)}% LEFT`);

    // ERS.
    const ersPct = Math.round(Math.max(0, Math.min(1, p.ers)) * 100);
    setText(this.ersText, `${ersPct}%`);
    const ersW = `${ersPct}%`;
    if (this.ersBar.style.width !== ersW) this.ersBar.style.width = ersW;
    this.ersBar.classList.toggle('is-low', ersPct < 20);

    // Track limits. Qualifying, Track Time and online races delete a lap with too many cuts.
    const cutMode = isQuali || p.cutMode;
    if (cutMode) {
      const cuts = p.trackLimitCuts;
      const cutLimit = Math.max(1, p.qualiCutLimit);
      const deleted = cuts >= cutLimit;
      setText(this.limitsChip, cuts === 0 ? 'NO CUTS' : deleted ? `${cuts} CUT${cuts > 1 ? 'S' : ''} — LAP DELETED` : `${cuts}/${cutLimit} CUTS — LAP AT RISK`);
      this.limitsChip.classList.toggle('is-warn', cuts > 0);
    } else {
      const limit = p.trackLimitWarnLimit;
      setText(this.limitsChip, limit > 0 ? `${p.trackLimitCuts}/${limit} WARNINGS` : `${p.trackLimitCuts} CUTS`);
      this.limitsChip.classList.toggle('is-warn', limit > 0 ? p.trackLimitCuts >= limit : p.trackLimitCuts > 0);
    }
    setText(this.gapAhead, p.gapAheadText || '—');
    setText(this.gapBehind, p.gapBehindText || '—');

    // Lap times.
    setText(this.lapTime, p.lapTime > 0 ? formatLapTime(p.lapTime) : '0:00.000');
    setText(this.lastLap, formatLapTime(p.lastLap));
    setText(this.bestLap, formatLapTime(p.bestLap));

    // Track Time: show the lap list in the place of the pit wall.
    this.pitwall.hidden = freeDrive;
    this.ttHud.hidden = !freeDrive;
    if (freeDrive) this.renderTrackTimeLaps(p.lapLog, p.bestLap);

    // Strategy buttons.
    const noPit = isQuali || p.cutMode;
    const nextTyre = noPit ? p.tyre : p.pitTyreNext;
    const ntc = TYRES[nextTyre];
    if (this.stratDot.dataset.c !== nextTyre) {
      this.stratDot.dataset.c = nextTyre;
      this.stratDot.style.background = ntc.color;
    }
    setText(this.stratLetter, nextTyre);
    if (this.tcTyre) setText(this.tcTyre, nextTyre);
    const used = p.compoundsUsed.filter((c, i, arr) => arr.indexOf(c) === i).join(' → ') || '—';
    setText(this.stratUsed, noPit ? '' : used);
    this.stratTyre.classList.toggle('is-hidden', isQuali);
    this.stratTyre.disabled = isQuali;
    const pitCls = `strat-btn strat-pit${p.pitRequested ? ' is-requested' : ''}${p.inPit ? ' is-inpit' : ''}`;
    setClass(this.stratPit, pitCls);
    if (p.inPit) {
      setText(this.stratPitLabel, 'IN PIT');
      setText(this.stratPitState, p.pitState === 'stationary' ? `${Math.max(0, p.pitTimer).toFixed(1)}s STOP` : 'LANE');
    } else if (p.pitRequested) {
      setText(this.stratPitLabel, p.pitEntryDistance == null ? 'BOX NEXT LAP' : 'BOX THIS LAP');
      setText(this.stratPitState, p.pitEntryDistance == null ? 'ENTRY PASSED' : `ENTRY IN ${Math.max(0, Math.round(p.pitEntryDistance))} m`);
    } else {
      setText(this.stratPitLabel, noPit ? 'NO PIT' : 'BOX');
      setText(this.stratPitState, noPit ? 'TIME ATTACK' : p.mandatoryPit ? (p.dryRuleMet ? 'STOP DONE' : 'STOP REQUIRED') : 'PIT STOP');
    }
    if (this.tcPit) setText(this.tcPit, p.inPit ? 'IN PIT' : p.pitRequested ? 'CANCEL' : 'PIT');
    if (this.tcBoost) {
      setText(this.tcBoost, p.overtakeActive ? 'DEPLOYING' : p.overtakeEligible ? 'ARMED — HOLD' : 'ERS');
    }
    this.stratPit.disabled = noPit;

    // Pit wall live info.
    const lifeNow = Math.max(0, 100 - p.tyreWear);
    if (isQuali) {
      setText(this.pwTyres, `${TYRES[p.tyre].short} · 100%`);
      setText(this.pwPit, 'NO PIT STOP');
    } else if (p.cutMode) {
      setText(this.pwTyres, `${TYRES[p.tyre].short} · ${lifeNow.toFixed(0)}% · ~${Math.max(0, Math.round(p.tyreLapsLeft))} LAPS`);
      setText(this.pwPit, 'NO PIT STOP');
    } else {
      setText(this.pwTyres, `${TYRES[p.tyre].short} · ${lifeNow.toFixed(0)}% · ~${Math.max(0, Math.round(p.tyreLapsLeft))} LAPS`);
      if (p.inPit) setText(this.pwPit, p.pitState === 'stationary' ? `BOX ${Math.max(0, p.pitTimer).toFixed(1)}s` : 'IN PIT LANE');
      else if (p.pitRequested) setText(this.pwPit, p.pitEntryDistance == null ? 'BOX NEXT LAP' : `ENTRY ${Math.max(0, Math.round(p.pitEntryDistance))} m · KEEP ${p.pitEntrySide.toUpperCase()}`);
      else if (!p.mandatoryPit) setText(this.pwPit, 'NOT REQUIRED');
      else if (p.dryRuleMet) setText(this.pwPit, 'STOP DONE');
      else if (p.recommendedPitLap != null) setText(this.pwPit, `WINDOW LAP ${p.recommendedPitLap}`);
      else setText(this.pwPit, 'STOP REQUIRED');
    }
    setText(this.pwGap, p.gapAheadText && p.gapAheadText !== 'LEADER' ? p.gapAheadText : p.position === 1 ? 'LEADING' : '—');

    // Leaderboard.
    this.leaderboard.update(snap);

    // Radio messages (they expire so old calls never cover the track).
    const nowT = snap.raceTime;
    const live = snap.messages.filter((m) => {
      const ttl = m.tone === 'penalty' || m.tone === 'flag' ? 9.5 : m.tone === 'warn' ? 8.2 : 7.2;
      return snap.paused || nowT - m.time <= ttl;
    });
    // The pit wall always shows the newest call, so the mechanic never goes silent between updates.
    if (!live.length && snap.messages.length && snap.phase === 'racing' && !isQuali) live.push(snap.messages[snap.messages.length - 1]);
    const shown = live.slice(-2).reverse();
    const msgKey = shown.length ? `${shown.map((m) => m.id).join(',')}:${snap.paused}` : `none:${snap.paused}`;
    if (msgKey !== this.lastMsgKey) {
      this.lastMsgKey = msgKey;
      this.renderMessages(shown);
    }

    // Minimap.
    this.minimap.setSnapshot(snap);

    // Optional body-level class for qualifying tint.
    const bodyKey = `${isQuali ? 'q' : 'r'}`;
    if (bodyKey !== this.lastBodyKey) this.lastBodyKey = bodyKey;
  }

  /** Track Time lap list: newest first, with clean and rejected laps. */
  private renderTrackTimeLaps(log: LapLogEntry[], bestLap: number | null): void {
    const last = log[log.length - 1];
    const key = `${log.length}|${last ? `${last.lap}|${last.valid ? 1 : 0}|${last.time ?? ''}` : ''}|${bestLap ?? ''}`;
    if (key === this.ttKey) return;
    this.ttKey = key;
    if (!log.length) {
      this.ttHudRows.innerHTML = '<div class="tt-hud-empty">NO LAPS YET — CROSS THE LINE TO SET A LAP</div>';
      return;
    }
    this.ttHudRows.innerHTML = log.slice(-5).reverse().map((e) => {
      if (!e.valid || e.time == null) {
        return `<div class="tt-hud-row is-invalid"><span class="tt-hud-lap">LAP ${e.lap}</span><span class="tt-hud-time">NOT COUNTED</span><span class="tt-hud-tag">${escapeHtml(e.note || 'INVALID')}</span></div>`;
      }
      const isBest = bestLap != null && Math.abs(e.time - bestLap) < 1e-6;
      return `<div class="tt-hud-row${isBest ? ' is-best' : ''}"><span class="tt-hud-lap">LAP ${e.lap}</span><span class="tt-hud-time">${formatLapTime(e.time)}</span><span class="tt-hud-tag">${isBest ? 'BEST' : 'VALID'}</span></div>`;
    }).join('');
  }

  private renderMessages(messages: SessionMessage[]): void {
    this.radioStack.innerHTML = '';
    messages.forEach((m, i) => {
      const control = m.speaker === 'control';
      const src = control ? 'RACE CONTROL' : 'PIT WALL · MAYA';
      const ico = m.tone === 'penalty' ? icon('warning') : m.tone === 'flag' ? icon('flag') : m.tone === 'good' ? icon('check') : control ? icon('info') : icon('radio');
      const el = document.createElement('div');
      el.className = `radio-msg tone-${m.tone}${control ? ' is-control' : ''}${i === 0 ? ' is-new' : ''}`;
      el.innerHTML = `<span class="radio-ico">${ico}</span><div class="radio-body"><span class="radio-src">${src}</span><p>${m.text}</p></div>`;
      this.radioStack.appendChild(el);
    });
    while (this.radioStack.children.length > 2) this.radioStack.lastElementChild?.remove();
  }

  setPausedLook(paused: boolean): void {
    this.root.classList.toggle('is-paused', paused);
  }

  destroy(): void {
    this.hide();
    this.editor.destroy();
    window.removeEventListener('resize', this.onResize);
    window.clearTimeout(this.resizeTimer);
  }
}
