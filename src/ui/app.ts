import { loadSave, persistSave, type SaveData, type RoundResult, type Pace, type Assists, type Incidents, type CameraMode, type SessionClassificationRow, type LapGhost } from '../core/storage';
import { DRIVERS } from '../data/teams';
import { TRACKS, type TrackDef } from '../data/tracks';
import { resolveTrackDef } from '../game/customTracks';
import { CUSTOM_DRIVER_ID, customTeam, isCustomDriverId, resolveDriver, resolveTeam, rosterDrivers, sanitizeCustomCar, type CarCustomization } from '../game/customization';
import { advanceDevelopment, developmentPaceDeltas, developmentReliability, ensureDevelopment, spendUpgrade, type UpgradeKey } from '../game/development';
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
import { GaragePage } from './garagePage';
import { MapBuilderPage } from './mapBuilderPage';
import { RaceEngine, type FxKind } from '../game/engine';
import { GameAudio } from './audio';
import { Hud, hudMarkup } from './hud';
import { InputManager } from './input';
import { menuMarkup, discordMarkup, discordFallbackMarkup, renderDiscordWidget, DISCORD_WIDGET_API, drawMenuPreview, type DiscordWidgetData } from './menuPage';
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
import { formatLapTime, escapeHtml } from '../core/format';
import { AuthManager } from '../net/auth';
import { submitTrackTimeLap, fetchTrackTimeRank } from '../net/leaderboard';
import { minimumLapTimeForCircuit } from '../game/antiCheat';
import type { RaceStart, OnlineRoom, RivalState, RivalFinish } from '../net/online';
import { AccountPage } from './accountPage';
import { TrackTimePage } from './trackTimePage';
import { OnlinePage } from './onlinePage';
import { trackTimeResultMarkup, onlineResultsMarkup, type OnlineResultRow } from './extraOverlays';

type OverlayType = 'settings' | 'legal' | 'discord' | 'grid' | 'quali-intro' | 'quali-result' | 'pause' | 'results' | 'tracktime-result' | 'online-results' | null;
type FlowKind = 'race' | 'timetrial' | 'online';

interface QualiFlowState {
  q1?: QualiSegmentResult;
  q2?: QualiSegmentResult;
  q3?: QualiSegmentResult;
  activeDrivers: string[];
}

interface OnlineFinish {
  finishTime: number | null;
  bestLap: number | null;
  retired: boolean;
  lapsCompleted: number;
}

interface OnlineFlowState {
  room: OnlineRoom;
  start: RaceStart;
  myUserId: string;
  rivals: Map<string, RivalState>;
  finishes: Map<string, RivalFinish>;
  lastSendAt: number;
  localFinish: OnlineFinish | null;
  sentFinish: boolean;
}

interface SessionFlow {
  kind: FlowKind;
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
  incidents: Incidents;
  startTyre: Compound;
  scoring: 'points' | 'sprint' | 'none';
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
  online?: OnlineFlowState;
  /** Track Time auto-save: laps already checked and the best lap already sent to the leaderboard. */
  ttSeenLaps?: number;
  ttNewBest?: boolean;
  ttSubmittedBest?: number | null;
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
  private activePage: 'menu' | 'setup' | 'season' | 'session' | 'account' | 'tracktime' | 'online' | 'garage' | 'mapbuilder' = 'menu';
  private setupMemory: SetupState | null = null;

