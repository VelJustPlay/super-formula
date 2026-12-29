import { loadSave, persistSave, type SaveData, type RoundResult, type Pace, type Assists, type CameraMode } from '../core/storage';
import { DRIVERS, DRIVER_MAP, TEAM_MAP } from '../data/teams';
import { TRACKS, TRACK_MAP } from '../data/tracks';
import { TYRES, type Compound } from '../game/tyres';
import type { Strictness } from '../game/rules';
import type { QualiRow, QualiSegmentResult, SessionResult, SessionSnapshot, EngineConfig } from '../game/types';
import { buildTrack } from '../game/track';
import {
  simulateStartingGrid,
  createQualiPlan,
  completeGridAfterElimination,
  QUALI_DURATIONS,
  QUALI_CUT_LINES,
} from '../game/qualifying';
import { createChampionship } from '../game/championship';
import { RaceEngine, type FxKind } from '../game/engine';
import { GameAudio } from './audio';
import { Hud, hudMarkup } from './hud';
import { InputManager } from './input';
import { menuMarkup, drawMenuPreview } from './menuPage';
import { SetupScreen, type SetupCallbacks } from './setupPage';
import { SeasonPage, type SeasonPending } from './seasonPage';
import {
  distanceFraction,
  distanceSummary,
  isSprintDistance,
  keyForFraction,
  lapsForDistance,
  mandatoryPitFor,
  validTyre,
  type DistanceKey,
  type SetupContext,
  type SetupState,
} from './setupModel';
import {
  preRaceMarkup,
  qualiIntroMarkup,
  qualiResultMarkup,
  pauseMarkup,
  raceResultsMarkup,
  confettiMarkup,
  settingsMarkup,
} from './overlays';
import { icon } from './icons';
import { legalMarkup } from './legal';
import { drawCarPreview } from '../game/carArt';
import { formatLapTime } from '../core/format';

type OverlayType = 'settings' | 'legal' | 'grid' | 'quali-intro' | 'quali-result' | 'pause' | 'results' | null;

interface QualiFlowState {
  q1?: QualiSegmentResult;
  q2?: QualiSegmentResult;
  q3?: QualiSegmentResult;
  activeDrivers: string[];
}

interface SessionFlow {
  context: SetupContext;
  trackId: string;
  playerDriverId: string;
  format: 'quick' | 'weekend';
  distanceKey: DistanceKey;
  laps: number;
  sprint: boolean;
  mandatoryPit: boolean;
  weather: 'dry' | 'wet';
  strictness: Strictness;
  pace: Pace;
  assists: Assists;
  startTyre: Compound;
  scoring: 'points' | 'sprint';
  seed: string;
  mode: 'quali' | 'race';
  segment: 0 | 1 | 2;
  sessionLabel: string;
  grid: string[];
  gridTimes?: Record<string, number | null>;
  gridSource: 'simulated qualifying' | 'live qualifying';
  quali?: QualiFlowState;
  qualiNonce: number;
  raceNonce: number;
  latest: SessionSnapshot | null;
  result?: SessionResult;
  finished: boolean;
  paused: boolean;
}

type QualiAction = { type: 'segment'; segment: 0 | 1 | 2 } | { type: 'grid' } | null;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

export class App {
  private app = byId<HTMLDivElement>('app');
  private screenRoot = byId<HTMLElement>('screen-root');
  private sessionRoot = byId<HTMLElement>('screen-session');
  private overlayRoot = byId<HTMLElement>('overlay-root');
  private toastRoot = byId<HTMLElement>('toast-root');

  private save: SaveData;
  private audio = new GameAudio();
  private hud: Hud | null = null;
  private input: InputManager | null = null;
  private engine: RaceEngine | null = null;

  private pageCleanup: (() => void) | null = null;
  private activePage: 'menu' | 'setup' | 'season' | 'session' = 'menu';
  private setupMemory: SetupState | null = null;

  private session: SessionFlow | null = null;
  private overlayType: OverlayType = null;
  private qualiAction: QualiAction = null;
  private settingsResetArmed = false;
  private settingsResetTimer = 0;
  private gamepadRaf = 0;
  private menuPreviewDriver = '';
  private lastSpokenId = 0;

  constructor() {
    this.save = loadSave();
    this.audio.setEnabled(this.save.settings.sound);
    this.audio.setVoice(this.save.settings.voice);
  }