  private session: SessionFlow | null = null;
  private overlayType: OverlayType = null;
  private qualiAction: QualiAction = null;
  private settingsResetArmed = false;
  private settingsResetTimer = 0;
  private gamepadRaf = 0;
  private menuPreviewDriver = '';
  private menuPreviewSize = '';
  private menuResizeRaf = 0;
  private menuAuthSig = '';
  private lastSpokenId = 0;
  private auth = new AuthManager();
  private accountReturn: 'menu' | 'tracktime' | 'online' = 'menu';
  private ttResultToken = 0;
  private onlinePanelKey = '';
  private discordTimer = 0;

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
      } else if (e.code === 'Escape' && (this.overlayType === 'legal' || this.overlayType === 'discord')) {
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
    this.auth.onChange((state) => {
      // Rebuild the menu only when the account label really changes. Firebase can send
      // several updates while the page opens, and each rebuild costs a full repaint.
      if (this.activePage === 'menu' && this.accountSig(state.user?.username ?? null, state.configured) !== this.menuAuthSig) this.openMenu();
      if (state.redirectError) {
        this.toast(state.redirectError);
        this.auth.clearRedirectError();
      }
    });
    this.openMenu();
    void this.auth.init();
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

  private accountSig(username: string | null | undefined, configured: boolean): string {
    return `${username ?? ''}|${configured ? '1' : '0'}`;
  }

  private onGlobalResize = (): void => {
    // Menu showroom preview follows its container, at most once per animation frame.
    if (this.activePage !== 'menu' || this.menuResizeRaf) return;
    this.menuResizeRaf = requestAnimationFrame(() => {
      this.menuResizeRaf = 0;
      if (this.activePage !== 'menu') return;
      const canvas = document.getElementById('menu-car-preview') as HTMLCanvasElement | null;
      if (!canvas) return;
      const size = `${canvas.clientWidth}x${canvas.clientHeight}`;
      if (size === this.menuPreviewSize) return;
      this.menuPreviewSize = size;
      drawMenuPreview(canvas, this.menuPreviewDriver || this.save.favouriteDriverId, this.save.customCar);
    });
  };

  // ───────────────────────────── Page navigation ─────────────────────────────

  private endPage(): void {
    this.pageCleanup?.();
    this.pageCleanup = null;
    this.screenRoot.innerHTML = '';
  }

  private hideOverlay(immediate = true): void {
    window.clearInterval(this.discordTimer);
    this.discordTimer = 0;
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
      const customCar = this.effectiveCustomCar(flow);
      const d = resolveDriver(id, customCar) ?? DRIVERS[0];
      const t = resolveTeam(d.teamId, customCar) ?? customTeam(customCar);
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
    this.menuPreviewSize = '';
    const username = this.auth.state.user?.username ?? null;
    const configured = this.auth.state.configured;
    this.menuAuthSig = this.accountSig(username, configured);
    this.screenRoot.innerHTML = menuMarkup(this.save, { username, configured });
    const page = this.screenRoot.querySelector<HTMLElement>('.page-menu')!;
    page.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('#btn-race')) { this.audio.uiClick(); this.openSetup('standalone'); return; }
      if (target.closest('#btn-account')) { this.audio.uiClick(); this.openAccount('login'); return; }
      if (target.closest('#btn-tracktime')) { this.audio.uiClick(); this.openTrackTime(); return; }
      if (target.closest('#btn-online')) { this.audio.uiClick(); this.openOnline(); return; }
      if (target.closest('#btn-season')) { this.audio.uiClick(); this.openSeason(); return; }
      if (target.closest('#btn-garage')) { this.audio.uiClick(); this.openGarage(); return; }
      if (target.closest('#btn-mapbuilder')) { this.audio.uiClick(); this.openMapBuilder(); return; }
      if (target.closest('#btn-settings')) { this.audio.uiClick(); this.openSettings(); return; }
      if (target.closest('#btn-legal')) {
        this.audio.uiClick();
        this.openLegal();
        return;
      }
      if (target.closest('#btn-discord')) {
        this.audio.uiClick();
        this.openDiscord();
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
      drawMenuPreview(canvas, this.menuPreviewDriver, this.save.customCar);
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

  private openAccount(initialMode: 'login' | 'signup' = 'login', from: 'menu' | 'tracktime' | 'online' = 'menu'): void {
    this.endPage();
    this.hideOverlay();
    this.activePage = 'account';
    this.accountReturn = from;
    this.app.classList.remove('is-session');
    this.sessionRoot.classList.remove('is-active');
    const page = new AccountPage(this.screenRoot, this.auth, {
      onBack: () => { this.audio.uiBack(); this.handleAccountBack(); },
      onAuthChanged: () => { /* The account page shows the logged-in card itself. */ },
    }, initialMode);
    this.pageCleanup = () => page.destroy();
  }

  private handleAccountBack(): void {
    if (this.accountReturn === 'tracktime') this.openTrackTime();
    else if (this.accountReturn === 'online') this.openOnline();
    else this.openMenu();
  }

  /** The custom car that belongs to a session (season snapshot first, then the garage). */
  private effectiveCustomCar(flow?: SessionFlow | null): CarCustomization | undefined {
    if (flow?.context === 'championship') return this.save.championship?.customCar ?? this.save.customCar;
    return this.save.customCar;
  }

  /** Only a session where the player drives the custom team adds the 23rd car. */
  private sessionCustomCar(flow?: SessionFlow | null): CarCustomization | undefined {
    if (flow && !isCustomDriverId(flow.playerDriverId)) return undefined;
    return this.effectiveCustomCar(flow);
  }

  private paceDeltasFor(flow?: SessionFlow | null): Record<string, number> | undefined {
    if (flow?.context !== 'championship') return undefined;
    return developmentPaceDeltas(this.save.championship);
  }

  private reliabilityFor(flow?: SessionFlow | null): Record<string, number> | undefined {
    if (flow?.context !== 'championship') return undefined;
    return developmentReliability(this.save.championship);
  }

  private resolveTrack(trackId: string): TrackDef {
    return resolveTrackDef(trackId, this.save.customTracks) ?? TRACKS[0];
  }

  private driverIdsFor(playerDriverId: string): string[] {
    const ids = rosterDrivers(this.save.customCar, false).map((d) => d.id);
    if (isCustomDriverId(playerDriverId)) ids.push(CUSTOM_DRIVER_ID);
    return ids;
  }

  private openGarage(): void {
    this.endPage();
    this.hideOverlay();
    this.activePage = 'garage';
    this.app.classList.remove('is-session');
    this.sessionRoot.classList.remove('is-active');
    const saveCar = (car: CarCustomization): void => {
      this.save.customCar = sanitizeCustomCar(car);
      persistSave(this.save);
    };
    const page = new GaragePage(this.screenRoot, this.save.customCar, {
      onBack: () => { this.audio.uiBack(); this.openMenu(); },
      onSave: (car) => {
        this.audio.uiConfirm();
        saveCar(car);
        this.toast('Custom car saved.');
      },
      onRace: (car) => {
        this.audio.uiConfirm();
        saveCar(car);
        this.save.favouriteDriverId = CUSTOM_DRIVER_ID;
        persistSave(this.save);
        this.openSetup('standalone', { playerDriverId: CUSTOM_DRIVER_ID });
      },
      onTimeTrial: (car) => {
        this.audio.uiConfirm();
        saveCar(car);
        this.save.favouriteDriverId = CUSTOM_DRIVER_ID;
        persistSave(this.save);
        this.startTrackTime(this.resolveTrack(this.save.favouriteTrackId).id, CUSTOM_DRIVER_ID);
      },
    });
    this.pageCleanup = () => page.destroy();
  }

  private openMapBuilder(returnTo: 'menu' | 'setup' = 'menu'): void {
    this.endPage();
    this.hideOverlay();
    this.activePage = 'mapbuilder';
    this.app.classList.remove('is-session');
    this.sessionRoot.classList.remove('is-active');
    const page = new MapBuilderPage(this.screenRoot, this.save.customTracks, {
      onBack: () => { this.audio.uiBack(); if (returnTo === 'setup') this.openSetup('standalone'); else this.openMenu(); },
      onSave: (track) => {
        if (!this.save.customTracks) this.save.customTracks = [];
        const i = this.save.customTracks.findIndex((t) => t.id === track.id);
        if (i >= 0) this.save.customTracks[i] = track;
        else this.save.customTracks.push(track);
        persistSave(this.save);
      },
      onDelete: (id) => {
        this.save.customTracks = (this.save.customTracks ?? []).filter((t) => t.id !== id);
        delete this.save.bestLaps[id];
        delete this.save.trackGhosts[id];
        if (this.save.favouriteTrackId === id) this.save.favouriteTrackId = TRACKS[0].id;
        persistSave(this.save);
      },
      onDrive: (track, mode) => {
        this.audio.uiConfirm();
        const favDriver = resolveDriver(this.save.favouriteDriverId, this.save.customCar) ? this.save.favouriteDriverId : DRIVERS[0].id;
        this.save.favouriteTrackId = track.id;
        persistSave(this.save);
        if (mode === 'alone') {
          this.startTrackTime(track.id, favDriver);
        } else {
          this.openSetup('standalone', { trackId: track.id, playerDriverId: favDriver });
        }
      },
    });
    this.pageCleanup = () => page.destroy();
  }

  private openTrackTime(): void {
    this.endPage();
    this.hideOverlay();
    this.activePage = 'tracktime';
    this.ttResultToken += 1;
    this.app.classList.remove('is-session');
    this.sessionRoot.classList.remove('is-active');
    const page = new TrackTimePage(this.screenRoot, this.save, this.auth, {
      onBack: () => { this.audio.uiBack(); this.openMenu(); },
      onLogin: () => { this.audio.uiClick(); this.openAccount('login', 'tracktime'); },
      onStart: (trackId, driverId) => {
        this.save.favouriteTrackId = trackId;
        this.save.favouriteDriverId = driverId;
        persistSave(this.save);
        this.audio.uiConfirm();
        this.startTrackTime(trackId, driverId);
      },
    });
    this.pageCleanup = () => page.destroy();
  }

  private openOnline(): void {
    this.endPage();
    this.hideOverlay();
    this.activePage = 'online';
    this.app.classList.remove('is-session');
    this.sessionRoot.classList.remove('is-active');
    const page = new OnlinePage(this.screenRoot, this.save, this.auth, {
      onBack: () => { this.audio.uiBack(); this.openMenu(); },
      onLogin: () => { this.audio.uiClick(); this.openAccount('login', 'online'); },
      onRaceStart: (start, room) => { this.audio.uiConfirm(); this.startOnlineRace(start, room); },
    });
    this.pageCleanup = () => page.destroy();
  }

  private openSettings(): void {
    this.settingsResetArmed = false;
    this.renderSettings();
  }

  private openLegal(): void {
    this.setOverlay('legal', legalMarkup());
  }

  private openDiscord(): void {
    this.setOverlay('discord', discordMarkup());
    void this.refreshDiscordWidget();
    window.clearInterval(this.discordTimer);
    this.discordTimer = window.setInterval(() => {
      if (this.overlayType === 'discord') void this.refreshDiscordWidget();
    }, 45000);
  }

  private async refreshDiscordWidget(): Promise<void> {
    const root = this.overlayRoot.querySelector<HTMLElement>('#discord-widget');
    if (!root) return;
    try {
      const res = await fetch(DISCORD_WIDGET_API, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as DiscordWidgetData;
      if (this.overlayType === 'discord' && root.isConnected) renderDiscordWidget(root, data);
    } catch {
      if (this.overlayType === 'discord' && root.isConnected && root.dataset.state !== 'ready') root.innerHTML = discordFallbackMarkup();
    }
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
      trackId: resolveTrackDef(this.save.favouriteTrackId, this.save.customTracks) ? this.save.favouriteTrackId : TRACKS[0].id,
      playerDriverId: resolveDriver(this.save.favouriteDriverId, this.save.customCar) ? this.save.favouriteDriverId : DRIVERS[0].id,
      format: 'quick',
      distanceKey: 'short',
      weather: 'dry',
      strictness: this.save.settings.strictness,
      pace: this.save.settings.pace,
      assists: this.save.settings.assists,
      incidents: this.save.settings.incidents,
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
        incidents: this.save.settings.incidents,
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
        incidents: this.save.settings.incidents,
        ...(preset ?? {}),
      };
      if (!resolveTrackDef(state.trackId, this.save.customTracks)) state.trackId = TRACKS[0].id;
      if (!resolveDriver(state.playerDriverId, this.save.customCar)) state.playerDriverId = DRIVERS[0].id;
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
        this.save.settings.incidents = next.incidents;
        persistSave(this.save);
      },
      onMapBuilder: (next) => {
        if (next.context !== 'standalone') return;
        this.audio.uiClick();
        this.setupMemory = { ...next, context: 'standalone' };
        this.save.favouriteTrackId = next.trackId;
        this.save.favouriteDriverId = next.playerDriverId;
        persistSave(this.save);
        this.openMapBuilder('setup');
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
      customTracks: this.save.customTracks ?? [],
      customCar: context === 'championship' ? (this.save.championship?.customCar ?? this.save.customCar) : this.save.customCar,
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
        this.save.championship = createChampionship(pending.driverId, pending.format, pending.distance, pending.weather, this.save.customCar);
        this.save.favouriteDriverId = pending.driverId;
        persistSave(this.save);
        this.openSeason();
      },
      onUpgrade: (key: UpgradeKey) => {
        const champ = this.save.championship;
        if (!champ) return;
        ensureDevelopment(champ);
        const driver = resolveDriver(champ.playerDriverId, champ.customCar) ?? DRIVERS[0];
        const teamId = driver.teamId || 'custom';
        if (spendUpgrade(champ, teamId, key)) {
          this.audio.uiConfirm();
          persistSave(this.save);
          this.toast('Upgrade fitted. Your car is faster for the next round.');
          this.openSeason();
        } else {
          this.audio.uiBack();
          this.toast('Not enough tokens for that upgrade yet.');
        }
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

  private allDriverIds(playerDriverId?: string): string[] {
    return this.driverIdsFor(playerDriverId ?? this.save.favouriteDriverId);
  }

  private newFlowFromSetup(state: SetupState): SessionFlow {
    const track = this.resolveTrack(state.trackId);
    const custom = state.context === 'championship' ? (this.save.championship?.customCar ?? this.save.customCar) : this.save.customCar;
    const playerDriverId = resolveDriver(state.playerDriverId, custom) ? state.playerDriverId : DRIVERS[0].id;
    const weather = state.weather;
    const laps = lapsForDistance(track, state.distanceKey);
    const sprint = isSprintDistance(state.distanceKey, state.context);
    const mandatoryPit = mandatoryPitFor(weather, laps, sprint);
    const seed = `${track.id}-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    return {
      kind: 'race',
      context: state.context,
      trackId: track.id,
      playerDriverId,
      format: state.format,
      distanceKey: state.distanceKey,
      laps,
      sprint,
      mandatoryPit,
      weather,
      strictness: state.strictness,
      pace: state.pace,
      assists: state.assists,
      incidents: state.incidents,
      startTyre: validTyre(weather, state.startTyre),
      scoring: sprint ? 'sprint' : 'points',
      seed,
      mode: state.format === 'weekend' ? 'quali' : 'race',
      segment: 0,
      sessionLabel: sprint ? 'SPRINT' : 'RACE',
      grid: [],
      gridSource: 'simulated qualifying',
      quali: state.format === 'weekend' ? { activeDrivers: this.allDriverIds(playerDriverId) } : undefined,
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
      this.beginQualiSegment(flow, 0, this.allDriverIds(flow.playerDriverId));
      return;
    }
    // Quick race: simulated qualifying sets the grid.
    const track = buildTrack(flow.trackId, this.save.customTracks);
    const sim = simulateStartingGrid(track, flow.weather, flow.pace, flow.seed, this.sessionCustomCar(flow), this.paceDeltasFor(flow));
    flow.grid = sim.order;
    flow.gridTimes = sim.times;
    flow.gridSource = 'simulated qualifying';
    flow.sessionLabel = flow.sprint ? 'SPRINT' : 'RACE';
    this.session = flow;
    this.mountRaceEngine(flow);
    this.showPreRaceOverlay(flow);
  }

  // ───────────────────────────── Track Time & Online ─────────────────────────────

  private startTrackTime(trackId: string, driverId: string): void {
    this.endPage();
    this.hideOverlay();
    const track = this.resolveTrack(trackId);
    const base = this.defaultStandaloneSetup();
    const flow = this.newFlowFromSetup({
      ...base, context: 'standalone', trackId: track.id, playerDriverId: driverId,
      format: 'quick', distanceKey: 'blitz', weather: 'dry', strictness: 'standard', startTyre: 'M',
    });
    flow.kind = 'timetrial';
    flow.laps = 0;
    flow.sprint = true;
    flow.mandatoryPit = false;
    flow.scoring = 'none';
    flow.sessionLabel = 'TRACK TIME';
    flow.grid = [flow.playerDriverId];
    flow.gridTimes = undefined;
    flow.gridSource = 'simulated qualifying';
    flow.quali = undefined;
    flow.mode = 'race';
    this.session = flow;
    this.mountRaceEngine(flow);
    this.showPreRaceOverlay(flow);
  }

  private startOnlineRace(start: RaceStart, room: OnlineRoom): void {
    const me = this.auth.state.user;
    if (!me) { room.leave(); this.openOnline(); return; }
    this.endPage();
    this.hideOverlay();
    const track = this.resolveTrack(start.trackId);
    const mine = start.players.find((p) => p.userId === me.id)
      ?? { userId: me.id, username: me.username, driverId: resolveDriver(this.save.favouriteDriverId, this.save.customCar) ? this.save.favouriteDriverId : DRIVERS[0].id };
    const base = this.defaultStandaloneSetup();
    const flow = this.newFlowFromSetup({
      ...base, context: 'standalone', trackId: track.id, playerDriverId: mine.driverId,
      format: 'quick', distanceKey: 'blitz', weather: 'dry', strictness: 'standard', pace: 'normal', startTyre: 'M',
    });
    flow.kind = 'online';
    flow.laps = Math.max(1, start.laps);
    flow.sprint = true;
    flow.mandatoryPit = false;
    flow.scoring = 'none';
    flow.sessionLabel = 'ONLINE RACE';
    flow.grid = [mine.driverId];
    flow.gridTimes = undefined;
    flow.gridSource = 'simulated qualifying';
    flow.quali = undefined;
    flow.mode = 'race';
    flow.online = {
      room, start, myUserId: me.id, rivals: new Map(), finishes: new Map(),
      lastSendAt: 0, localFinish: null, sentFinish: false,
    };
    this.session = flow;
    room.setHandlers({
      onStatus: (status) => {
        if (status === 'error' && this.session === flow && flow.kind === 'online') this.toast('Online room connection lost.');
      },
      onState: (st) => { this.applyOnlineState(flow, st); },
      onFinish: (fin) => { this.applyOnlineFinish(flow, fin); },
    });
    this.mountEngine(flow, this.raceConfig(flow));
    this.input?.setEnabled(true);
    this.engine?.go();
    this.hideOverlay();
    this.showOnlinePanel(true);
    this.onlinePanelKey = '';
    this.updateOnlinePanel(flow);
  }

  private ensureSessionShell(): void {
    if (this.hud) return;
    this.sessionRoot.innerHTML = `
      <canvas id="game-canvas" class="game-canvas" aria-label="Race circuit seen from above"></canvas>
      <div class="session-vignette" aria-hidden="true"></div>
      ${hudMarkup()}
      <div id="online-rivals" class="online-rivals glass" hidden></div>`;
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
    // Leaving the session (menu, setup, results, Track Time page): stop engine noise and speech at once.
    this.audio.stopRace();
    if (this.gamepadRaf) { cancelAnimationFrame(this.gamepadRaf); this.gamepadRaf = 0; }
  }

  private mountEngine(flow: SessionFlow, config: EngineConfig): RaceEngine {
    this.destroyEngine();
    this.ensureSessionShell();
    this.activePage = 'session';
    this.app.classList.add('is-session');
    this.sessionRoot.classList.add('is-active');
    this.hud!.prepare(config.trackId, true, config.customTracks);
    this.hud!.setPausedLook(false);
    const engine = new RaceEngine(byId<HTMLCanvasElement>('game-canvas'), config, {
      onSnapshot: (snap) => {
        if (this.session !== flow) return;
        flow.latest = snap;
        this.hud?.update(snap);
        this.audio.update(snap);
        this.input?.poll();
        if (flow.kind === 'timetrial') this.handleTrackTimeLaps(flow, snap);
        if (flow.kind === 'online') this.broadcastOnlineState(flow, snap);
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
      onGhostLap: (ghost) => {
        if (this.session !== flow || flow.kind !== 'timetrial') return;
        this.saveTrackGhost(flow.trackId, ghost);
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
    if (flow.kind === 'online' && flow.online) {
      this.showOnlinePanel(true);
      this.onlinePanelKey = '';
      for (const r of flow.online.rivals.values()) {
        engine.setGhostRival(r.userId, {
          s: r.s, d: r.d, angle: r.angle, lapsCompleted: r.lapsCompleted,
          bestLap: r.bestLap, lastLap: r.lastLap, finished: r.finished, retired: r.retired,
          finishTime: r.finishedAt ?? null,
        });
      }
    } else {
      this.showOnlinePanel(false);
    }
    return engine;
  }

  private raceConfig(flow: SessionFlow): EngineConfig {
    const base: EngineConfig = {
      mode: 'race',
      trackId: flow.trackId,
      playerDriverId: flow.playerDriverId,
      weather: flow.weather,
      strictness: flow.strictness,
      pace: flow.pace,
      assists: flow.assists,
      incidents: flow.incidents,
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
      customCar: this.effectiveCustomCar(flow),
      customTracks: this.save.customTracks ?? [],
      teamPaceDeltas: this.paceDeltasFor(flow),
      teamReliability: this.reliabilityFor(flow),
    };
    if (flow.kind === 'timetrial') {
      return {
        ...base, grid: [flow.playerDriverId], totalLaps: flow.laps, mandatoryPit: false,
        scoring: 'none', isSprintRace: true, sessionLabel: 'TRACK TIME',
        strictness: 'standard', weather: 'dry', startTyre: 'S', timeTrial: true, freeDrive: true,
        bestLapGhost: this.save.trackGhosts[flow.trackId] ?? null,
      };
    }
    if (flow.kind === 'online' && flow.online) {
      const { start, myUserId } = flow.online;
      const rivals = start.players
        .filter((p) => p.userId !== myUserId)
        .map((p) => ({ id: p.userId, username: p.username, driverId: p.driverId }));
      return {
        ...base, grid: [flow.playerDriverId], totalLaps: flow.laps, mandatoryPit: false,
        scoring: 'none', isSprintRace: true, sessionLabel: 'ONLINE RACE',
        seed: `online-${start.trackId}-${Math.floor(start.startAt / 1000)}`,
        ghostRivals: rivals, syncStartAt: start.startAt, timeTrial: true,
        strictness: 'standard', weather: 'dry', pace: 'normal',
      };
    }
    return base;
  }

  private mountRaceEngine(flow: SessionFlow): void {
    flow.mode = 'race';
    flow.finished = false;
    flow.result = undefined;
    flow.paused = false;
    if (flow.kind === 'timetrial') {
      flow.ttSeenLaps = 0;
      flow.ttNewBest = false;
      flow.ttSubmittedBest = null;
    }
    this.mountEngine(flow, this.raceConfig(flow));
    if (flow.kind === 'timetrial') {
      this.hud?.setTrackTimeStatus(this.auth.state.user ? 'CLEAN LAPS SAVE AUTOMATICALLY' : 'LOG IN TO SAVE YOUR BEST LAP');
    }
  }

  /** Track Time: keep the fastest clean lap of this circuit as the saved ghost car. */
  private saveTrackGhost(trackId: string, ghost: LapGhost): void {
    if (!(ghost.time > 0) || ghost.s.length < 2 || ghost.s.length !== ghost.d.length) return;
    // Anti-cheat: never keep a ghost lap that is not possible on this circuit.
    try {
      if (ghost.time < minimumLapTimeForCircuit(trackId, this.save.customTracks) - 0.001) return;
    } catch {
      return;
    }
    const prev = this.save.trackGhosts[trackId];
    if (prev && ghost.time >= prev.time) return;
    this.save.trackGhosts[trackId] = {
      time: Math.round(ghost.time * 1000) / 1000,
      hz: ghost.hz,
      s: ghost.s.map((v) => Math.round(v * 10) / 10),
      d: ghost.d.map((v) => Math.round(v * 100) / 100),
    };
    persistSave(this.save);
  }

  /** Track Time: clean laps save automatically on the spot; cheated or invalid laps never save. */
  private handleTrackTimeLaps(flow: SessionFlow, snap: SessionSnapshot): void {
    if (snap.phase !== 'racing') return;
    const log = snap.player.lapLog;
    const seen = flow.ttSeenLaps ?? 0;
    if (log.length <= seen) return;
    flow.ttSeenLaps = log.length;
    const track = this.resolveTrack(flow.trackId);
    for (const entry of log.slice(seen)) {
      if (!entry.valid || entry.time == null) continue;
      // Anti-cheat: never save a lap that is not possible on this circuit.
      let possible = false;
      try { possible = entry.time >= minimumLapTimeForCircuit(flow.trackId, this.save.customTracks) - 0.001; } catch { possible = false; }
      if (!possible) continue;
      const prev = this.save.bestLaps[flow.trackId];
      if (!prev || entry.time < prev.time) {
        const compound: Compound = snap.player.tyre ?? flow.startTyre;
        this.save.bestLaps[flow.trackId] = { time: entry.time, driverId: flow.playerDriverId, compound };
        persistSave(this.save);
        flow.ttNewBest = true;
      }
      // Private maps never go to the public leaderboard.
      if (track.isCustom) {
        this.hud?.setTrackTimeStatus('BEST LAP SAVED ON THIS DEVICE');
        continue;
      }
      const user = this.auth.state.user;
      if (!user) {
        this.hud?.setTrackTimeStatus('LOG IN TO SAVE YOUR BEST LAP');
        continue;
      }
      if (flow.ttSubmittedBest != null && entry.time >= flow.ttSubmittedBest - 1e-6) continue;
      flow.ttSubmittedBest = entry.time;
      const lap = entry.time;
      const lapMs = Math.round(lap * 1000);
      this.hud?.setTrackTimeStatus('SAVING BEST LAP TO LEADERBOARD…');
      void submitTrackTimeLap({ userId: user.id, username: user.username, trackId: flow.trackId, lapTimeMs: lapMs, driverId: flow.playerDriverId, assists: flow.assists })
        .then(async () => {
          if (this.session !== flow) return;
          let rank: number | null = null;
          try { rank = await fetchTrackTimeRank(flow.trackId, user.id); } catch { /* Rank is optional. */ }
          if (this.session !== flow) return;
          this.hud?.setTrackTimeStatus(`SAVED TO LEADERBOARD${rank ? ` — P${rank}` : ''}`);
          this.toast(`Lap ${formatLapTime(lap)} saved to the ${track.shortName} leaderboard${rank ? ` — you are P${rank}` : ''}.`);
        })
        .catch((error: unknown) => {
          if (this.session !== flow) return;
          flow.ttSubmittedBest = null;
          this.hud?.setTrackTimeStatus('NOT SAVED YET — WILL RETRY AT THE END');
          this.toast(`Could not save your lap: ${error instanceof Error ? error.message : 'unknown error'}`);
        });
    }
  }

  // ───────────────────────────── Qualifying ─────────────────────────────

  private beginQualiSegment(flow: SessionFlow, segment: 0 | 1 | 2, activeDrivers: string[], restart = false): void {
    const track = this.resolveTrack(flow.trackId);
    const duration = QUALI_DURATIONS[segment];
    const cutLine = segment === 2 ? null : QUALI_CUT_LINES[segment];
    if (restart) flow.qualiNonce += 1;
    const segSeed = `${flow.seed}-q${segment}${restart ? `-r${flow.qualiNonce}` : ''}`;
    const plan = createQualiPlan(buildTrack(flow.trackId, this.save.customTracks), activeDrivers, flow.weather, flow.pace, segment, duration, segSeed, flow.playerDriverId, this.sessionCustomCar(flow), this.paceDeltasFor(flow));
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
      customCar: this.effectiveCustomCar(flow),
      customTracks: this.save.customTracks ?? [],
      teamPaceDeltas: this.paceDeltasFor(flow),
      teamReliability: this.reliabilityFor(flow),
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
      customCar: this.effectiveCustomCar(flow),
    }));
  }

  private handleQualiEnd(flow: SessionFlow, result: QualiSegmentResult): void {
    this.input?.setEnabled(false);
    this.audio.stopRace();
    const q = flow.quali!;
    const track = this.resolveTrack(flow.trackId);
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
        customCar: this.effectiveCustomCar(flow),
      }));
      return;
    }

    // Final classification: either the player was eliminated early, or Q3 just finished.
    let finalRows: QualiRow[];
    if (result.segment < 2) {
      const sim = completeGridAfterElimination(
        buildTrack(flow.trackId, this.save.customTracks), flow.weather, flow.pace, flow.seed,
        flow.playerDriverId, result.segment, result.rows, result.times, this.sessionCustomCar(flow), this.paceDeltasFor(flow),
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
      customCar: this.effectiveCustomCar(flow),
    }));
  }

  private rowsFromOrder(order: string[], times: Record<string, number | null>): QualiRow[] {
    const pole = order.length ? times[order[0]] ?? null : null;
    return order.map((id, i) => {
      const customCar = this.save.customCar;
      const d = resolveDriver(id, customCar);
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
    // Defensive fallback: make sure every driver in this session exists in the final list.
    const customCar = this.effectiveCustomCar(flow);
    for (const d of rosterDrivers(customCar, isCustomDriverId(flow.playerDriverId))) {
      if (!seen.has(d.id)) unique.push({ driverId: d.id, teamId: d.teamId, position: unique.length + 1, bestLap: null, gap: null, laps: 0 });
    }
    const pole = unique[0]?.bestLap ?? null;
    return unique.slice(0, 23).map((r, i) => ({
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
      active = this.allDriverIds(flow.playerDriverId);
      q.q1 = undefined; q.q2 = undefined; q.q3 = undefined;
    } else if (seg === 1) {
      active = q.q1?.advancingDriverIds ?? this.allDriverIds(flow.playerDriverId);
      q.q2 = undefined; q.q3 = undefined;
    } else {
      active = q.q2?.advancingDriverIds ?? q.q1?.advancingDriverIds ?? this.allDriverIds(flow.playerDriverId);
      q.q3 = undefined;
    }
    this.hideOverlay();
    this.beginQualiSegment(flow, seg, active, true);
  }

  // ───────────────────────────── Overlays ─────────────────────────────

  private preRaceArgs(flow: SessionFlow) {
    const track = this.resolveTrack(flow.trackId);
    return {
      track,
      customCar: this.effectiveCustomCar(flow),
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
      incidents: flow.incidents,
      context: flow.context,
      gridSource: flow.gridSource,
      freeDrive: flow.kind === 'timetrial',
    };
  }

  private showPreRaceOverlay(flow: SessionFlow): void {
    this.setOverlay('grid', preRaceMarkup(this.preRaceArgs(flow)));
  }

  private showPauseOverlay(): void {
    const flow = this.session;
    if (!flow) return;
    const track = this.resolveTrack(flow.trackId);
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
      allowRestart: flow.kind !== 'online',
      freeDrive: flow.kind === 'timetrial',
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
    this.audio.stopRace();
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
      incidents: flow.incidents,
      startTyre: validTyre(flow.weather, flow.startTyre),
    };
  }

  private endSession(): void {
    const flow = this.session;
    if (flow?.kind === 'online') flow.online?.room.leave();
    this.showOnlinePanel(false);
    this.ttResultToken += 1;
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
    // The race is over: no engine sound or radio voice under the result screen.
    this.audio.stopRace();
    flow.finished = true;
    flow.result = result;
    const track = this.resolveTrack(flow.trackId);
    const playerRow = result.classification.find((c) => c.driverId === flow.playerDriverId);

    // Online races use their own results screen and never touch the Track Time leaderboard.
    if (flow.kind === 'online') {
      this.finishOnlineRace(flow, result, playerRow);
      return;
    }

    // Anti-cheat: a lap time that is not possible on this circuit is never saved.
    let validBestLap: number | null = null;
    if (playerRow?.bestLap != null) {
      try {
        validBestLap = playerRow.bestLap >= minimumLapTimeForCircuit(flow.trackId, this.save.customTracks) ? playerRow.bestLap : null;
      } catch {
        validBestLap = null;
      }
    }
    let newBest = false;
    if (validBestLap != null && playerRow?.status !== 'dsq') {
      const prev = this.save.bestLaps[flow.trackId];
      if (!prev || validBestLap < prev.time) {
        const snap = flow.latest;
        const compound: Compound = snap?.player.tyre ?? flow.startTyre;
        this.save.bestLaps[flow.trackId] = { time: validBestLap, driverId: flow.playerDriverId, compound };
        newBest = true;
      }
    }
    persistSave(this.save);

    // Track Time: show the solo result and the lap list. Clean laps were saved automatically as they were set.
    if (flow.kind === 'timetrial') {
      this.ttResultToken += 1;
      const token = this.ttResultToken;
      const bestLap = validBestLap;
      const log = flow.latest?.player.lapLog ?? [];
      this.setOverlay('tracktime-result', trackTimeResultMarkup({
        track,
        driverId: flow.playerDriverId,
        customCar: this.effectiveCustomCar(flow),
        bestLap,
        raceTime: result.raceTime,
        newPersonalBest: newBest || !!flow.ttNewBest,
        lapsCompleted: log.length || playerRow?.laps || 0,
        lapLog: log,
        loggedIn: !!this.auth.state.user,
        configured: this.auth.state.configured,
      }));
      if (newBest) window.setTimeout(() => this.toast(`New personal best at ${track.shortName}: ${formatLapTime(bestLap)}`), 500);
      const user = this.auth.state.user;
      const showSaved = (rank: number | null): void => {
        if (token !== this.ttResultToken) return;
        const el = document.getElementById('tt-submit-status');
        if (el) el.innerHTML = `${icon('check')}<span>Saved to the ${escapeHtml(track.shortName)} Track Time leaderboard${rank ? ` — you are P${rank}` : ''}.</span>`;
      };
      const showError = (error: unknown): void => {
        if (token !== this.ttResultToken) return;
        const el = document.getElementById('tt-submit-status');
        if (!el) return;
        el.innerHTML = `${icon('warning')}<span></span>`;
        const span = el.querySelector('span');
        if (span) span.textContent = `Could not save your lap: ${error instanceof Error ? error.message : 'unknown error'}`;
      };
      if (track.isCustom) {
        // Private maps stay off the public leaderboard; the lap and ghost are saved on this device.
        const el = document.getElementById('tt-submit-status');
        if (el) el.innerHTML = `${icon('check')}<span>Private map: your best lap and ghost are saved on this device only.</span>`;
      } else if (user && bestLap != null) {
        const fetchRank = async (): Promise<number | null> => {
          try { return await fetchTrackTimeRank(flow.trackId, user.id); } catch { return null; }
        };
        // Normally the lap was already saved automatically when it was set. Send it here only if that did not happen.
        if (flow.ttSubmittedBest != null && flow.ttSubmittedBest <= bestLap + 1e-6) {
          void fetchRank().then(showSaved).catch(() => showSaved(null));
        } else {
          const lapMs = Math.round(bestLap * 1000);
          flow.ttSubmittedBest = bestLap;
          void submitTrackTimeLap({ userId: user.id, username: user.username, trackId: flow.trackId, lapTimeMs: lapMs, driverId: flow.playerDriverId, assists: flow.assists })
            .then(fetchRank)
            .then(showSaved)
            .catch(showError);
        }
      }
      return;
    }

    let devTokens = 0;
    if (flow.context === 'championship') {
      const champ = this.save.championship;
      if (champ && !champ.results.some((r) => r.round === track.round)) {
        ensureDevelopment(champ);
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
        const status = playerRow?.status === 'dnf' ? 'dnf' : playerRow?.status === 'dsq' ? 'dsq' : 'finished';
        const update = advanceDevelopment(champ, { position: playerRow?.position ?? null, status });
        devTokens = update.tokensEarned;
      }
    }
    persistSave(this.save);
    const html = raceResultsMarkup({
      result,
      track,
      context: flow.context,
      championship: flow.context === 'championship' ? this.save.championship : null,
      customCar: this.effectiveCustomCar(flow),
    });
    const pos = playerRow?.position ?? result.playerPosition;
    const podium = pos <= 3 && !result.dsq && playerRow?.status !== 'dnf';
    this.setOverlay('results', html + (podium ? confettiMarkup() : ''));
    if (newBest) window.setTimeout(() => this.toast(`New personal best at ${track.shortName}: ${formatLapTime(playerRow?.bestLap)}`), 500);
    if (devTokens > 0) {
      window.setTimeout(() => this.toast(`Round complete: +${devTokens} upgrade token${devTokens === 1 ? '' : 's'} for your car. Open the season hub to spend them.`), 900);
    }
  }

  private finishOnlineRace(flow: SessionFlow, _result: SessionResult, playerRow: SessionClassificationRow | undefined): void {
    const o = flow.online;
    if (!o) return;
    const retired = playerRow?.status === 'dnf' || playerRow?.status === 'dsq';
    // Use the shared start time, not the local race clock: all players' finish times
    // are then measured from the same moment, even if one page loaded a little late.
    const sharedTime = Math.max(0, (Date.now() - o.start.startAt) / 1000);
    const finishTime = retired ? null : sharedTime;
    const bestLap = playerRow?.bestLap ?? null;
    o.localFinish = { finishTime, bestLap, retired, lapsCompleted: playerRow?.laps ?? flow.laps };
    if (!o.sentFinish) {
      o.sentFinish = true;
      o.room.sendFinish({ raceTime: finishTime ?? sharedTime, bestLap, retired });
    }
    this.refreshOnlineResultsOverlay(flow);
  }

  private refreshOnlineResultsOverlay(flow: SessionFlow): void {
    const o = flow.online;
    if (!o) return;
    const track = this.resolveTrack(flow.trackId);
    const rows = this.buildOnlineResults(flow);
    const myRow = rows.find((r) => r.isMe);
    this.setOverlay('online-results', onlineResultsMarkup({
      track, laps: flow.laps, rows, myBest: o.localFinish?.bestLap ?? null, myPosition: myRow?.rank ?? rows.length,
    }));
  }

  private buildOnlineResults(flow: SessionFlow): OnlineResultRow[] {
    const o = flow.online;
    if (!o) return [];
    const me = this.auth.state.user;
    const L = this.engine?.track.L ?? 1;
    const entries: { row: OnlineResultRow; progress: number }[] = [];
    const myCar = flow.latest?.cars.find((c) => c.isPlayer);
    const lf = o.localFinish;
    if (me) {
      const finished = !!lf && !lf.retired && lf.finishTime != null;
      const retired = !!lf?.retired;
      const lapsCompleted = lf?.lapsCompleted ?? myCar?.lapsCompleted ?? 0;
      entries.push({
        row: {
          rank: 0, userId: me.id, username: me.username, driverId: flow.playerDriverId,
          bestLap: lf?.bestLap ?? myCar?.bestLap ?? null,
          finishTime: finished ? lf!.finishTime : null,
          lapsCompleted, retired, finished, isMe: true,
        },
        progress: finished ? flow.laps * L : lapsCompleted * L + (this.engine?.player.s ?? 0),
      });
    }
    for (const p of o.start.players) {
      if (p.userId === o.myUserId) continue;
      const r = o.rivals.get(p.userId);
      const fin = o.finishes.get(p.userId);
      const retired = fin?.retired ?? r?.retired ?? false;
      const finishTime = !retired ? (fin?.raceTime ?? (r?.finished ? (r.finishedAt ?? null) : null)) : null;
      const finished = finishTime != null;
      const lapsCompleted = Math.max(0, r?.lapsCompleted ?? 0);
      entries.push({
        row: {
          rank: 0, userId: p.userId, username: r?.username ?? fin?.username ?? p.username, driverId: p.driverId,
          bestLap: fin?.bestLap ?? r?.bestLap ?? null,
          finishTime, lapsCompleted, retired, finished, isMe: false,
        },
        progress: finished ? flow.laps * L : lapsCompleted * L + (r?.s ?? 0),
      });
    }
    entries.sort((a, b) => {
      if (a.row.retired !== b.row.retired) return a.row.retired ? 1 : -1;
      if (a.row.finished !== b.row.finished) return a.row.finished ? -1 : 1;
      if (a.row.finished && b.row.finished) return (a.row.finishTime ?? 0) - (b.row.finishTime ?? 0);
      return b.progress - a.progress;
    });
    return entries.map((e, i) => ({ ...e.row, rank: i + 1 }));
  }

  private applyOnlineState(flow: SessionFlow, st: RivalState): void {
    const o = flow.online;
    if (!o || st.userId === o.myUserId) return;
    const prev = o.rivals.get(st.userId);
    const fin = o.finishes.get(st.userId);
    // A late position message must not undo a finish that already arrived.
    const merged: RivalState = {
      userId: st.userId,
      username: st.username || prev?.username || 'Player',
      s: st.s, d: st.d, angle: st.angle, lapsCompleted: st.lapsCompleted,
      bestLap: fin?.bestLap ?? st.bestLap, lastLap: st.lastLap,
      finished: fin ? !fin.retired : st.finished, retired: fin ? fin.retired : st.retired,
      finishedAt: fin ? fin.raceTime : (st.finishedAt ?? prev?.finishedAt ?? null),
      raceTime: st.raceTime,
    };
    o.rivals.set(st.userId, merged);
    if (this.session === flow && this.engine && !flow.finished) {
      this.engine.setGhostRival(st.userId, {
        s: merged.s, d: merged.d, angle: merged.angle, lapsCompleted: merged.lapsCompleted,
        bestLap: merged.bestLap, lastLap: merged.lastLap, finished: merged.finished, retired: merged.retired,
        finishTime: merged.finishedAt ?? this.engine.raceTime,
      });
    }
    if (!flow.finished) this.updateOnlinePanel(flow);
  }

  private applyOnlineFinish(flow: SessionFlow, fin: RivalFinish): void {
    const o = flow.online;
    if (!o) return;
    o.finishes.set(fin.userId, fin);
    const prev = o.rivals.get(fin.userId);
    if (prev) {
      o.rivals.set(fin.userId, {
        ...prev, finished: !fin.retired, retired: fin.retired, finishedAt: fin.raceTime,
        raceTime: fin.raceTime, bestLap: fin.bestLap ?? prev.bestLap, username: fin.username || prev.username,
      });
    }
    if (this.session === flow && this.engine && !flow.finished) {
      this.engine.setGhostRival(fin.userId, {
        s: prev?.s ?? 0, d: prev?.d ?? 0, angle: prev?.angle ?? 0, lapsCompleted: flow.laps,
        bestLap: fin.bestLap ?? prev?.bestLap ?? null, lastLap: prev?.lastLap ?? null,
        finished: !fin.retired, retired: fin.retired, finishTime: fin.raceTime,
      });
    }
    if (!flow.finished) this.updateOnlinePanel(flow);
  }

  private broadcastOnlineState(flow: SessionFlow, snap: SessionSnapshot): void {
    const o = flow.online;
    if (!o || snap.phase !== 'racing' || snap.paused) return;
    const now = performance.now();
    if (now - o.lastSendAt < 180) return;
    o.lastSendAt = now;
    const car = snap.cars.find((c) => c.isPlayer);
    const p = this.engine?.player;
    if (!car || !p) return;
    o.room.sendState({
      userId: o.myUserId, s: p.s, d: p.d, angle: car.angle, lapsCompleted: car.lapsCompleted,
      bestLap: car.bestLap, lastLap: car.lastLap, finished: car.finished,
      retired: car.status === 'retired', raceTime: snap.raceTime, finishedAt: null,
    });
    this.updateOnlinePanel(flow);
  }

  private showOnlinePanel(on: boolean): void {
    const panel = document.getElementById('online-rivals');
    if (!panel) return;
    panel.hidden = !on;
    if (!on) {
      panel.innerHTML = '';
      this.onlinePanelKey = '';
    }
  }

  /** Live order of the players in an online room: usernames, laps and best laps. */
  private updateOnlinePanel(flow: SessionFlow): void {
    const panel = document.getElementById('online-rivals');
    const o = flow.online;
    if (!panel || panel.hidden || !o) return;
    const L = this.engine?.track.L ?? 1;
    const me = this.auth.state.user;
    const p = this.engine?.player;
    const car = flow.latest?.cars.find((c) => c.isPlayer);
    const rows: { name: string; isMe: boolean; lap: number; best: number | null; progress: number; status: string; color: string }[] = [];
    if (me && car) {
      const retired = car.status === 'retired';
      const finished = car.finished || !!o.localFinish;
      rows.push({
        name: me.username, isMe: true, lap: Math.min(flow.laps, car.lapsCompleted + 1), best: car.bestLap,
        progress: finished ? flow.laps * L : car.lapsCompleted * L + (p?.s ?? 0),
        status: retired ? 'DNF' : finished ? 'FINISHED' : '', color: car.teamColor,
      });
    }
    for (const member of o.start.players) {
      if (member.userId === o.myUserId) continue;
      const r = o.rivals.get(member.userId);
      const fin = o.finishes.get(member.userId);
      const retired = fin?.retired ?? r?.retired ?? false;
      const finished = !!fin && !fin.retired;
      const laps = r?.lapsCompleted ?? 0;
      const d = resolveDriver(member.driverId, this.save.customCar);
      const dt = d ? resolveTeam(d.teamId, this.save.customCar) : undefined;
      rows.push({
        name: r?.username ?? fin?.username ?? member.username, isMe: false,
        lap: Math.min(flow.laps, laps + 1), best: fin?.bestLap ?? r?.bestLap ?? null,
        progress: finished ? flow.laps * L : laps * L + (r?.s ?? 0),
        status: retired ? 'DNF' : finished ? 'FINISHED' : r ? '' : 'CONNECTING',
        color: dt?.color ?? '#7f93ad',
      });
    }
    rows.sort((a, b) => b.progress - a.progress);
    const key = rows.map((r) => `${r.name}:${r.lap}:${r.best ?? ''}:${r.status}:${Math.floor(r.progress / 8)}`).join('|');
    if (key === this.onlinePanelKey) return;
    this.onlinePanelKey = key;
    panel.innerHTML = `
      <div class="orv-head"><span class="eyebrow">ONLINE RACE</span><span class="orv-code">ROOM ${escapeHtml(o.room.code)}</span></div>
      <div class="orv-rows">${rows.map((r, i) => `
        <div class="orv-row${r.isMe ? ' is-me' : ''}">
          <span class="orv-pos">${i + 1}</span>
          <i class="orv-bar" style="background:${r.color}"></i>
          <span class="orv-name">${escapeHtml(r.name)}${r.isMe ? '<em>YOU</em>' : ''}<small>LAP ${r.lap}/${flow.laps}${r.status ? ` · ${r.status}` : ''}</small></span>
          <span class="orv-best">${r.best != null ? formatLapTime(r.best) : '—'}</span>
        </div>`).join('')}
      </div>`;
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
        case 'settings-incidents':
          this.save.settings.incidents = (actionEl.dataset.value as Incidents) ?? 'normal';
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
            this.save.trackGhosts = {};
            this.save.championship = null;
            persistSave(this.save);
            this.audio.uiBack();
            this.renderSettings();
            this.toast('Saved laps, ghost laps and championship data cleared.');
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

    if (type === 'discord') {
      if (action === 'close-discord') {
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
        if (flow.kind === 'timetrial') { this.endSession(); this.openTrackTime(); }
        else this.quitToSetup();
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
          if (flow.kind === 'online') break;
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
        case 'finish-free-drive':
          this.audio.uiConfirm();
          this.resumeRace();
          this.engine?.endFreeDrive();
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
        case 'pause-incidents': {
          const next = actionEl.dataset.value as Incidents | undefined;
          if (!next) break;
          this.save.settings.incidents = next;
          if (this.session) this.session.incidents = next;
          this.engine.setIncidents(next);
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
          if (flow.context !== 'standalone' || flow.kind !== 'race') return;
          this.audio.uiConfirm();
          flow.raceNonce += 1;
          this.hideOverlay();
          this.mountRaceEngine(flow);
          this.showPreRaceOverlay(flow);
          break;
        case 'back-to-setup':
          this.audio.uiBack();
          if (flow.kind === 'timetrial') { this.endSession(); this.openTrackTime(); }
          else this.quitToSetup();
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
      return;
    }

    if (type === 'tracktime-result') {
      const flow = this.session;
      if (!flow) return;
      switch (action) {
        case 'quit-menu':
          this.audio.uiBack();
          this.endSession();
          this.openMenu();
          break;
        case 'tracktime-again':
          this.audio.uiConfirm();
          flow.raceNonce += 1;
          this.hideOverlay();
          this.mountRaceEngine(flow);
          this.showPreRaceOverlay(flow);
          break;
        case 'tracktime-back':
          this.audio.uiClick();
          this.endSession();
          this.openTrackTime();
          break;
        case 'tt-login':
          this.audio.uiClick();
          this.endSession();
          this.openAccount('login', 'tracktime');
          break;
      }
      return;
    }

    if (type === 'online-results') {
      switch (action) {
        case 'quit-menu':
          this.audio.uiBack();
          this.endSession();
          this.openMenu();
          break;
        case 'online-again':
          this.audio.uiClick();
          this.endSession();
          this.openOnline();
          break;
      }
    }
  }
}