  init(): void {
    this.detectTouch();
    window.addEventListener('pointerdown', () => this.audio.unlock(), { passive: true });
    window.addEventListener('keydown', (e) => {
      this.audio.unlock();
      if (e.code === 'Escape' && this.overlayType === 'settings') {
        e.preventDefault();
        this.closeSettings();
      } else if (e.code === 'Escape' && this.overlayType === 'legal') {
        e.preventDefault();
        this.hideOverlay();
      }
    });
    window.addEventListener('resize', this.onGlobalResize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.engine && this.overlayType === null && !this.engine.paused && (this.engine.phase === 'racing' || this.engine.phase === 'lights')) {
        this.togglePause();
      }
    });
    this.overlayRoot.addEventListener('click', this.onOverlayClick);
    this.openMenu();
    const loader = document.getElementById('loading-screen');
    if (loader) {
      requestAnimationFrame(() => {
        loader.classList.add('is-done');
        window.setTimeout(() => loader.remove(), 700);
      });
    }
  }

  private detectTouch(): void {
    const coarse = window.matchMedia('(pointer: coarse)').matches
      || (navigator.maxTouchPoints > 0 && window.matchMedia('(any-pointer: coarse)').matches);
    if (coarse) document.body.classList.add('touch-device');
    window.addEventListener('touchstart', () => document.body.classList.add('touch-device'), { passive: true, once: true });
  }

  private onGlobalResize = (): void => {
    // Menu showroom preview follows its container.
    const canvas = document.getElementById('menu-car-preview') as HTMLCanvasElement | null;
    if (canvas && this.activePage === 'menu') {
      drawMenuPreview(canvas, this.menuPreviewDriver || this.save.favouriteDriverId);
    }
  };

  // ───────────────────────────── Page navigation ─────────────────────────────

  private endPage(): void {
    this.pageCleanup?.();
    this.pageCleanup = null;
    this.screenRoot.innerHTML = '';
  }

  private hideOverlay(immediate = true): void {
    this.overlayType = null;
    this.overlayRoot.classList.remove('is-active');
    if (immediate) this.overlayRoot.innerHTML = '';
    else {
      window.setTimeout(() => {
        if (!this.overlayRoot.classList.contains('is-active')) this.overlayRoot.innerHTML = '';
      }, 180);
    }
  }

  private setOverlay(type: Exclude<OverlayType, null>, html: string): void {
    this.overlayType = type;
    this.overlayRoot.innerHTML = html;
    this.overlayRoot.classList.add('is-active');
    this.overlayRoot.scrollTop = 0;
    requestAnimationFrame(() => this.drawOverlayPreviews());
  }

  private drawOverlayPreviews(): void {
    const flow = this.session;
    const canvases = this.overlayRoot.querySelectorAll<HTMLCanvasElement>('.car-preview-canvas');
    canvases.forEach((canvas) => {
      const id = canvas.dataset.previewDriver ?? flow?.playerDriverId ?? this.save.favouriteDriverId;
      const d = DRIVER_MAP[id] ?? DRIVERS[0];
      const t = TEAM_MAP[d.teamId];
      drawCarPreview(canvas, t, d.helmet, d.number, {
        angled: true, aero: true,
        compoundColor: TYRES[validTyre(flow?.weather ?? 'dry', flow?.startTyre ?? 'M')].color,
        wet: flow?.weather === 'wet',
      });
    });
  }

  private toast(text: string): void {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `${icon('info')}<span>${text}</span>`;
    this.toastRoot.appendChild(el);
    requestAnimationFrame(() => el.classList.add('is-visible'));
    window.setTimeout(() => {
      el.classList.remove('is-visible');
      window.setTimeout(() => el.remove(), 300);
    }, 2100);
  }

  // ───────────────────────────── Menu ─────────────────────────────

  private openMenu(): void {
    this.endPage();
    this.hideOverlay();
    this.activePage = 'menu';
    this.app.classList.remove('is-session');
    this.sessionRoot.classList.remove('is-active');
    this.menuPreviewDriver = this.save.favouriteDriverId;
    this.screenRoot.innerHTML = menuMarkup(this.save);
    const page = this.screenRoot.querySelector<HTMLElement>('.page-menu')!;
    page.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('#btn-race')) { this.audio.uiClick(); this.openSetup('standalone'); return; }
      if (target.closest('#btn-season')) { this.audio.uiClick(); this.openSeason(); return; }
      if (target.closest('#btn-settings')) { this.audio.uiClick(); this.openSettings(); return; }
      if (target.closest('#btn-legal')) {
        this.audio.uiClick();
        this.openLegal();
        return;
      }
      if (target.closest('#menu-sound')) {
        this.save.settings.sound = !this.save.settings.sound;
        this.audio.setEnabled(this.save.settings.sound);
        this.audio.uiClick();
        persistSave(this.save);
        const btn = page.querySelector<HTMLElement>('#menu-sound');
        if (btn) {
          btn.innerHTML = icon(this.save.settings.sound ? 'sound' : 'mute');
          btn.title = this.save.settings.sound ? 'Mute sound' : 'Enable sound';
        }
        return;
      }
      if (target.closest('#menu-fullscreen')) {
        this.toggleFullscreen();
      }
    });
    requestAnimationFrame(() => {
      const canvas = document.getElementById('menu-car-preview') as HTMLCanvasElement | null;
      drawMenuPreview(canvas, this.menuPreviewDriver);
    });
  }

  private toggleFullscreen(): void {
    try {
      if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
      else void document.exitFullscreen?.();
    } catch {
      // Ignore browsers that block fullscreen.
    }
  }

  private openSettings(): void {
    this.settingsResetArmed = false;
    this.renderSettings();
  }

  private openLegal(): void {
    this.setOverlay('legal', legalMarkup());
  }

  private renderSettings(): void {
    const html = settingsMarkup(
      this.save.settings,
      Object.keys(this.save.bestLaps).length,
      !!this.save.championship,
    );
    this.setOverlay('settings', html);
  }

  private closeSettings(): void {
    this.settingsResetArmed = false;
    window.clearTimeout(this.settingsResetTimer);
    persistSave(this.save);
    this.hideOverlay();
    this.openMenu();
  }

  // ───────────────────────────── Setup ─────────────────────────────

  private defaultStandaloneSetup(): SetupState {
    return {
      context: 'standalone',
      trackId: this.save.favouriteTrackId,
      playerDriverId: this.save.favouriteDriverId,
      format: 'quick',
      distanceKey: 'short',
      weather: 'dry',
      strictness: this.save.settings.strictness,
      pace: this.save.settings.pace,
      assists: this.save.settings.assists,
      startTyre: 'M',
    };
  }

  private openSetup(context: SetupContext, preset?: Partial<SetupState>): void {
    this.endPage();
    this.hideOverlay();
    this.activePage = 'setup';
    this.app.classList.remove('is-session');
    this.sessionRoot.classList.remove('is-active');
    let state: SetupState;
    if (context === 'championship') {
      const champ = this.save.championship;
      if (!champ || champ.roundIndex >= TRACKS.length) { this.openSeason(); return; }
      const trackId = TRACKS[champ.roundIndex].id;
      const weather = preset?.weather ?? (champ.weatherMode === 'wet' ? 'wet' : 'dry');
      state = {
        context: 'championship',
        trackId,
        playerDriverId: champ.playerDriverId,
        format: preset?.format ?? champ.format,
        distanceKey: preset?.distanceKey ?? keyForFraction(champ.distance),
        weather,
        strictness: this.save.settings.strictness,
        pace: this.save.settings.pace,
        assists: this.save.settings.assists,
        startTyre: validTyre(weather, preset?.startTyre ?? (weather === 'wet' ? 'I' : 'M')),
      };
    } else {
      const base = this.setupMemory ? { ...this.setupMemory } : this.defaultStandaloneSetup();
      state = {
        ...base,
        context: 'standalone',
        trackId: this.save.favouriteTrackId || base.trackId,
        playerDriverId: this.save.favouriteDriverId || base.playerDriverId,
        strictness: this.save.settings.strictness,
        pace: this.save.settings.pace,
        assists: this.save.settings.assists,
        ...(preset ?? {}),
      };
      if (!TRACK_MAP[state.trackId]) state.trackId = TRACKS[0].id;
      if (!DRIVER_MAP[state.playerDriverId]) state.playerDriverId = DRIVERS[0].id;
      state.startTyre = validTyre(state.weather, state.startTyre);
    }
    const callbacks: SetupCallbacks = {
      onBack: () => {
        this.audio.uiBack();
        if (context === 'championship') this.openSeason(); else this.openMenu();
      },
      onChange: (next) => {
        this.setupMemory = { ...next };
        if (next.context === 'standalone') {
          this.save.favouriteTrackId = next.trackId;
          this.save.favouriteDriverId = next.playerDriverId;
        }
        this.save.settings.strictness = next.strictness;
        this.save.settings.pace = next.pace;
        this.save.settings.assists = next.assists;
        persistSave(this.save);
      },
      onStart: (next) => {
        this.audio.uiConfirm();
        this.setupMemory = { ...next };
        this.startSessionFromSetup(next);
      },
      getBest: (trackId) => {
        const b = this.save.bestLaps[trackId];
        return b ? { time: b.time, compound: b.compound, driverId: b.driverId } : null;
      },
      championshipRound: context === 'championship' && this.save.championship ? this.save.championship.roundIndex + 1 : undefined,
    };
    const screen = new SetupScreen(this.screenRoot, state, callbacks);
    this.pageCleanup = () => screen.destroy();
  }

  // ───────────────────────────── Season hub ─────────────────────────────

  private openSeason(): void {
    this.endPage();
    this.hideOverlay();
    this.activePage = 'season';
    this.app.classList.remove('is-session');
    this.sessionRoot.classList.remove('is-active');
    const page = new SeasonPage(this.screenRoot, this.save, {
      onBack: () => { this.audio.uiBack(); this.openMenu(); },
      onEnterRound: () => { this.audio.uiConfirm(); this.openSetup('championship'); },
      onCreateSeason: (pending: SeasonPending) => {
        this.audio.uiConfirm();
        this.save.championship = createChampionship(pending.driverId, pending.format, pending.distance, pending.weather);
        this.save.favouriteDriverId = pending.driverId;
        persistSave(this.save);
        this.openSeason();
      },
      onResetSeason: () => {
        this.audio.uiBack();
        this.save.championship = null;
        persistSave(this.save);
        this.openSeason();
      },
      onOpenRaceForTrack: () => { /* reserved for future calendar quick-launch */ },
    });
    this.pageCleanup = () => page.destroy();
  }

  // ───────────────────────────── Session lifecycle ─────────────────────────────

  private allDriverIds(): string[] {
    return DRIVERS.map((d) => d.id);
  }

  private newFlowFromSetup(state: SetupState): SessionFlow {
    const track = TRACK_MAP[state.trackId] ?? TRACKS[0];
    const weather = state.weather;
    const laps = lapsForDistance(track, state.distanceKey);
    const sprint = isSprintDistance(state.distanceKey, state.context);
    const mandatoryPit = mandatoryPitFor(weather, laps, sprint);
    const seed = `${track.id}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    return {
      context: state.context,
      trackId: track.id,
      playerDriverId: state.playerDriverId,
      format: state.format,
      distanceKey: state.distanceKey,
      laps,
      sprint,
      mandatoryPit,
      weather,
      strictness: state.strictness,
      pace: state.pace,
      assists: state.assists,
      startTyre: validTyre(weather, state.startTyre),
      scoring: sprint ? 'sprint' : 'points',
      seed,
      mode: state.format === 'weekend' ? 'quali' : 'race',
      segment: 0,
      sessionLabel: sprint ? 'SPRINT' : 'RACE',
      grid: [],
      gridSource: 'simulated qualifying',
      quali: state.format === 'weekend' ? { activeDrivers: this.allDriverIds() } : undefined,
      qualiNonce: 0,
      raceNonce: 0,
      latest: null,
      finished: false,
      paused: false,
    };
  }

  private startSessionFromSetup(state: SetupState): void {
    const flow = this.newFlowFromSetup(state);
    if (state.format === 'weekend') {
      this.session = flow;
      this.beginQualiSegment(flow, 0, this.allDriverIds());
      return;
    }
    // Quick race: simulated qualifying sets the grid.
    const track = buildTrack(flow.trackId);
    const sim = simulateStartingGrid(track, flow.weather, flow.pace, flow.seed);
    flow.grid = sim.order;
    flow.gridTimes = sim.times;
    flow.gridSource = 'simulated qualifying';
    flow.sessionLabel = flow.sprint ? 'SPRINT' : 'RACE';
    this.session = flow;
    this.mountRaceEngine(flow);
    this.showPreRaceOverlay(flow);
  }

  private ensureSessionShell(): void {
    if (this.hud) return;
    this.sessionRoot.innerHTML = `
      <canvas id="game-canvas" class="game-canvas" aria-label="Race circuit seen from above"></canvas>
      <div class="session-vignette" aria-hidden="true"></div>
      ${hudMarkup()}`;
    this.hud = new Hud(this.sessionRoot, {
      layout: this.save.settings.hudLayout,
      onSaveLayout: (layout) => {
        this.save.settings.hudLayout = layout;
        persistSave(this.save);
      },
      onEditDone: () => {
        // Back to the pause menu, so the player can resume when the HUD is ready.
        this.showPauseOverlay();
      },
    });
    this.input = new InputManager(this.sessionRoot, {
      onPause: () => this.togglePause(),
      onCamera: () => this.toggleCamera(),
      onCycleTyre: () => { if (this.engine) { this.engine.cycleNextTyre(1); this.audio.fx('radio'); } },
      onPit: () => { if (this.engine) { this.engine.togglePitRequest(); this.audio.fx('radio'); } },
    });
    byId('hud-pause').addEventListener('click', () => this.togglePause());
    byId('hud-camera').addEventListener('click', () => this.toggleCamera());
    byId('strat-tyre').addEventListener('click', () => { if (this.engine) { this.engine.cycleNextTyre(1); this.audio.fx('radio'); } });
    byId('strat-pit').addEventListener('click', () => { if (this.engine) this.engine.togglePitRequest(); });
  }

  private destroyEngine(): void {
    this.input?.detach();
    if (this.engine) {
      try { this.engine.destroy(); } catch { /* renderer already gone */ }
      this.engine = null;
    }
    this.audio.update(null);
    if (this.gamepadRaf) { cancelAnimationFrame(this.gamepadRaf); this.gamepadRaf = 0; }
  }

  private mountEngine(flow: SessionFlow, config: EngineConfig): RaceEngine {
    this.destroyEngine();
    this.ensureSessionShell();
    this.activePage = 'session';
    this.app.classList.add('is-session');
    this.sessionRoot.classList.add('is-active');
    this.hud!.prepare(config.trackId, true);
    this.hud!.setPausedLook(false);
    const engine = new RaceEngine(byId<HTMLCanvasElement>('game-canvas'), config, {
      onSnapshot: (snap) => {
        if (this.session !== flow) return;
        flow.latest = snap;
        this.hud?.update(snap);
        this.audio.update(snap);
        this.input?.poll();
        // The pit wall mechanic reads new radio calls aloud (browser voice, no data sent).
        for (const m of snap.messages) {
          if (m.id > this.lastSpokenId) {
            this.lastSpokenId = m.id;
            const key = m.speaker === 'control' && (m.tone === 'flag' || m.tone === 'penalty');
            if (!snap.paused && (m.speaker === 'mechanic' || key)) this.audio.speak(m.text);
          }
        }
      },
      onQualiEnd: (result) => {
        if (this.session !== flow) return;
        this.handleQualiEnd(flow, result);
      },
      onRaceFinish: (result) => {
        if (this.session !== flow) return;
        this.handleRaceFinish(flow, result);
      },
      onFx: (kind: FxKind, strength?: number) => {
        if (this.session !== flow) return;
        if (kind === 'countdown') {
          if (strength && strength > 0) this.audio.fx('radio');
        } else {
          this.audio.fx(kind, strength ?? 1);
        }
      },
    });
    this.engine = engine;
    if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
      (window as unknown as { __f26?: { app: unknown; engine: RaceEngine } }).__f26 = { app: this, engine };
    }
    this.input!.attach(engine, false);
    this.lastSpokenId = 0;
    this.hud!.show();
    engine.start();
    return engine;
  }

  private raceConfig(flow: SessionFlow): EngineConfig {
    return {
      mode: 'race',
      trackId: flow.trackId,
      playerDriverId: flow.playerDriverId,
      weather: flow.weather,
      strictness: flow.strictness,
      pace: flow.pace,
      assists: flow.assists,
      totalLaps: flow.laps,
      grid: flow.grid,
      mandatoryPit: flow.mandatoryPit,
      startTyre: flow.startTyre,
      scoring: flow.scoring,
      isSprintRace: flow.sprint,
      sessionLabel: flow.sessionLabel,
      seed: `${flow.seed}-race-${flow.raceNonce}`,
      camera: this.save.settings.camera,
      racingLine: this.save.settings.racingLine,
    };
  }

  private mountRaceEngine(flow: SessionFlow): void {
    flow.mode = 'race';
    flow.finished = false;
    flow.result = undefined;
    flow.paused = false;
    this.mountEngine(flow, this.raceConfig(flow));
  }

  // ───────────────────────────── Qualifying ─────────────────────────────

  private beginQualiSegment(flow: SessionFlow, segment: 0 | 1 | 2, activeDrivers: string[], restart = false): void {
    const track = TRACK_MAP[flow.trackId] ?? TRACKS[0];
    const duration = QUALI_DURATIONS[segment];
    const cutLine = segment === 2 ? null : QUALI_CUT_LINES[segment];
    if (restart) flow.qualiNonce += 1;
    const segSeed = `${flow.seed}-q${segment}${restart ? `-r${flow.qualiNonce}` : ''}`;
    const plan = createQualiPlan(buildTrack(flow.trackId), activeDrivers, flow.weather, flow.pace, segment, duration, segSeed, flow.playerDriverId);
    flow.mode = 'quali';
    flow.segment = segment;
    flow.finished = false;
    flow.result = undefined;
    flow.paused = false;
    flow.sessionLabel = `QUALIFYING Q${segment + 1}`;
    if (!flow.quali) flow.quali = { activeDrivers };
    flow.quali.activeDrivers = [...activeDrivers];
    this.session = flow;
    const config: EngineConfig = {
      mode: 'quali',
      trackId: flow.trackId,
      playerDriverId: flow.playerDriverId,
      weather: flow.weather,
      strictness: flow.strictness,
      pace: flow.pace,
      assists: flow.assists,
      totalLaps: 0,
      scoring: 'none',
      sessionLabel: flow.sessionLabel,
      seed: segSeed,
      quali: { segment, duration, activeDrivers, plan },
      camera: this.save.settings.camera,
      racingLine: this.save.settings.racingLine,
    };
    this.mountEngine(flow, config);
    this.setOverlay('quali-intro', qualiIntroMarkup({
      track,
      segment,
      duration,
      cars: activeDrivers.length,
      cutLine,
      playerDriverId: flow.playerDriverId,
      weather: flow.weather,
      strictness: flow.strictness,
    }));
  }

  private handleQualiEnd(flow: SessionFlow, result: QualiSegmentResult): void {
    this.input?.setEnabled(false);
    const q = flow.quali!;
    const track = TRACK_MAP[flow.trackId] ?? TRACKS[0];
    if (result.segment === 0) { q.q1 = result; q.q2 = undefined; q.q3 = undefined; }
    else if (result.segment === 1) { q.q2 = result; q.q3 = undefined; }
    else q.q3 = result;

    if (result.segment < 2 && result.advanced) {
      const nextSeg = (result.segment + 1) as 1 | 2;
      this.qualiAction = { type: 'segment', segment: nextSeg };
      this.setOverlay('quali-result', qualiResultMarkup({
        track,
        segment: result.segment,
        rows: result.rows,
        playerDriverId: flow.playerDriverId,
        playerPosition: result.playerPosition,
        cutLine: result.cutLine,
        playerAdvanced: true,
        final: false,
        nextLabel: `START Q${nextSeg + 1}`,
        context: flow.context,
      }));
      return;
    }

    // Final classification: either the player was eliminated early, or Q3 just finished.
    let finalRows: QualiRow[];
    if (result.segment < 2) {
      const sim = completeGridAfterElimination(
        buildTrack(flow.trackId), flow.weather, flow.pace, flow.seed,
        flow.playerDriverId, result.segment, result.rows, result.times,
      );
      flow.grid = sim.order;
      flow.gridTimes = sim.times;
      finalRows = this.rowsFromOrder(sim.order, sim.times);
    } else {
      finalRows = this.finalRowsFromSegments(flow);
      flow.grid = finalRows.map((r) => r.driverId);
      flow.gridTimes = Object.fromEntries(finalRows.map((r) => [r.driverId, r.bestLap]));
    }
    flow.gridSource = 'live qualifying';
    const playerRow = finalRows.find((r) => r.driverId === flow.playerDriverId);
    this.qualiAction = { type: 'grid' };
    this.setOverlay('quali-result', qualiResultMarkup({
      track,
      segment: result.segment,
      rows: finalRows,
      playerDriverId: flow.playerDriverId,
      playerPosition: playerRow?.position ?? result.playerPosition,
      cutLine: null,
      playerAdvanced: true,
      final: true,
      nextLabel: 'CONTINUE TO STARTING GRID',
      context: flow.context,
    }));
  }

  private rowsFromOrder(order: string[], times: Record<string, number | null>): QualiRow[] {
    const pole = order.length ? times[order[0]] ?? null : null;
    return order.map((id, i) => {
      const d = DRIVER_MAP[id];
      const t = times[id] ?? null;
      return {
        driverId: id,
        teamId: d?.teamId ?? '',
        position: i + 1,
        bestLap: t,
        gap: t != null && pole != null ? t - pole : null,
        laps: 0,
      };
    });
  }

  private finalRowsFromSegments(flow: SessionFlow): QualiRow[] {
    const q = flow.quali!;
    const q3 = q.q3?.rows ?? [];
    const q2Out = (q.q2?.rows ?? []).slice(10);
    const q1Out = (q.q1?.rows ?? []).slice(16);
    const combined: QualiRow[] = [...q3, ...q2Out, ...q1Out].map((r) => ({ ...r }));
    const seen = new Set<string>();
    const unique = combined.filter((r) => (seen.has(r.driverId) ? false : (seen.add(r.driverId), true)));
    // Defensive fallback: make sure all 22 drivers exist in the final list.
    for (const d of DRIVERS) {
      if (!seen.has(d.id)) unique.push({ driverId: d.id, teamId: d.teamId, position: unique.length + 1, bestLap: null, gap: null, laps: 0 });
    }
    const pole = unique[0]?.bestLap ?? null;
    return unique.slice(0, 22).map((r, i) => ({
      ...r,
      position: i + 1,
      gap: r.bestLap != null && pole != null ? r.bestLap - pole : null,
    }));
  }

  private restartCurrentQuali(flow: SessionFlow): void {
    const seg = flow.segment;
    const q = flow.quali;
    if (!q) return;
    let active: string[];
    if (seg === 0) {
      active = this.allDriverIds();
      q.q1 = undefined; q.q2 = undefined; q.q3 = undefined;
    } else if (seg === 1) {
      active = q.q1?.advancingDriverIds ?? this.allDriverIds();
      q.q2 = undefined; q.q3 = undefined;
    } else {
      active = q.q2?.advancingDriverIds ?? q.q1?.advancingDriverIds ?? this.allDriverIds();
      q.q3 = undefined;
    }
    this.hideOverlay();
    this.beginQualiSegment(flow, seg, active, true);
  }

  // ───────────────────────────── Overlays ─────────────────────────────

  private preRaceArgs(flow: SessionFlow) {
    const track = TRACK_MAP[flow.trackId] ?? TRACKS[0];
    return {
      track,
      sessionLabel: flow.sessionLabel,
      grid: flow.grid,
      gridTimes: flow.gridTimes,
      playerDriverId: flow.playerDriverId,
      weather: flow.weather,
      laps: flow.laps,
      sprint: flow.sprint,
      mandatoryPit: flow.mandatoryPit,
      startTyre: flow.startTyre,
      strictness: flow.strictness,
      pace: flow.pace,
      assists: flow.assists,
      context: flow.context,
      gridSource: flow.gridSource,
    };
  }

  private showPreRaceOverlay(flow: SessionFlow): void {
    this.setOverlay('grid', preRaceMarkup(this.preRaceArgs(flow)));
  }

  private showPauseOverlay(): void {
    const flow = this.session;
    if (!flow) return;
    const track = TRACK_MAP[flow.trackId] ?? TRACKS[0];
    const snap = flow.latest;
    this.setOverlay('pause', pauseMarkup({
      track,
      mode: flow.mode,
      sessionLabel: snap?.sessionLabel ?? flow.sessionLabel,
      position: snap?.playerPosition ?? 1,
      lap: snap?.currentLap ?? 1,
      lapsTotal: snap?.totalLaps ?? flow.laps,
      remainingTime: snap?.remainingTime ?? 0,
      phase: snap?.phase ?? 'racing',
      settings: this.save.settings,
      context: flow.context,
    }));
  }

  private resumeRace(): void {
    if (!this.engine) return;
    this.hud?.setEditMode(false);
    if (this.engine.paused) this.engine.setPaused(false);
    this.hideOverlay();
    this.hud?.setPausedLook(false);
    this.input?.setEnabled(true);
    this.engine.emitSnapshot();
    this.audio.unlock();
  }

  private togglePause = (): void => {
    if (!this.engine || !this.session) return;
    if (this.hud?.isEditingHud) return;
    if (this.overlayType === 'pause') { this.resumeRace(); return; }
    if (this.overlayType !== null) return;
    const phase = this.engine.phase;
    if (phase !== 'racing' && phase !== 'lights') return;
    this.engine.setPaused(true);
    this.input?.setEnabled(false);
    this.hud?.setPausedLook(true);
    this.showPauseOverlay();
  };

  private toggleCamera(): void {
    if (!this.engine) return;
    const next: CameraMode = this.engine.cameraMode === 'chase' ? 'north' : 'chase';
    this.engine.setCameraMode(next);
    this.save.settings.camera = next;
    persistSave(this.save);
    this.toast(`Camera: ${next === 'chase' ? 'Chase' : 'North'}`);
  }

  private restartFromPause(): void {
    const flow = this.session;
    if (!flow) return;
    this.hud?.setPausedLook(false);
    this.hideOverlay();
    if (flow.mode === 'race') {
      flow.raceNonce += 1;
      this.mountRaceEngine(flow);
      this.showPreRaceOverlay(flow);
    } else {
      this.restartCurrentQuali(flow);
    }
  }

  private setupStateFromFlow(flow: SessionFlow): SetupState {
    return {
      context: flow.context,
      trackId: flow.trackId,
      playerDriverId: flow.playerDriverId,
      format: flow.format,
      distanceKey: flow.distanceKey,
      weather: flow.weather,
      strictness: flow.strictness,
      pace: flow.pace,
      assists: flow.assists,
      startTyre: validTyre(flow.weather, flow.startTyre),
    };
  }

  private endSession(): void {
    this.destroyEngine();
    this.hideOverlay();
    this.hud?.setEditMode(false);
    this.hud?.hide();
    this.hud?.setPausedLook(false);
    this.sessionRoot.classList.remove('is-active');
    this.app.classList.remove('is-session');
    this.session = null;
    this.qualiAction = null;
  }

  private quitToSetup(): void {
    const flow = this.session;
    if (!flow) { this.endSession(); this.openMenu(); return; }
    const context = flow.context;
    const preset = this.setupStateFromFlow(flow);
    this.endSession();
    this.openSetup(context, preset);
  }

  // ───────────────────────────── Race finish ─────────────────────────────

  private handleRaceFinish(flow: SessionFlow, result: SessionResult): void {
    this.input?.setEnabled(false);
    flow.finished = true;
    flow.result = result;
    const track = TRACK_MAP[flow.trackId] ?? TRACKS[0];
    const playerRow = result.classification.find((c) => c.driverId === flow.playerDriverId);
    let newBest = false;
    if (playerRow?.bestLap != null && playerRow.status !== 'dsq') {
      const prev = this.save.bestLaps[flow.trackId];
      if (!prev || playerRow.bestLap < prev.time) {
        const snap = flow.latest;
        const compound: Compound = snap?.player.tyre ?? flow.startTyre;
        this.save.bestLaps[flow.trackId] = { time: playerRow.bestLap, driverId: flow.playerDriverId, compound };
        newBest = true;
      }
    }
    if (flow.context === 'championship') {
      const champ = this.save.championship;
      if (champ && !champ.results.some((r) => r.round === track.round)) {
        const round: RoundResult = {
          round: track.round,
          trackId: flow.trackId,
          weather: flow.weather,
          distanceLabel: distanceSummary(flow.distanceKey, flow.laps, flow.sprint),
          laps: flow.laps,
          classification: result.classification,
          fastestLap: result.fastestLap,
          sprintClassification: null,
        };
        champ.results.push(round);
        champ.roundIndex = Math.min(TRACKS.length, champ.roundIndex + 1);
        champ.format = flow.format;
        champ.distance = distanceFraction(flow.distanceKey);
        champ.weatherMode = flow.weather;
      }
    }
    persistSave(this.save);
    const html = raceResultsMarkup({
      result,
      track,
      context: flow.context,
      championship: flow.context === 'championship' ? this.save.championship : null,
    });
    const pos = playerRow?.position ?? result.playerPosition;
    const podium = pos <= 3 && !result.dsq && playerRow?.status !== 'dnf';
    this.setOverlay('results', html + (podium ? confettiMarkup() : ''));
    if (newBest) window.setTimeout(() => this.toast(`New personal best at ${track.shortName}: ${formatLapTime(playerRow?.bestLap)}`), 500);
  }

  // ───────────────────────────── Overlay click handling ─────────────────────────────

  private onOverlayClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const actionEl = target.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action!;
    const type = this.overlayType;

    if (type === 'settings') {
      switch (action) {
        case 'close-settings':
          this.audio.uiClick();
          this.closeSettings();
          break;
        case 'settings-sound':
          this.save.settings.sound = !this.save.settings.sound;
          this.audio.setEnabled(this.save.settings.sound);
          this.audio.uiClick();
          persistSave(this.save);
          this.renderSettings();
          break;
        case 'settings-voice':
          this.save.settings.voice = !this.save.settings.voice;
          this.audio.setVoice(this.save.settings.voice);
          this.audio.uiClick();
          persistSave(this.save);
          this.renderSettings();
          break;
        case 'settings-racing-line':
          this.save.settings.racingLine = !this.save.settings.racingLine;
          this.audio.uiClick();
          persistSave(this.save);
          this.renderSettings();
          break;
        case 'settings-camera':
          this.save.settings.camera = (actionEl.dataset.value as CameraMode) ?? 'chase';
          this.audio.uiClick();
          persistSave(this.save);
          this.renderSettings();
          break;
        case 'settings-strictness':
          this.save.settings.strictness = (actionEl.dataset.value as Strictness) ?? 'standard';
          this.audio.uiClick();
          persistSave(this.save);
          this.renderSettings();
          break;
        case 'settings-pace':
          this.save.settings.pace = (actionEl.dataset.value as Pace) ?? 'easy';
          this.audio.uiClick();
          persistSave(this.save);
          this.renderSettings();
          break;
        case 'settings-assists':
          this.save.settings.assists = (actionEl.dataset.value as Assists) ?? 'full';
          this.audio.uiClick();
          persistSave(this.save);
          this.renderSettings();
          break;
        case 'settings-reset-save': {
          if (!this.settingsResetArmed) {
            this.settingsResetArmed = true;
            actionEl.textContent = 'CLICK AGAIN TO CONFIRM';
            actionEl.classList.add('is-confirming');
            window.clearTimeout(this.settingsResetTimer);
            this.settingsResetTimer = window.setTimeout(() => {
              this.settingsResetArmed = false;
              if (actionEl.isConnected) {
                actionEl.textContent = 'RESET SAVED DATA';
                actionEl.classList.remove('is-confirming');
              }
            }, 3200);
          } else {
            this.settingsResetArmed = false;
            window.clearTimeout(this.settingsResetTimer);
            this.save.bestLaps = {};
            this.save.championship = null;
            persistSave(this.save);
            this.audio.uiBack();
            this.renderSettings();
            this.toast('Saved laps and championship data cleared.');
          }
          break;
        }
      }
      return;
    }

    if (type === 'legal') {
      if (action === 'close-legal') {
        this.audio.uiClick();
        this.hideOverlay();
      }
      return;
    }

    if (type === 'grid') {
      const flow = this.session;
      if (!flow) return;
      if (action === 'pick-start-tyre') {
        const tyre = actionEl.dataset.tyre as Compound;
        if (tyre && TYRES[tyre]) {
          flow.startTyre = validTyre(flow.weather, tyre);
          this.audio.uiClick();
          // Rebuild the pre-start engine so the car starts on the chosen compound.
          this.destroyEngine();
          this.mountEngine(flow, this.raceConfig(flow));
          this.overlayRoot.querySelectorAll<HTMLElement>('.tyre-pick').forEach((el) => {
            const sel = el.dataset.tyre === flow.startTyre;
            el.classList.toggle('is-selected', sel);
            el.setAttribute('aria-pressed', String(sel));
          });
          this.drawOverlayPreviews();
        }
        return;
      }
      if (action === 'start-race') {
        this.audio.unlock();
        this.audio.uiConfirm();
        this.hideOverlay(false);
        this.input?.setEnabled(true);
        this.engine?.go();
        return;
      }
      if (action === 'back-to-setup') {
        this.audio.uiBack();
        this.quitToSetup();
        return;
      }
      return;
    }

    if (type === 'quali-intro') {
      if (action === 'start-quali') {
        this.audio.unlock();
        this.audio.uiConfirm();
        this.hideOverlay(false);
        this.input?.setEnabled(true);
        this.engine?.go();
      } else if (action === 'back-to-setup') {
        this.audio.uiBack();
        this.quitToSetup();
      }
      return;
    }

    if (type === 'quali-result') {
      const flow = this.session;
      if (!flow) return;
      if (action === 'quali-continue') {
        this.audio.uiClick();
        if (this.qualiAction?.type === 'segment') {
          const seg = this.qualiAction.segment;
          const q = flow.quali!;
          const active = seg === 1 ? q.q1?.advancingDriverIds ?? [] : q.q2?.advancingDriverIds ?? [];
          this.hideOverlay();
          this.beginQualiSegment(flow, seg, active);
        } else if (this.qualiAction?.type === 'grid') {
          this.hideOverlay();
          flow.mode = 'race';
          flow.sessionLabel = flow.sprint ? 'SPRINT' : 'RACE';
          this.mountRaceEngine(flow);
          this.showPreRaceOverlay(flow);
        }
      } else if (action === 'quali-restart') {
        this.audio.uiBack();
        this.restartCurrentQuali(flow);
      }
      return;
    }

    if (type === 'pause') {
      const flow = this.session;
      if (!flow || !this.engine) return;
      switch (action) {
        case 'resume':
          this.audio.uiClick();
          this.resumeRace();
          break;
        case 'restart-session':
          this.audio.uiClick();
          this.restartFromPause();
          break;
        case 'edit-hud':
          this.audio.uiClick();
          this.hideOverlay();
          this.hud?.setPausedLook(true);
          this.hud?.setEditMode(true);
          break;
        case 'retire-race':
          this.audio.uiBack();
          this.resumeRace();
          this.engine?.retirePlayer();
          break;
        case 'quit-menu':
          this.audio.uiBack();
          this.hud?.setPausedLook(false);
          this.endSession();
          this.openMenu();
          break;
        case 'pause-pace': {
          const next = actionEl.dataset.value as Pace | undefined;
          if (!next) break;
          this.save.settings.pace = next;
          if (this.session) this.session.pace = next;
          this.engine.setPace(next);
          this.audio.uiClick();
          persistSave(this.save);
          this.showPauseOverlay();
          break;
        }
        case 'pause-assists': {
          const next = actionEl.dataset.value as Assists | undefined;
          if (!next) break;
          this.save.settings.assists = next;
          if (this.session) this.session.assists = next;
          this.engine.setAssists(next);
          this.audio.uiClick();
          persistSave(this.save);
          this.showPauseOverlay();
          break;
        }
      }
      return;
    }

    if (type === 'results') {
      const flow = this.session;
      if (!flow) return;
      switch (action) {
        case 'race-again':
          if (flow.context !== 'standalone') return;
          this.audio.uiConfirm();
          flow.raceNonce += 1;
          this.hideOverlay();
          this.mountRaceEngine(flow);
          this.showPreRaceOverlay(flow);
          break;
        case 'back-to-setup':
          this.audio.uiBack();
          this.quitToSetup();
          break;
        case 'next-round': {
          this.audio.uiConfirm();
          this.endSession();
          const champ = this.save.championship;
          if (champ && champ.roundIndex < TRACKS.length) this.openSetup('championship');
          else this.openSeason();
          break;
        }
        case 'season-hub':
          this.audio.uiClick();
          this.endSession();
          this.openSeason();
          break;
        case 'quit-menu':
          this.audio.uiBack();
          this.endSession();
          this.openMenu();
          break;
      }
    }
  }
}
