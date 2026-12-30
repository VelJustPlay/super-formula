import { teamPaceFactor, type Driver, type Team } from '../data/teams';
import { buildTrack, Track, type AeroZone } from './track';
import { aiLineOffsetAt, cornerSpeedAt, createAiLine, prepareAiLine, rivalLineSeed, CAR_LAT_A as LAT_A, CAR_LAT_B as LAT_B, type AiLine, type AiLineMode } from './ai';
import { customTeam, driverPaceFactor, rosterDrivers, rosterTeams } from './customization';
import { ENGINE_TOP_SPEED, lapSpeedOk, lapTimeOk, stepDistanceOk } from './antiCheat';
import { GHOST_HZ, MAX_GHOST_LAP, ghostPoseAt, isUsableGhost, packLapGhost } from './ghost';
import { Renderer } from './renderer';
import {
  baseTyreGrip,
  TYRES,
  tyreSuitability,
  wearPerLap,
  type Compound,
} from './tyres';
import { getRules, type RuleSet } from './rules';
import { paceFactor, QUALI_CUT_LINES, rankQualiRows } from './qualifying';
import { seededRng, shuffle } from '../core/rng';
import { clamp, approach, formatLapTime, mod, smoothstep, wrapAngle } from '../core/format';
import { pointsForPosition, type Assists, type Incidents, type LapGhost, type Pace, type SessionClassificationRow } from '../core/storage';
import type {
  CarSnapshot,
  Controls,
  EngineConfig,
  LapLogEntry,
  MessageSpeaker,
  PlayerSnapshot,
  QualiSegmentResult,
  SessionMessage,
  SessionResult,
  SessionSnapshot,
  Weather,
} from './types';

export type FxKind = 'lights' | 'impact' | 'pit' | 'lap' | 'radio' | 'penalty' | 'overtake' | 'finish' | 'countdown';

export interface FxEvent {
  type: 'sparks' | 'dust' | 'smoke' | 'spray' | 'boost';
  x: number;
  y: number;
  angle?: number;
  strength?: number;
}

export interface EngineCallbacks {
  onSnapshot: (snapshot: SessionSnapshot) => void;
  onRaceFinish: (result: SessionResult) => void;
  onQualiEnd: (result: QualiSegmentResult) => void;
  onFx?: (kind: FxKind, strength?: number) => void;
  /** Track Time: a clean lap was completed and recorded as a ghost candidate. */
  onGhostLap?: (ghost: LapGhost) => void;
}

interface AiBrainState {
  line: AiLine;
  /** Side of the car ahead that this driver is using to pass (0 = no pass). */
  passSide: number;
  passD: number;
  passUntil: number;
  /** Countdown to the next look-ahead plan. */
  thinkIn: number;
  targetSpeed: number;
  throttle: number;
  brake: number;
  useOvertake: boolean;
  laneTarget: number;
  steer: number;
  stuckTime: number;
}

export interface CarState {
  driver: Driver;
  team: Team;
  isPlayer: boolean;
  ghost: boolean;
  x: number;
  y: number;
  angle: number;
  v: number;
  steer: number;
  idxHint: number;
  s: number;
  d: number;
  dist: number;
  lapsCompleted: number;
  sectorIndex: number;
  sectorStartTime: number;
  lapStartTime: number;
  lapCuts: number;
  /** Fastest speed seen during this lap (m/s), for the speed anti-cheat check. */
  lapMaxSpeed: number;
  /** Set when a step moved an impossible distance (teleport or progress jump). */
  lapCheat: boolean;
  tentativeSectors: [number | null, number | null, number | null];
  sectors: number[];
  bestSectors: [number | null, number | null, number | null];
  lastLap: number | null;
  bestLap: number | null;
  lapTimes: number[];
  tyre: Compound;
  tyreWear: number;
  stintStartLap: number;
  stops: number;
  compoundsUsed: Set<Compound>;
  nextTyre: Compound;
  boxRequested: boolean;
  inPit: boolean;
  pitEntryDist: number;
  /** Lateral offset on the track at the moment the car turned into the pit lane. */
  pitEntryD: number;
  /** Order of arrival in the pit lane (used to queue cars behind each other). */
  pitOrder: number;
  pitU: number;
  pitState: 'none' | 'entering' | 'stationary' | 'exiting';
  pitStopTimer: number;
  pitStopTotal: number;
  pitHalfCalled: boolean;
  ers: number;
  straightMode: boolean;
  overtakeZone: number;
  overtakeInZone: boolean;
  overtakeEligible: boolean;
  overtakeActive: boolean;
  penaltySeconds: number;
  penaltyLog: string[];
  trackLimitStrikes: number;
  offtrackTime: number;
  offtrackExcursion: boolean;
  contactCooldown: number;
  bumpCooldown: number;
  blueFlagTime: number;
  blueFlagActive: boolean;
  blueFlagDone: boolean;
  /** The car one or more laps ahead that is close behind (blue flag). */
  blueLapper: CarState | null;
  /** Metres the lapping car is behind on the road while the blue flag is active. */
  blueGap: number;
  position: number;
  gridPosition: number;
  intervalText: string;
  interval: number | null;
  intervalLaps: number;
  gapAheadText: string;
  gapBehindText: string;
  finished: boolean;
  finishTime: number | null;
  dsq: boolean;
  dsqReason: string | null;
  aiPaceFactor: number;
  aiLineBias: number;
  launchDelay: number;
  nextPitLap: number;
  passOffset: number;
  passOffsetTarget: number;
  passTimer: number;
  ghostFactor: number;
  topSpeed: number;
  damage: number;
  /** Retired from the race (accident or mechanical failure). */
  retired: boolean;
  retireReason: string | null;
  /** Time left where a push from another car protects the driver from a track-limits strike. */
  pushedTime: number;
  /** End time of a mistake (spin or off-track moment); 0 means the car is in control. */
  spinUntil: number;
  spinCrash: boolean;
  spinSide: 1 | -1;
  /** Race distance (m) where a mechanical problem starts; Infinity means none. */
  mechAt: number;
  engineTrouble: boolean;
  /** Race time when a damaged engine stops for good (Infinity = never). */
  mechFailAt: number;
  /** Online rival ghost: position comes from Firebase Realtime Database, not from local AI. */
  external: boolean;
  onlineId: string | null;
  onlineName: string | null;
}

const STEP = 1 / 120;
const PIT_LIMIT = 22.22; // 80 km/h
const ENGINE_POWER = 19;
const TOP_REF = 112;
const BRAKE_DECEL = 36;
const TOP_SPEED = ENGINE_TOP_SPEED;
/** Rivals plan their braking with a small reserve, so they reach the corner at the right speed. */
const AI_PLAN_BRAKE = BRAKE_DECEL * 0.86;
/** Rivals think about corners and traffic this many times per second. */
const AI_THINK_HZ = 30;
/** A lapped car sees blue flags when the lapping car is this close behind (m). */
const BLUE_RANGE = 170;
/**
 * Race incident levels. mistakes/mech scale the natural chance per lap; crash is the share
 * of mistakes that end in the barrier; yellows and dnfs are guaranteed rival moments.
 */
const INCIDENT_RATES: Record<Incidents, { mistakes: number; mech: number; crash: number; yellows: number; dnfs: number }> = {
  low: { mistakes: 0.55, mech: 0.55, crash: 0.10, yellows: 1, dnfs: 0 },
  normal: { mistakes: 1, mech: 1, crash: 0.14, yellows: 1, dnfs: 1 },
  high: { mistakes: 1.35, mech: 1.35, crash: 0.17, yellows: 2, dnfs: 1 },
  chaos: { mistakes: 1.9, mech: 1.9, crash: 0.22, yellows: 3, dnfs: 2 },
};

export class RaceEngine {
  readonly config: EngineConfig;
  readonly track: Track;
  readonly rules: RuleSet;
  readonly wetness: number;
  readonly mode: 'race' | 'quali';
  readonly totalLaps: number;
  readonly mandatoryPit: boolean;
  readonly weather: Weather;
  readonly cars: CarState[] = [];
  readonly player!: CarState;
  readonly renderer!: Renderer;
  readonly fxQueue: FxEvent[] = [];
  messages: SessionMessage[] = [];
  /** Track Time only: lap history for the HUD and the result screen. */
  private lapLog: LapLogEntry[] = [];
  /** Track Time ghost car: replays the saved best clean lap. It is drawn only and is not in the race order. */
  ghostCar: CarState | null = null;
  private bestGhost: LapGhost | null = null;
  private lapGhostS: number[] = [];
  private lapGhostD: number[] = [];
  private lapGhostNext = 0;
  private lapGhostStartDist = 0;

  phase: 'prestart' | 'lights' | 'racing' | 'finished' = 'prestart';
  paused = false;
  raceTime = 0;
  remainingTime = 0;
  lightsOn = 0;
  lightsOut = false;
  cameraMode: 'chase' | 'north';
  showRacingLine: boolean;
  fastestLap: { driverId: string; time: number } | null = null;
  bestSectors: [number | null, number | null, number | null] = [null, null, null];
  order: CarState[] = [];
  shake = 0;
  canvas: HTMLCanvasElement;

  private callbacks: EngineCallbacks;
  private readonly rng: () => number;
  private readonly seed: string;
  private readonly teamFactor: number;
  /** Every real driver and team, plus the player's custom team entry. */
  private readonly driverMap: Record<string, Driver>;
  private readonly teamMap: Record<string, Team>;
  private alive = false;
  private raf = 0;
  private lastFrame = 0;
  private accumulator = 0;
  private snapshotTimer = 0;
  private messageId = 1;
  private phaseTime = 0;
  private lightsHold = 1.2;
  private lightsHoldLeft = 1.2;
  private readonly controls: Controls = { throttle: 0, brake: 0, steer: 0, overtake: false };
  private assistSteer = 0;
  private assistBrake = 0;
  private assistThrottle = 0;
  readonly smooth: Controls = { throttle: 0, brake: 0, steer: 0, overtake: false };
  private falseStartRecorded = false;
  private readonly aiStates = new Map<CarState, AiBrainState>();
  private readonly qualiPlanByDriver = new Map<string, { attempts: { at: number; time: number }[]; next: number; best: number }>();
  private readonly qualiLaps: Record<string, number> = {};
  private lastOvertakeMsgZone = -1;
  private lastOvertakeMsgAt = -99;
  private finishHandled = false;
  private startCallDone = false;
  private engineerInfoIndex = 0;
  private lastEngineerAt = -99;
  private lastEngineerPos = 0;
  private lastEngineerLap = -1;
  private lastEngineerStops = 0;
  private lastEngineerGapKey = '';
  private lastEngineerInPit = false;
  private lastPitCallLap = -1;
  private tyreWarnStop = -1;
  private tyreWarnStage = 0;
  private pitSeq = 0;
  /** Stewards' pending decisions: each one runs when its review time is reached. */
  private reviews: { at: number; run: () => void }[] = [];
  private lastNfaAt = -99;
  private lastMistakeMsgAt = -99;
  /** Yellow flag: the incident point, the sector and the time it ends. */
  yellowS: number | null = null;
  yellowUntil = 0;
  yellowStart = -99;
  yellowSector = -1;
  /** How often race incidents happen. Can be changed during a race. */
  private incidentLevel: Incidents;
  /** Guaranteed rival incidents that keep every race lively (a yellow flag or a DNF). */
  private scriptedIncidents: { atDist: number; kind: 'yellow' | 'dnf'; done: boolean }[] = [];
  private lastBlueCallAt = -99;

  constructor(canvas: HTMLCanvasElement, config: EngineConfig, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.config = config;
    this.callbacks = callbacks;
    this.mode = config.mode;
    this.track = buildTrack(config.trackId, config.customTracks);
    this.rules = getRules(config.strictness);
    const custom = config.customCar;
    this.driverMap = Object.fromEntries(rosterDrivers(custom, true).map((d) => [d.id, d]));
    this.teamMap = Object.fromEntries(rosterTeams(custom, true).map((t) => [t.id, t]));
    this.weather = config.weather;
    this.wetness = config.weather === 'wet' ? 0.9 : 0;
    this.totalLaps = config.mode === 'race' && !config.freeDrive ? config.totalLaps : 0;
    this.mandatoryPit = config.mode === 'race' && config.weather === 'dry' && (config.mandatoryPit ?? true) && this.totalLaps >= 6;
    this.seed = config.seed ?? `${config.trackId}-${Date.now()}`;
    this.rng = seededRng(this.seed);
    this.incidentLevel = config.incidents ?? 'normal';
    this.cameraMode = config.camera ?? 'chase';
    this.showRacingLine = config.racingLine ?? true;
    // Driving assists: Full drives itself around the lap, Some gives light help.
    this.applyAssists();
    const playerDriver = this.driverMap[config.playerDriverId] ?? this.driverMap.antonelli ?? Object.values(this.driverMap)[0];
    this.teamFactor = this.paceFactorForTeam(playerDriver.teamId);

    if (config.mode === 'race') {
      this.initRace();
    } else {
      this.initQuali();
    }
    this.player = this.cars.find((c) => c.isPlayer) ?? this.cars[0];
    this.computeOrder();
    this.computeGaps();
    this.renderer = new Renderer(canvas, this.track, this);
  }

  // ─────────────────────────────── Setup ───────────────────────────────

  /** Pace factor of a team with this season's development applied. */
  private paceFactorForTeam(teamId: string): number {
    const override = this.config.teamPaceDeltas?.[teamId];
    if (override != null) return teamPaceFactor(teamId, override);
    const base = this.teamMap[teamId]?.paceDelta;
    return teamPaceFactor(teamId, base);
  }

  /** Full car pace factor for one driver: team package, team development and driver skill. */
  private paceFactorForDriver(driver: Driver): number {
    return this.paceFactorForTeam(driver.teamId) * driverPaceFactor(driver);
  }

  private makeCar(driver: Driver, ghost: boolean): CarState {
    const team = this.teamMap[driver.teamId] ?? customTeam(this.config.customCar);
    const isPlayer = driver.id === this.config.playerDriverId;
    const pace = this.paceFactorForDriver(driver);
    return {
      driver, team, isPlayer, ghost,
      x: 0, y: 0, angle: 0, v: 0, steer: 0, idxHint: 0, s: 0, d: 0, dist: 0,
      lapsCompleted: 0, sectorIndex: 0, sectorStartTime: 0, lapStartTime: 0, lapCuts: 0, lapMaxSpeed: 0, lapCheat: false,
      tentativeSectors: [null, null, null], sectors: [0, 0, 0], bestSectors: [null, null, null],
      lastLap: null, bestLap: null, lapTimes: [],
      tyre: this.wetness > 0.4 ? 'I' : 'M', tyreWear: 0, stintStartLap: 0, stops: 0, compoundsUsed: new Set(),
      nextTyre: 'M', boxRequested: false, inPit: false, pitEntryDist: 0, pitEntryD: 0, pitOrder: 0, pitU: 0, pitState: 'none', pitStopTimer: 0, pitStopTotal: 0, pitHalfCalled: false,
      ers: 1, straightMode: false, overtakeZone: -1, overtakeInZone: false, overtakeEligible: false, overtakeActive: false,
      penaltySeconds: 0, penaltyLog: [], trackLimitStrikes: 0, offtrackTime: 0, offtrackExcursion: false, contactCooldown: 0, bumpCooldown: 0,
      blueFlagTime: 0, blueFlagActive: false, blueFlagDone: false, blueLapper: null, blueGap: 0,
      position: 0, gridPosition: 0, intervalText: '', interval: null, intervalLaps: 0, gapAheadText: '', gapBehindText: '',
      finished: false, finishTime: null, dsq: false, dsqReason: null,
      aiPaceFactor: pace, aiLineBias: 0, launchDelay: 0, nextPitLap: Infinity, passOffset: 0, passOffsetTarget: 0, passTimer: 0,
      ghostFactor: pace, topSpeed: 0, damage: 0,
      retired: false, retireReason: null, pushedTime: 0, spinUntil: 0, spinCrash: false, spinSide: 1, mechAt: Infinity, engineTrouble: false, mechFailAt: Infinity,
      external: false, onlineId: null, onlineName: null,
    };
  }

  private applyAssists(): void {
    const a = this.config.assists;
    this.assistSteer = a === 'full' ? 0.9 : a === 'some' ? 0.45 : 0;
    this.assistBrake = a === 'full' ? 0.95 : a === 'some' ? 0.6 : 0;
    this.assistThrottle = a === 'full' ? 1 : 0;
  }

  /**
   * Each rival starts with its own line and a fresh plan. The race line and the
   * qualifying line are different for every driver and every circuit.
   */
  private makeAiState(driverId: string, _slot: number, mode: AiLineMode = 'race'): AiBrainState {
    const seed = rivalLineSeed(this.track.def.id, driverId, mode);
    return {
      line: prepareAiLine(createAiLine(seed, mode), this.track),
      passSide: 0,
      passD: 0,
      passUntil: 0,
      thinkIn: 0,
      targetSpeed: 0,
      throttle: 0,
      brake: 0,
      useOvertake: false,
      laneTarget: 0,
      steer: 0,
      stuckTime: 0,
    };
  }

  /** Full assists let the car drive itself. Used for crew calls, track limits and light contact. */
  get fullAssist(): boolean {
    return this.config.assists === 'full';
  }

  /** Change how fast the other drivers go. Takes effect at once, even in a race. */
  setPace(next: Pace): void {
    const prev = this.config.pace;
    if (next === prev) return;
    const ratio = paceFactor(next) / paceFactor(prev);
    this.config.pace = next;
    for (const car of this.cars) {
      if (car.ghost) car.ghostFactor *= ratio;
      else if (!car.isPlayer) car.aiPaceFactor *= ratio;
    }
  }

  /** Change the driving assists. Takes effect at once. */
  setAssists(next: Assists): void {
    if (next === this.config.assists) return;
    this.config.assists = next;
    this.applyAssists();
  }

  /** Change how often race incidents happen. Takes effect at once, even in a race. */
  setIncidents(next: Incidents): void {
    if (next === this.incidentLevel) return;
    this.incidentLevel = next;
    this.config.incidents = next;
    if (this.mode === 'race' && this.phase !== 'finished' && !this.config.freeDrive && !this.config.timeTrial) {
      this.scheduleScriptedIncidents();
    }
  }

  private initRace(): void {
    const grid = this.config.grid && this.config.grid.length >= 1 ? this.config.grid : rosterDrivers(this.config.customCar, false).map((d) => d.id);
    const paceMul = paceFactor(this.config.pace);
    const idxSeed = seededRng(this.seed + '-line');
    grid.forEach((id, slotIdx) => {
      const driver = this.driverMap[id];
      if (!driver) return;
      const car = this.makeCar(driver, false);
      car.gridPosition = slotIdx + 1;
      const slot = this.track.grid[slotIdx] ?? this.track.grid[this.track.grid.length - 1];
      car.dist = slot.dist;
      car.s = mod(slot.dist, this.track.L);
      car.d = slot.d;
      car.x = slot.x;
      car.y = slot.y;
      car.angle = slot.angle;
      car.passOffset = slot.d;
      car.passOffsetTarget = slot.d;
      car.idxHint = Math.floor(car.s / this.track.ds) % this.track.N;
      car.aiPaceFactor = this.paceFactorForDriver(driver) * paceMul;
      car.aiLineBias = (idxSeed() - 0.5) * 1.3;
      // Spread the launches: the best starters get away cleanly, the rest lose a few tenths.
      // This keeps the pack from arriving in turn 1 as one tight block.
      car.launchDelay = car.isPlayer ? 0 : 0.10 + this.rng() * 0.42 + (96 - driver.rating) * 0.0045;
      const reliability = this.config.teamReliability?.[driver.teamId] ?? 1;
      if (!car.isPlayer) {
        // Mechanical reliability: random problems (engine, gearbox), scaled by the incident level.
        const hazard = (0.0026 * INCIDENT_RATES[this.incidentLevel].mech * reliability) / this.track.L; // chance per metre
        const failDist = -Math.log(Math.max(1e-6, 1 - this.rng())) / hazard;
        car.mechAt = failDist < this.totalLaps * this.track.L * 1.02 ? failDist : Infinity;
      } else if (this.totalLaps >= 3 && !this.config.timeTrial) {
        // The player's car can break too, but less often than the 21 rival cars together.
        const hazard = (0.0021 * INCIDENT_RATES[this.incidentLevel].mech * reliability) / this.track.L;
        const failDist = -Math.log(Math.max(1e-6, 1 - this.rng())) / hazard;
        car.mechAt = failDist < this.totalLaps * this.track.L * 0.99 ? failDist : Infinity;
      }
      // Race-start tyre allocation.
      let startTyre: Compound;
      if (this.config.freeDrive) {
        // Track Time: soft tyres only, on a dry track.
        startTyre = 'S';
      } else if (this.wetness > 0.4) {
        startTyre = car.isPlayer ? (this.config.startTyre && !TYRES[this.config.startTyre].dry ? this.config.startTyre : 'I') : 'I';
      } else if (this.config.isSprintRace) {
        startTyre = car.isPlayer ? (this.config.startTyre ?? 'S') : 'S';
      } else if (car.isPlayer) {
        startTyre = this.config.startTyre && TYRES[this.config.startTyre].dry ? this.config.startTyre : 'M';
      } else {
        startTyre = slotIdx < 4 ? 'S' : slotIdx < 12 ? 'M' : 'H';
      }
      car.tyre = startTyre;
      car.compoundsUsed.add(startTyre);
      car.nextTyre = this.suggestNextTyre(car, startTyre, true);
      // Pit strategy.
      if (this.mode === 'race') {
        if (this.mandatoryPit) {
          const jitter = this.rng() * 0.2;
          const planned = clamp(Math.round(this.totalLaps * (0.4 + jitter) + ((slotIdx % 7) - 3) * 0.4), 2, Math.max(2, this.totalLaps - 1));
          car.nextPitLap = planned;
        } else {
          const life = Math.floor((88 / wearPerLap(startTyre, this.track.def.abrasion, this.wetness)));
          car.nextPitLap = life < this.totalLaps - 1 ? clamp(life, 2, Math.max(2, this.totalLaps - 1)) : Infinity;
        }
      }
      this.cars.push(car);
      if (!car.isPlayer) this.aiStates.set(car, this.makeAiState(driver.id, slotIdx, 'race'));
    });
    // Online rivals: semi-transparent ghost cars. Their positions come from Realtime messages.
    const fallbackDriver = this.driverMap[this.config.playerDriverId] ?? this.driverMap.antonelli ?? Object.values(this.driverMap)[0];
    (this.config.ghostRivals ?? []).forEach((rival, idx) => {
      const base = this.driverMap[rival.driverId ?? ''] ?? fallbackDriver;
      const username = rival.username.trim() || 'Player';
      const synthetic: Driver = {
        ...base,
        id: `online-${rival.id}`,
        name: username,
        firstName: username,
        lastName: username,
        code: username.slice(0, 3).toUpperCase().padEnd(3, 'X'),
        number: 0,
      };
      const car = this.makeCar(synthetic, true);
      car.external = true;
      car.onlineId = rival.id;
      car.onlineName = username;
      const slot = this.track.grid[Math.min(idx + 1, this.track.grid.length - 1)];
      const startDist = (slot?.dist ?? -30) - (idx % 4) * 5;
      car.dist = startDist;
      car.s = mod(startDist, this.track.L);
      car.d = slot?.d ?? this.track.racingOffsetAt(car.s);
      const pos = this.track.posAt(car.s, car.d);
      car.x = pos.x;
      car.y = pos.y;
      car.angle = pos.angle;
      car.idxHint = Math.floor(car.s / this.track.ds) % this.track.N;
      car.tyre = this.wetness > 0.4 ? 'I' : 'M';
      car.compoundsUsed.add(car.tyre);
      car.nextTyre = car.tyre;
      this.cars.push(car);
    });
    // Track Time: create the faint ghost car of the saved best clean lap for this circuit.
    if (this.config.freeDrive && isUsableGhost(this.config.bestLapGhost)) {
      this.bestGhost = this.config.bestLapGhost;
      this.ensureBestGhostCar();
    }
    // Races get a guaranteed set of yellow flags and retirements for the chosen level.
    this.scheduleScriptedIncidents();
  }

  private initQuali(): void {
    const q = this.config.quali;
    if (!q) throw new Error('Qualifying session needs a quali config');
    this.remainingTime = q.duration;
    const tyre: Compound = this.wetness > 0.4 ? 'I' : 'S';
    const active = q.activeDrivers;
    const paceMul = paceFactor(this.config.pace);
    let ghostIndex = 0;
    const ghostCount = Math.max(1, active.filter((id) => id !== this.config.playerDriverId).length);
    for (const id of active) {
      const driver = this.driverMap[id];
      if (!driver) continue;
      const isPlayer = id === this.config.playerDriverId;
      const car = this.makeCar(driver, !isPlayer);
      car.tyre = tyre;
      car.compoundsUsed.add(tyre);
      car.nextTyre = tyre;
      car.ers = 1;
      car.gridPosition = 0;
      car.aiPaceFactor = this.paceFactorForDriver(driver) * paceMul;
      car.ghostFactor = this.paceFactorForDriver(driver) * Math.max(0.9, paceMul + 0.012);
      if (isPlayer) {
        car.dist = 0;
        car.s = 0;
        car.d = this.track.racingOffsetAt(0);
        const pos = this.track.posAt(0, car.d);
        car.x = pos.x;
        car.y = pos.y;
        car.angle = pos.angle;
        car.idxHint = 0;
        car.v = 56;
        car.lapStartTime = 0;
        car.sectorStartTime = 0;
      } else {
        const s0 = mod((ghostIndex + 1) * (this.track.L / (ghostCount + 1)) + (this.rng() - 0.5) * 45, this.track.L);
        ghostIndex++;
        car.dist = s0;
        car.s = s0;
        car.d = this.track.racingOffsetAt(s0);
        const pos = this.track.posAt(s0, car.d);
        car.x = pos.x;
        car.y = pos.y;
        car.angle = pos.angle;
        car.idxHint = Math.floor(s0 / this.track.ds) % this.track.N;
        car.v = this.track.speedAt(s0) * car.ghostFactor * 0.95;
        // Rivals in qualifying use their own qualifying line, separate from their race line.
        this.aiStates.set(car, this.makeAiState(driver.id, ghostIndex + 100, 'quali'));
      }
      this.cars.push(car);
    }
    for (const entry of q.plan) {
      if (entry.driverId === this.config.playerDriverId) continue;
      this.qualiPlanByDriver.set(entry.driverId, {
        attempts: entry.attempts,
        next: 0,
        best: Infinity,
      });
    }
    // Push plan entries through in sorted time order within the loop.
  }

  // ─────────────────────────────── Public API ───────────────────────────────

  start(): void {
    if (this.alive) return;
    this.alive = true;
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.emitSnapshot();
  }

  destroy(): void {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.renderer.destroy();
  }

  setControls(next: Partial<Controls>): void {
    // A bad input number (NaN or Infinity) must never reach the car physics.
    if ('throttle' in next) this.controls.throttle = Number.isFinite(next.throttle) ? clamp(next.throttle ?? 0, 0, 1) : 0;
    if ('brake' in next) this.controls.brake = Number.isFinite(next.brake) ? clamp(next.brake ?? 0, 0, 1) : 0;
    if ('steer' in next) this.controls.steer = Number.isFinite(next.steer) ? clamp(next.steer ?? 0, -1, 1) : 0;
    if ('overtake' in next) this.controls.overtake = !!next.overtake;
  }

  setCameraMode(mode: 'chase' | 'north'): void {
    this.cameraMode = mode;
    if (this.renderer) this.renderer.onCameraChanged();
  }

  setRacingLine(show: boolean): void {
    this.showRacingLine = show;
  }

  togglePause(): boolean {
    if (this.phase === 'finished') return this.paused;
    this.paused = !this.paused;
    this.lastFrame = performance.now();
    this.accumulator = 0;
    if (this.paused) {
      this.controls.throttle = 0;
      this.controls.brake = 0;
      this.controls.steer = 0;
      this.controls.overtake = false;
    }
    this.emitSnapshot();
    return this.paused;
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.togglePause();
  }

  /** Begin the session from the pre-session grid/intro overlay. */
  go(): void {
    if (this.phase !== 'prestart') return;
    this.phaseTime = 0;
    if (this.mode === 'race') {
      this.phase = 'lights';
      this.lightsOn = 0;
      this.lightsHold = 0.55 + this.rng() * 1.05;
      this.lightsHoldLeft = this.lightsHold;
      this.falseStartRecorded = false;
      this.startCallDone = false;
      this.lastEngineerAt = -99;
      this.lastEngineerPos = 0;
      this.lastEngineerStops = 0;
      this.lastEngineerGapKey = '';
      this.lastEngineerInPit = false;
      this.tyreWarnStop = -1;
      this.tyreWarnStage = 0;
      this.addMessage('GET READY — LIGHTS COMING ON. DO NOT MOVE EARLY.', 'info', 'mechanic');
      this.callbacks.onFx?.('radio');
    } else {
      this.phase = 'racing';
      this.raceTime = 0;
      this.player.lapStartTime = 0;
      this.player.sectorStartTime = 0;
      this.player.lapMaxSpeed = 0;
      this.player.lapCheat = false;
      this.addMessage(`QUALIFYING Q${(this.config.quali?.segment ?? 0) + 1} — GREEN LIGHT`, 'flag');
      this.callbacks.onFx?.('lights');
    }
    this.emitSnapshot();
  }

  /** Retire the player's car from the race (from the pause menu). */
  retirePlayer(): void {
    if (this.mode !== 'race' || this.phase !== 'racing' || this.player.retired || this.player.finished) return;
    this.retireCar(this.player, 'Retired from the race');
    this.finishRace();
  }

  /** Track Time: end the free drive and show the result with the best clean lap. */
  endFreeDrive(): void {
    if (!this.config.freeDrive || this.mode !== 'race' || this.phase !== 'racing' || this.player.retired || this.player.finished) return;
    this.finishRace();
  }

  togglePitRequest(): void {
    if (this.mode !== 'race' || this.config.timeTrial || this.phase !== 'racing' || this.paused) return;
    const p = this.player;
    if (p.inPit || p.finished || p.retired) return;
    if (p.boxRequested) {
      p.boxRequested = false;
      this.addMessage('BOX CANCELLED — STAY OUT', 'info');
    } else {
      p.boxRequested = true;
      // Tell the player clearly if the pit entry for this lap has already gone past.
      const s = mod(p.dist, this.track.L);
      const toEntry = mod(this.track.pitEntryS - s, this.track.L);
      const toLine = this.track.L - s;
      const nextLap = p.dist >= 0 && toEntry > toLine - 10;
      this.addMessage(
        nextLap
          ? `BOX NEXT LAP — ${TYRES[p.nextTyre].name.toUpperCase()} READY (PIT ENTRY FOR THIS LAP ALREADY PASSED)`
          : `BOX THIS LAP — ${TYRES[p.nextTyre].name.toUpperCase()} READY`,
        'info',
      );
    }
    this.callbacks.onFx?.('radio');
    this.emitSnapshot();
  }

  cycleNextTyre(dir = 1): void {
    const p = this.player;
    if (this.config.freeDrive) return;
    if (p.inPit && p.pitState !== 'entering') return;
    const options: Compound[] = this.wetness > 0.4 ? ['I', 'W'] : ['S', 'M', 'H'];
    let i = options.indexOf(p.nextTyre);
    if (i < 0) i = 0;
    else i = mod(i + dir, options.length);
    // If it's dry and mandatory pit applies, prefer a different compound from the current one.
    let guard = 0;
    while (this.mandatoryPit && options.length > 1 && options[i] === p.tyre && guard++ < options.length) {
      i = mod(i + 1, options.length);
    }
    p.nextTyre = options[i];
    this.addMessage(`NEXT TYRE: ${TYRES[p.nextTyre].name.toUpperCase()}`, 'info');
    this.emitSnapshot();
  }

  setNextTyre(compound: Compound): void {
    if (this.config.freeDrive) return;
    const allowed: Compound[] = this.wetness > 0.4 ? ['I', 'W'] : ['S', 'M', 'H'];
    if (allowed.includes(compound)) {
      this.player.nextTyre = compound;
      this.emitSnapshot();
    }
  }

  // ─────────────────────────────── Loop ───────────────────────────────

  private frame = (now: number): void => {
    if (!this.alive) return;
    const dt = Math.min(0.1, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    if (!this.paused) {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= STEP && steps < 10 && this.alive) {
        this.step(STEP);
        this.accumulator -= STEP;
        steps++;
      }
      if (steps >= 10) this.accumulator = 0;
      this.snapshotTimer -= dt;
      if (this.snapshotTimer <= 0 && this.alive) {
        this.snapshotTimer = 0.065;
        this.emitSnapshot();
      }
    } else {
      this.snapshotTimer -= dt;
      if (this.snapshotTimer <= 0) {
        this.snapshotTimer = 0.2;
        this.emitSnapshot();
      }
    }
    if (this.renderer) this.renderer.render(dt);
    if (this.alive) this.raf = requestAnimationFrame(this.frame);
  };

  private step(dt: number): void {
    if (this.phase === 'lights') {
      this.stepLights(dt);
      return;
    }
    if (this.phase !== 'racing') return;

    this.raceTime += dt;
    // Yellow flag ends when race control says the track is clear.
    if (this.yellowS != null && this.raceTime >= this.yellowUntil) {
      this.yellowS = null;
      this.yellowSector = -1;
      this.addMessage('GREEN FLAG — TRACK IS CLEAR', 'flag', 'control');
      this.callbacks.onFx?.('radio');
    }
    this.runReviews();
    if (this.mode === 'quali') {
      this.remainingTime = Math.max(0, this.remainingTime - dt);
      this.revealQualiAttempts();
      if (this.remainingTime <= 0) {
        this.endQuali();
        return;
      }
    }

    this.smoothInputs(dt);
    this.computeOrder();

    this.stepPlayer(dt);
    this.updateBestGhostCar();
    for (const car of this.cars) {
      if (car.isPlayer || car.external) continue;
      if (car.ghost) this.stepGhost(car, dt);
      else this.stepAI(car, dt);
    }
    this.resolveCollisions(dt);

    for (const car of this.cars) {
      if (car.contactCooldown > 0) car.contactCooldown -= dt;
      if (car.bumpCooldown > 0) car.bumpCooldown -= dt;
      if (car.pushedTime > 0) car.pushedTime = Math.max(0, car.pushedTime - dt);
    }
    this.shake = Math.max(0, this.shake - dt * 5.5);
    this.updateBlueFlag(dt);
    this.updateScriptedIncidents();

    this.computeOrder();
    this.computeGaps();
    if (this.mode === 'race' && this.phase === 'racing' && !this.config.freeDrive) this.updateEngineer();

    if (this.phase === 'racing' && (this.player.finished || (this.mode === 'race' && this.player.retired))) {
      this.finishRace();
    }
  }

  private stepLights(dt: number): void {
    // Online race: every player starts from the same server-independent clock, so all
    // cars get lights out at the same moment even when their page loads a little later.
    if (this.config.syncStartAt != null) {
      const left = this.config.syncStartAt - Date.now();
      const count = clamp(Math.ceil((1 - left / 6500) * 5), 1, 5);
      if (count !== this.lightsOn) {
        this.lightsOn = count;
        this.callbacks.onFx?.('countdown', count);
        this.emitSnapshot();
      }
      if (left <= 0) this.startRace();
      return;
    }
    this.phaseTime += dt;
    // FIA jump start rule: any throttle before lights out is a false start under every rule set.
    // Track Time is free driving: no jump-start penalty there.
    if (!this.config.freeDrive && !this.falseStartRecorded && this.phaseTime > 0.45 && this.controls.throttle > 0.55) {
      this.falseStartRecorded = true;
      this.registerFalseStart();
    }
    const count = clamp(Math.floor((this.phaseTime - 0.4) / 0.62) + 1, 0, 5);
    if (count !== this.lightsOn) {
      this.lightsOn = count;
      this.callbacks.onFx?.('countdown', count);
      if (count === 3) this.addMessage('HOLD IT... WAIT FOR LIGHTS OUT.', 'info', 'mechanic');
    }
    if (this.lightsOn >= 5) {
      this.lightsHoldLeft -= dt;
      if (this.lightsHoldLeft <= 0) {
        this.startRace();
      }
    }
  }

  private startRace(): void {
    this.phase = 'racing';
    this.lightsOn = 0;
    this.lightsOut = true;
    this.raceTime = 0;
    this.phaseTime = 0;
    this.yellowS = null;
    this.yellowUntil = 0;
    this.yellowSector = -1;
    this.reviews.length = 0;
    for (const car of this.cars) {
      car.lapStartTime = 0;
      car.sectorStartTime = 0;
      car.lapMaxSpeed = 0;
      car.lapCheat = false;
    }
    this.lapLog = [];
    if (this.config.freeDrive) {
      this.resetLapGhostCapture(this.player.dist);
      this.updateBestGhostCar();
    }
    this.addMessage('LIGHTS OUT — GO, GO, GO!', 'flag', 'mechanic');
    this.addMessage('GREEN FLAG — LAP 1', 'info', 'control');
    this.callbacks.onFx?.('lights');
    this.emitSnapshot();
  }

  private registerFalseStart(): void {
    if (this.config.freeDrive) return;
    const p = this.player;
    const pen = this.rules.falseStartPenalty;
    this.addPenalty(p, pen, 'Jump start (FIA rulebook)');
    this.addMessage(`Jump start: plus ${pen} seconds. Stay calm and push.`, 'warn', 'mechanic');
    this.callbacks.onFx?.('penalty');
  }

  private smoothInputs(dt: number): void {
    const raw = this.controls;
    const brakeTarget = raw.brake;
    const throttleTarget = brakeTarget > 0.05 ? 0 : raw.throttle;
    this.smooth.throttle = approach(this.smooth.throttle, throttleTarget, dt * (throttleTarget > this.smooth.throttle ? 12 : 16));
    this.smooth.brake = approach(this.smooth.brake, brakeTarget, dt * (brakeTarget > this.smooth.brake ? 20 : 12));
    const steerTarget = raw.steer;
    const reversing = steerTarget !== 0 && this.smooth.steer !== 0 && Math.sign(steerTarget) !== Math.sign(this.smooth.steer);
    // Faster steering response: the wheel reaches the input quicker, and returns to centre quicker.
    this.smooth.steer = approach(this.smooth.steer, steerTarget, dt * (reversing ? 26 : steerTarget === 0 ? 20 : 18));
    this.smooth.overtake = raw.overtake;
  }

  // ─────────────────────────────── Player physics ───────────────────────────────

  /** Safety: put a car with a bad position or heading back on the track. */
  private recoverPlayerPosition(car: CarState): void {
    const L = this.track.L;
    const s = Number.isFinite(car.s) ? mod(car.s, L) : 0;
    const halfW = this.track.halfWidthAt(s) * 0.6;
    const d = Number.isFinite(car.d) ? clamp(car.d, -halfW, halfW) : 0;
    const pos = this.track.posAt(s, d);
    car.s = s;
    car.d = d;
    car.x = pos.x;
    car.y = pos.y;
    car.angle = pos.angle;
    car.idxHint = Math.floor(s / this.track.ds) % this.track.N;
    car.v = Number.isFinite(car.v) ? clamp(car.v, 0, 30) : 0;
  }

  /**
   * One physics step for a car: steering, grip, engine, brakes, drag and ERS.
   * The player's car and every rival car use this same function.
   */
  private advanceCarPhysics(car: CarState, dt: number, ctrl: Controls, offTrack: boolean): { newV: number; ratio: number } {
    const T = this.track;
    const v = car.v;
    const inZone = T.zoneAtS(car.s);
    this.trackZoneState(car, inZone);

    // Steering angle and yaw.
    const teamFactor = car.isPlayer ? this.teamFactor : this.paceFactorForTeam(car.team.id);
    const wearGrip = this.mode === 'quali' ? 1 : baseTyreGrip(car.tyreWear);
    const suit = tyreSuitability(car.tyre, this.wetness);
    const progressFrac = this.mode === 'race' && this.totalLaps > 0 ? clamp(car.dist / (this.totalLaps * T.L), 0, 1) : 0;
    const fuelMult = this.mode === 'race' ? 0.992 + 0.008 * progressFrac : 1;
    const damageMult = 1 - 0.1 * car.damage;
    const gripMult = teamFactor * wearGrip * suit * fuelMult * damageMult;
    const surfaceGrip = offTrack ? 0.84 : 1;
    const maxLat = (LAT_A + LAT_B * v * v) * gripMult * surfaceGrip;
    // Less steering lock at high speed: full lock still corners at the grip limit, but
    // small inputs are calmer at 300 km/h.
    // More steering lock: the car can turn its wheels further at every speed.
    const maxSteerAngle = 0.80 / (1 + v * 0.045);
    const desiredYaw = (v / 3.6) * Math.tan(clamp(ctrl.steer, -1, 1) * maxSteerAngle);
    const gripYaw = maxLat / Math.max(v, 5);
    const yawRate = clamp(desiredYaw, -gripYaw, gripYaw);
    const ratio = Math.abs(desiredYaw) / (gripYaw + 1e-6);
    car.angle = wrapAngle(car.angle + yawRate * dt);

    // Active aero + Overtake Mode.
    const straight = inZone !== null && ctrl.brake < 0.2 && v > 12 && car.v < TOP_REF;
    car.straightMode = straight;
    const eligible = this.overtakeEligibility(car, inZone);
    car.overtakeEligible = eligible;
    const active = eligible && ctrl.overtake && car.ers > 0.02 && v > 15 && ctrl.brake < 0.2;
    car.overtakeActive = active;
    this.updateERS(car, dt, active, ctrl.brake);

    // Longitudinal forces.
    const traction = 0.72 + 0.28 * suit * wearGrip;
    let engine = ENGINE_POWER * teamFactor * fuelMult * traction * damageMult * (car.engineTrouble ? 0.82 : 1) * (straight ? 1.06 : 1) * Math.max(0, 1 - v / TOP_REF) * ctrl.throttle;
    if (active) engine += 4.0 * teamFactor * traction;
    if (offTrack) engine *= 0.72;
    const drag = 0.25 + (straight ? 0.000065 : 0.00013) * v * v + (offTrack ? 0.5 + 0.035 * v : 0);
    // Rain: the car slides more and brakes later. The tyres give less grip and the car
    // loses more speed when the driver asks for more than the grip allows.
    const wet = this.wetness;
    const brakeDecel = ctrl.brake * BRAKE_DECEL * (offTrack ? 0.7 : 1) * (suit > 0.85 ? 1 : 0.88) * (1 - 0.12 * wet);
    let accel = engine - drag - brakeDecel;
    // Very light scrub only when the driver asks for much more than the grip allows.
    // The car keeps its speed in a corner and can still gain speed there.
    if (ratio > 1.15) accel -= Math.min(1.5, (ratio - 1.15) * 0.7) * (1 + 0.6 * wet);
    const newV = clamp(v + accel * dt, 0, TOP_SPEED);
    return { newV, ratio };
  }

  private stepPlayer(dt: number): void {
    const car = this.player;
    if (car.finished || car.retired) return;
    // A bad number from input or physics must never move the car (or the camera) off the track.
    if (!Number.isFinite(car.x) || !Number.isFinite(car.y) || !Number.isFinite(car.angle)) this.recoverPlayerPosition(car);
    if (!Number.isFinite(car.v) || car.v < 0) car.v = 0;
    // Full assists: the crew calls the mandatory pit stop and fits a legal compound.
    if (this.fullAssist && this.mode === 'race' && this.mandatoryPit && this.phase === 'racing' && !car.inPit && !car.boxRequested && car.stops === 0) {
      if (!Number.isFinite(car.nextPitLap)) car.nextPitLap = clamp(Math.round(this.totalLaps * 0.44), 2, Math.max(2, this.totalLaps - 1));
      if (car.lapsCompleted + 1 >= car.nextPitLap && car.s < this.track.pitEntryS - 8) {
        car.nextTyre = this.suggestNextTyre(car, car.tyre, false);
        car.boxRequested = true;
        car.nextPitLap = Infinity; // one crew-called stop is enough with full assists
        this.addMessage(`CREW CALL: BOX THIS LAP — ${TYRES[car.nextTyre].name.toUpperCase()} READY`, 'info', 'mechanic');
        this.callbacks.onFx?.('radio');
      }
    }
    // The player's car can break too: a sudden engine failure, or a loss of power that
    // gets worse until the engine stops.
    if (this.mode === 'race' && this.phase === 'racing' && !car.inPit && !this.config.freeDrive) {
      if (car.mechAt !== Infinity && car.dist >= car.mechAt) {
        car.mechAt = Infinity;
        if (this.rng() < 0.4) {
          this.retireCar(car, 'Engine');
          return;
        }
        car.engineTrouble = true;
        car.mechFailAt = this.raceTime + 25 + this.rng() * 40;
        this.addMessage('ENGINE TROUBLE — LOSS OF POWER AND SMOKE FROM THE BACK OF THE CAR. KEEP GOING OR RETIRE FROM THE PAUSE MENU.', 'flag', 'control');
        this.callbacks.onFx?.('radio');
      } else if (car.engineTrouble && this.raceTime >= car.mechFailAt) {
        this.retireCar(car, 'Engine');
        return;
      }
    }
    if (car.inPit) {
      this.stepPit(car, dt);
      return;
    }

    const now = this.raceTime;
    const prevInfo = this.track.nearest(car.x, car.y, car.idxHint);
    car.idxHint = prevInfo.idx;
    car.s = prevInfo.s;
    car.d = prevInfo.d;
    const prevS = car.s;
    const prevX = car.x;
    const prevY = car.y;
    const prevDist = car.dist;
    const offTrack = Math.abs(car.d) > this.track.halfWidthAt(car.dist) + 0.15;
    const ctrl = this.smooth;
    let brake = ctrl.brake;
    let throttle = brake > 0.05 ? 0 : ctrl.throttle;
    const v = car.v;

    // Driving aids: automatic braking for the next corner, optional auto-throttle.
    if (this.assistBrake > 0 && v > 4) {
      let safeSpeed = Infinity;
      for (let k = 0; k <= 230; k += 6) {
        const sk = this.track.speedAt(mod(car.s + k, this.track.L));
        const allowed = Math.sqrt(sk * sk + 2 * 24 * k);
        if (allowed < safeSpeed) safeSpeed = allowed;
      }
      safeSpeed *= 0.9;
      // A planned pit stop: slow to the pit-lane limit before the entry line.
      if (this.mode === 'race' && car.boxRequested) {
        const toEntry = mod(this.track.pitEntryS - car.s, this.track.L);
        if (toEntry < 160) safeSpeed = Math.min(safeSpeed, Math.sqrt(PIT_LIMIT * PIT_LIMIT + 2 * 24 * toEntry));
      }
      if (v > safeSpeed + 0.4) {
        const need = clamp((v - safeSpeed) * 0.38 + 0.16, 0, 1) * this.assistBrake;
        if (need > brake) brake = need;
        throttle = 0;
      }
    }
    if (brake > 0.05) throttle = 0;
    else if (this.assistThrottle > 0) throttle = Math.max(throttle, 1);
    // Full assists: when a faster car is lapping you, ease off so it can pass and clear the blue flag.
    if (this.fullAssist && this.mode === 'race' && car.blueFlagActive && car.blueLapper && car.blueGap > -4 && car.blueGap < 80) {
      throttle = Math.min(throttle, 0.78);
    }

    // Smooth steering curve: a small stick move gives a small correction near the centre,
    // and full lock comes at the edge. This makes it much easier to hold a straight line.
    const steerRaw = clamp(ctrl.steer, -1, 1);
    let steerInput = steerRaw * (0.38 + 0.62 * Math.abs(steerRaw));
    // Steering assist: gently follow the racing line. Player input is always added.
    if (this.assistSteer > 0) {
      const sAhead = mod(car.s + 8 + v * 0.42, this.track.L);
      let targetOffset = this.track.racingOffsetAt(sAhead) * 0.45;
      // A planned pit stop: the steering aid moves the car to the pit side.
      if (this.mode === 'race' && car.boxRequested && mod(this.track.pitEntryS - car.s, this.track.L) < 170) {
        targetOffset = this.track.pitSide * this.track.halfWidthAt(sAhead) * 0.72;
      } else if (this.mode === 'race' && car.blueFlagActive && car.blueLapper) {
        // Blue flag: the steering aid moves the car off the racing line so the lapping car can pass.
        targetOffset = this.blueYieldOffset(car, this.track.halfWidthAt(sAhead) * 0.72);
      }
      const pa = this.track.posAt(sAhead, targetOffset);
      const errA = wrapAngle(Math.atan2(pa.y - car.y, pa.x - car.x) - car.angle);
      const autoSteer = clamp(errA * 3.2, -1, 1);
      steerInput = clamp(steerInput * (1 - this.assistSteer) + autoSteer * this.assistSteer, -1, 1);
    }
    // Straight-line help: on a straight, a light electronic assist keeps the car pointing
    // along the track. A thumb that is not exactly centred no longer makes the car wander.
    if (v > 6 && Math.abs(steerInput) < 0.9) {
      const i0 = car.idxHint;
      const T = this.track;
      const straight = Math.abs(T.kappaSmooth[i0]) < 0.0032
        && Math.abs(T.kappaSmooth[(i0 + 12) % T.N]) < 0.0032
        && Math.abs(T.kappaSmooth[(i0 + 24) % T.N]) < 0.0032;
      if (straight) {
        const align = wrapAngle(T.angle[i0] - car.angle);
        if (Math.abs(align) < 0.4) steerInput = clamp(steerInput + align * 1.8, -1, 1);
      }
    }

    // Steering, grip, engine, brakes and ERS use the same physics as every rival car.
    const phys = this.advanceCarPhysics(car, dt, { throttle, brake, steer: steerInput, overtake: ctrl.overtake }, offTrack);
    const newV = phys.newV;
    // Anti-cheat: remember the fastest speed of this lap. The speed before the step
    // is included, so a speed injected from outside the physics is also caught.
    car.lapMaxSpeed = Math.max(car.lapMaxSpeed, v, newV);
    car.v = newV;
    if (newV > car.topSpeed) car.topSpeed = newV;

    // Move.
    car.x += Math.cos(car.angle) * car.v * dt;
    car.y += Math.sin(car.angle) * car.v * dt;

    let info = this.track.nearest(car.x, car.y, car.idxHint);
    car.idxHint = info.idx;
    const playerBoundary = this.track.boundaryAt(info.idx, info.d >= 0 ? 1 : -1);
    if (Math.abs(info.d) > playerBoundary - 1.05) {
      this.collideBarrier(car, info);
      if (car.retired) return;
      info = this.track.nearest(car.x, car.y, car.idxHint);
      car.idxHint = info.idx;
    }
    car.s = info.s;
    car.d = info.d;
    const dsMove = mod(car.s - prevS + this.track.L / 2, this.track.L) - this.track.L / 2;
    // Anti-cheat: a jump in the car position (teleport) makes this lap invalid.
    // Use the real movement distance, because the track distance can be larger on
    // a tight corner and the nearest-node projection can snap by one track step.
    const moved = Math.hypot(car.x - prevX, car.y - prevY);
    if (car.isPlayer && !stepDistanceOk(moved, dt)) car.lapCheat = true;
    let newDist = prevDist + dsMove;
    if (Math.abs(dsMove) > this.track.L * 0.25) newDist = prevDist;

    // Tyre wear and track limits. Track Time tyres never wear.
    if (this.mode === 'race' && !this.config.freeDrive) {
      const rate = wearPerLap(car.tyre, this.track.def.abrasion, this.wetness) * (car.v * dt / this.track.L) * (offTrack ? 1.7 : 1);
      car.tyreWear = clamp(car.tyreWear + rate, 0, 100);
    }
    this.updateTrackLimits(car, offTrack, dt);

    // Pit entry.
    const crossedEntry = this.mode === 'race' && car.boxRequested && this.track.crossed(prevS, car.s, this.track.pitEntryS);
    if (crossedEntry) {
      const entryDist = prevDist + mod(this.track.pitEntryS - prevS, this.track.L);
      const clamped = Math.min(entryDist, newDist);
      this.updateTiming(car, prevDist, clamped, now);
      car.dist = clamped;
      this.enterPit(car);
      return;
    }

    car.dist = newDist;
    // Track Time: record the clean-lap ghost trace (distance along the lap and lateral offset).
    if (this.config.freeDrive) this.captureLapGhost(now - car.lapStartTime, car.dist - this.lapGhostStartDist, car.d);
    if (newDist > prevDist) this.updateTiming(car, prevDist, newDist, now);
    this.checkOvertakeDetection(car, prevS, car.s);
  }

  private collideBarrier(car: CarState, info: { idx: number; d: number }): void {
    const side = info.d >= 0 ? 1 : -1;
    const boundary = this.track.boundaryAt(info.idx, side) - 1.05;
    const excess = Math.abs(info.d) - boundary;
    car.x -= this.track.nx[info.idx] * side * excess;
    car.y -= this.track.ny[info.idx] * side * excess;
    const tangent = this.track.angle[info.idx];
    const diff = wrapAngle(car.angle - tangent);
    const headingOut = side * Math.sin(diff) > 0;
    if (headingOut) {
      const impact = Math.abs(Math.sin(diff)) * car.v;
      car.angle = wrapAngle(tangent - side * 0.055);
      car.v *= clamp(1 - impact * (this.fullAssist ? 0.014 : 0.024), 0.6, 1);
      if (impact > 5 && !this.fullAssist) {
        // A hard hit into the barrier breaks the car. Lighter hits add damage; when the
        // damage is too high, the car is out of the race.
        const dmg = clamp((impact - 5) * 0.016, 0, 0.4);
        car.damage += dmg;
        this.fxQueue.push({ type: 'sparks', x: car.x, y: car.y, angle: car.angle, strength: clamp(impact / 15, 0.3, 1.2) });
        if (car.isPlayer) {
          this.shake = Math.max(this.shake, clamp(impact * 0.06, 0.2, 1.4));
          this.callbacks.onFx?.('impact', clamp(impact / 20, 0.2, 1));
          if (this.mode === 'race' && (impact > 26 || car.damage >= 1)) {
            car.damage = 1;
            this.retireCar(car, 'Crash');
          }
        } else if (this.mode === 'race' && (impact > 32 || car.damage >= 1)) {
          // A rival crash is reported through the normal retirement message and yellow flag.
          car.damage = 1;
          this.retireCar(car, 'Accident');
        }
      } else {
        this.fxQueue.push({ type: 'sparks', x: car.x, y: car.y, angle: car.angle, strength: 0.25 });
      }
    } else {
      car.angle = wrapAngle(tangent - side * 0.07);
      car.v *= 0.986;
    }
  }

  private updateTrackLimits(car: CarState, offTrack: boolean, dt: number): void {
    // Track Time is free driving: no cuts, no warnings and no penalties.
    if (this.config.freeDrive) return;
    // Full assists: the auto-driver is never given track-limit warnings or lap deletions.
    if (car.isPlayer && this.fullAssist) return;
    // Rival cars, retired cars and a car in a spin are not judged.
    if (!car.isPlayer || car.retired || this.raceTime < car.spinUntil) return;
    const T = this.track;
    const s = mod(car.dist, T.L);
    // Real-world rule: a wheel on the kerb is fine. It only counts when the whole car is
    // clearly past the white line (more than about one metre), at a corner entry or exit
    // where a driver could gain time, and for long enough to be a real cut (0.3 s).
    const hw = T.halfWidthAt(s);
    // The car is 2.0 m wide. When the car centre is more than 1.0 m past the white line,
    // all four wheels are over the line. Two wheels over the line is legal, like in real
    // racing. The 0.02 m margin covers the bodywork.
    // The body is 2.0 m wide, so the whole car is clearly over the line when the centre is
    // more than 1.12 m past it. A slow car that has spun or is crawling back gains nothing.
    const clearOver = Math.abs(car.d) > hw + 1.12;
    const judged = clearOver && T.isLimitZone(s) && car.pushedTime <= 0 && car.contactCooldown <= 0.1 && !car.inPit && car.v > 10;
    if (judged) {
      car.offtrackTime += dt;
      if (car.offtrackTime > 0.4 && !car.offtrackExcursion) {
        car.offtrackExcursion = true;
        if (this.mode === 'quali' || this.config.timeTrial) {
          car.lapCuts++;
        } else {
          car.trackLimitStrikes++;
          this.applyTrackLimitRuling(car);
        }
      }
    } else if (!clearOver || Math.abs(car.d) < hw + 0.5) {
      car.offtrackTime = 0;
      car.offtrackExcursion = false;
    }
    void offTrack;
  }

  private applyTrackLimitRuling(car: CarState): void {
    const n = car.trackLimitStrikes;
    const limit = this.rules.trackWarnLimit;
    if (n <= limit) {
      this.addMessage(`TRACK LIMITS: ${n}/${limit} — WARNING`, 'warn', 'control');
      return;
    }
    if (this.rules.trackPenalty > 0) {
      if (this.rules.trackWarnLimit === 0) {
        // Zero tolerance: first cut, no warning.
        this.addMessage('TRACK LIMITS — NOTED. STEWARDS ARE REVIEWING IT.', 'warn', 'control');
        this.review(2.2, () => {
          if (this.mode !== 'race' || this.phase !== 'racing') return;
          this.addPenalty(car, this.rules.trackPenalty, 'Track limits');
          this.callbacks.onFx?.('penalty');
        });
      } else {
        // Smart stewards: look at the cut first, then decide.
        this.addMessage('TRACK LIMITS — NOTED. STEWARDS ARE REVIEWING IT.', 'warn', 'control');
        this.review(2.4, () => {
          if (this.mode !== 'race' || this.phase !== 'racing') return;
          this.addPenalty(car, this.rules.trackPenalty, 'Track limits');
          this.callbacks.onFx?.('penalty');
        });
      }
    } else {
      // Warnings-only rules: no time penalty, just a note.
      this.addMessage(`TRACK LIMITS: ${n} CUTS — NO PENALTY UNDER THESE RULES`, 'info', 'control');
    }
  }

  /** Stewards take a moment to look at an incident before they decide. */
  private review(delay: number, run: () => void): void {
    this.reviews.push({ at: this.raceTime + delay, run });
  }

  private runReviews(): void {
    if (!this.reviews.length) return;
    for (let i = 0; i < this.reviews.length; ) {
      if (this.reviews[i].at <= this.raceTime) {
        const r = this.reviews.splice(i, 1)[0];
        r.run();
      } else {
        i++;
      }
    }
  }

  /** Yellow flag active in the current sector (race only). */
  get yellowActive(): boolean {
    return this.mode === 'race' && this.phase === 'racing' && this.yellowS != null && this.raceTime < this.yellowUntil;
  }

  private triggerYellow(s: number, seconds: number): void {
    if (this.mode !== 'race' || this.phase !== 'racing') return;
    const L = this.track.L;
    const sector = Math.floor(mod(s, L) / (L / 3));
    const isNew = !this.yellowActive;
    this.yellowUntil = Math.max(this.yellowUntil, this.raceTime + seconds);
    this.yellowS = mod(s, L);
    this.yellowSector = sector;
    if (isNew) {
      this.yellowStart = this.raceTime;
      this.addMessage(`YELLOW FLAG — SECTOR ${sector + 1}. SLOW DOWN, NO OVERTAKING.`, 'flag', 'control');
      this.callbacks.onFx?.('radio');
    }
  }

  /**
   * Plan the guaranteed incidents for this race. The natural mistake and mechanical rates
   * still add more. Incidents are spread across the race distance and never target the player.
   */
  private scheduleScriptedIncidents(): void {
    const total = this.mode === 'race' && this.totalLaps > 0 ? this.totalLaps * this.track.L : 0;
    if (!total || this.config.freeDrive || this.config.timeTrial) {
      this.scriptedIncidents = [];
      return;
    }
    const cfg = INCIDENT_RATES[this.incidentLevel];
    const doneY = this.scriptedIncidents.filter((e) => e.done && e.kind === 'yellow').length;
    const doneD = this.scriptedIncidents.filter((e) => e.done && e.kind === 'dnf').length;
    const kinds: ('yellow' | 'dnf')[] = [
      ...Array<'yellow'>(Math.max(0, cfg.yellows - doneY)).fill('yellow'),
      ...Array<'dnf'>(Math.max(0, cfg.dnfs - doneD)).fill('dnf'),
    ];
    const leadDist = this.order[0]?.dist ?? 0;
    const ordered = shuffle(kinds, this.rng);
    const list: { atDist: number; kind: 'yellow' | 'dnf'; done: boolean }[] = [];
    for (let i = 0; i < ordered.length; i++) {
      const frac = 0.12 + ((i + 0.35 + this.rng() * 0.5) / ordered.length) * 0.7;
      const atDist = Math.max(leadDist + total * 0.02, frac * total);
      list.push({ atDist: Math.min(atDist, total * 0.94), kind: ordered[i], done: false });
    }
    list.sort((a, b) => a.atDist - b.atDist);
    this.scriptedIncidents = list;
  }

  private updateScriptedIncidents(): void {
    if (this.mode !== 'race' || this.phase !== 'racing' || this.config.freeDrive || this.config.timeTrial) return;
    if (!this.scriptedIncidents.length) return;
    const leader = this.order.find((c) => !c.ghost && !c.external && !c.retired);
    const leadDist = leader?.dist ?? 0;
    for (const ev of this.scriptedIncidents) {
      if (ev.done || leadDist < ev.atDist) continue;
      if (this.runScriptedIncident(ev.kind)) ev.done = true;
    }
  }

  /** Run one guaranteed rival incident: a spin or run-wide with a yellow flag, or a crash DNF. */
  private runScriptedIncident(kind: 'yellow' | 'dnf'): boolean {
    if (this.raceTime < 6) return false;
    const candidates = this.cars.filter((c) =>
      !c.isPlayer && !c.ghost && !c.external && !c.retired && !c.finished && !c.inPit && !c.boxRequested
      && c.spinUntil <= this.raceTime && c.lapsCompleted >= 1 && c.dist > 0);
    if (!candidates.length) return false;
    // Prefer cars outside the top three, so the fight for the win stays hard.
    const lower = candidates.filter((c) => c.position > 3);
    const pool = lower.length ? lower : candidates;
    const car = pool[Math.floor(this.rng() * pool.length) % pool.length];
    this.startMistake(car, mod(car.dist, this.track.L), { crash: kind === 'dnf', yellow: true });
    return true;
  }

  // ─────────────────────────────── AI ───────────────────────────────

  private stepGhost(car: CarState, dt: number): void {
    const s = mod(car.dist, this.track.L);
    const target = this.track.speedAt(s) * car.ghostFactor * 0.95;
    car.v = approach(car.v, target, dt * (target > car.v ? 8 : 25));
    car.dist += car.v * dt;
    const ns = mod(car.dist, this.track.L);
    const st = this.aiStates.get(car);
    const d = st ? aiLineOffsetAt(st.line, this.track, ns) : this.track.racingOffsetAt(ns);
    const pos = this.track.posAt(ns, d);
    car.s = ns;
    car.d = d;
    car.x = pos.x;
    car.y = pos.y;
    car.angle = pos.angle;
  }

  private stepAI(car: CarState, dt: number): void {
    const now = this.raceTime;
    if (car.retired) return;
    if (car.finished) {
      this.stepCoolDown(car, dt);
      return;
    }

    // Mechanical problem: the car loses power (engine trouble, smoke) or stops for good.
    if (!car.inPit && car.mechAt !== Infinity && car.dist >= car.mechAt) {
      car.mechAt = Infinity;
      if (this.rng() < 0.45) {
        this.retireCar(car, 'Engine');
        return;
      }
      car.engineTrouble = true;
      car.aiPaceFactor *= 0.86;
      this.addMessage(`${car.driver.code.toUpperCase()} HAS ENGINE TROUBLE — SMOKE FROM THE BACK OF THE CAR`, 'flag', 'control');
    }

    // A mistake in progress: spin, off-track moment or crash. Keep stepping until
    // stepSpin clears it, so a crash can finish in retirement.
    if (car.spinUntil > 0 && !car.inPit) {
      const spinState = this.aiStates.get(car);
      if (spinState) spinState.steer = 0;
      this.stepSpin(car, dt);
      return;
    }
    if (this.mode === 'race' && now < car.launchDelay) return;

    if (car.inPit) {
      this.stepPit(car, dt);
      return;
    }

    const T = this.track;
    const L = T.L;
    let st = this.aiStates.get(car);
    if (!st) {
      st = this.makeAiState(car.driver.id, car.gridPosition, this.mode === 'quali' ? 'quali' : 'race');
      this.aiStates.set(car, st);
    }
    if (!Number.isFinite(car.x) || !Number.isFinite(car.y) || !Number.isFinite(car.angle)) {
      this.recoverAI(car, st);
    }
    if (!Number.isFinite(car.v) || car.v < 0) car.v = 0;

    const prevInfo = T.nearest(car.x, car.y, car.idxHint);
    car.idxHint = prevInfo.idx;
    car.s = prevInfo.s;
    car.d = prevInfo.d;
    const prevS = car.s;
    const prevDist = car.dist;
    const s = prevS;
    const offTrack = Math.abs(car.d) > T.halfWidthAt(car.dist) + 0.15;

    // Pit strategy: ask for the stop at the start of the planned lap.
    if (this.mode === 'race' && !car.boxRequested && car.nextPitLap !== Infinity && car.lapsCompleted + 1 >= car.nextPitLap && s < T.pitEntryS - 40) {
      car.boxRequested = true;
      car.nextTyre = this.suggestNextTyre(car, car.tyre, false);
    }

    // Think first: look ahead for corners and traffic, then set the pedals and the lane.
    st.thinkIn -= dt;
    if (st.thinkIn <= 0) {
      st.thinkIn = 1 / AI_THINK_HZ;
      this.planAI(car, st, s, offTrack);
    }
    const yellowHere = this.yellowActive && this.yellowSector === Math.floor(s / (L / 3));
    if (yellowHere && st.passSide !== 0) {
      st.passSide = 0;
      st.passD = 0;
      st.passUntil = 0;
    }

    // Keep a car's width of space from any car alongside. Pick the free side that is
    // closest to the lane this driver wants.
    const maxD = T.halfWidthAt(s) * 0.72;
    const currentLane = clamp(st.laneTarget, -maxD, maxD);
    let desiredD = currentLane;
    for (let pass = 0; pass < 2; pass++) {
      for (const other of this.cars) {
        if (other === car || other.ghost || other.inPit || other.retired) continue;
        let gap = mod(other.dist - car.dist, L);
        if (gap > L / 2) gap -= L;
        if (Math.abs(gap) >= 8.5) continue;
        if (Math.abs(other.d - desiredD) >= 3.1) continue;
        const options = [other.d - 3.35, other.d + 3.35].filter((d) => Math.abs(d) <= maxD + 0.05);
        if (!options.length) continue;
        options.sort((a, b) => Math.abs(a - desiredD) - Math.abs(b - desiredD));
        desiredD = clamp(options[0], -maxD, maxD);
      }
    }

    // Start: hold the grid lane for a few seconds, then drift gently onto the driver's line.
    const launchAge = this.mode === 'race' ? clamp((now - 4.6) / 5.4, 0, 1) : 1;
    const inGridPhase = launchAge < 1 && car.dist < 900;
    const lookDist = clamp(5.5 + car.v * 0.36, 5.5, 46);
    const sAhead = mod(s + lookDist, L);
    const maxAhead = T.halfWidthAt(sAhead) * 0.72;
    const onPitApproach = this.mode === 'race' && car.boxRequested && mod(T.pitEntryS - s, L) <= 170;
    const onBlueFlag = !onPitApproach && this.mode === 'race' && car.blueFlagActive && car.blueLapper != null;
    let aheadD: number;
    if (onPitApproach) {
      aheadD = T.pitSide * maxAhead;
    } else if (onBlueFlag) {
      aheadD = this.blueYieldOffset(car, maxAhead);
    } else if (st.passSide !== 0) {
      aheadD = clamp(st.passD, -maxAhead, maxAhead);
    } else {
      aheadD = aiLineOffsetAt(st.line, T, sAhead);
      if (inGridPhase) {
        const gridLane = (car.gridPosition % 2 === 1 ? -1 : 1) * T.halfWidth * 0.32;
        const k = launchAge * launchAge * (3 - 2 * launchAge);
        aheadD = gridLane + (aheadD - gridLane) * k;
      }
    }
    // Follow the collision-free lane this step, not the blocked one.
    aheadD = clamp(aheadD + (desiredD - currentLane), -maxAhead, maxAhead);

    // Pure-pursuit steering: aim at a point ahead on the chosen line and use the
    // same steering-angle / yaw-rate physics as the player's car.
    const targetPoint = T.posAt(sAhead, aheadD);
    const alpha = wrapAngle(Math.atan2(targetPoint.y - car.y, targetPoint.x - car.x) - car.angle);
    let wantSteer: number;
    if (car.v < 1.5) {
      wantSteer = clamp(alpha * 2, -1, 1);
    } else {
      const omega = (2 * car.v * Math.sin(alpha)) / Math.max(lookDist, 1);
      const maxSteerAngle = 0.80 / (1 + car.v * 0.045);
      wantSteer = clamp(Math.atan((omega * 3.6) / car.v) / maxSteerAngle, -1, 1);
    }
    const turning = wantSteer !== 0 && Math.sign(wantSteer) !== Math.sign(st.steer);
    st.steer = approach(st.steer, wantSteer, dt * (turning ? 24 : 16));

    let throttle = st.throttle;
    const brake = st.brake;
    if (offTrack) throttle *= 0.65;

    // A car that is stuck is put back on its own line at a slow speed.
    if (!inGridPhase && car.v < 1.5 && throttle > 0.4) st.stuckTime += dt;
    else st.stuckTime = Math.max(0, st.stuckTime - dt * 2);
    if (st.stuckTime > 2.2) {
      this.recoverAI(car, st);
      return;
    }

    // Drivers can make mistakes: an off-track moment, a spin or a crash. Not every lap,
    // not never. The chance is per lap, higher in the wet and on worn tyres.
    if (this.mode === 'race' && !inGridPhase && now > 8 && !yellowHere && car.spinUntil <= 0 && car.v > 12) {
      let rate = (0.013 * INCIDENT_RATES[this.incidentLevel].mistakes) / L;
      if (this.wetness > 0.4) rate *= 1.7;
      if (car.tyreWear > 65) rate *= 1.5;
      if (this.rng() < rate * car.v * dt) {
        this.startMistake(car, s);
        return;
      }
    }

    // Same car physics as the player: grip, steering lock, engine, drag, brakes and ERS.
    const phys = this.advanceCarPhysics(car, dt, {
      throttle,
      brake,
      steer: st.steer,
      overtake: st.useOvertake && car.overtakeEligible,
    }, offTrack);
    if (!Number.isFinite(phys.newV) || !Number.isFinite(car.angle)) {
      this.recoverAI(car, st);
      return;
    }
    car.v = phys.newV;
    car.lapMaxSpeed = Math.max(car.lapMaxSpeed, car.v);
    if (car.v > car.topSpeed) car.topSpeed = car.v;

    // Move forward along the heading, like the player's car.
    car.x += Math.cos(car.angle) * car.v * dt;
    car.y += Math.sin(car.angle) * car.v * dt;

    let info = T.nearest(car.x, car.y, car.idxHint);
    car.idxHint = info.idx;
    if (Math.abs(info.d) > T.boundaryAt(info.idx, info.d >= 0 ? 1 : -1) - 1.05) {
      this.collideBarrier(car, info);
      if (car.retired) return;
      info = T.nearest(car.x, car.y, car.idxHint);
      car.idxHint = info.idx;
    }
    car.s = info.s;
    car.d = info.d;
    const dsMove = mod(car.s - prevS + L / 2, L) - L / 2;
    let newDist = prevDist + dsMove;
    if (Math.abs(dsMove) > L * 0.25) newDist = prevDist;

    // Tyre wear. Track Time tyres never wear.
    if (this.mode === 'race' && !this.config.freeDrive) {
      const rate = wearPerLap(car.tyre, T.def.abrasion, this.wetness) * (car.v * dt / L) * (offTrack ? 1.7 : 1);
      car.tyreWear = clamp(car.tyreWear + rate, 0, 100);
    }

    // Pit entry when requested and crossing the entry line.
    const crossedEntry = this.mode === 'race' && car.boxRequested && T.crossed(prevS, car.s, T.pitEntryS);
    if (crossedEntry) {
      const entryDist = prevDist + mod(T.pitEntryS - prevS, L);
      const clamped = Math.min(entryDist, newDist);
      this.updateTiming(car, prevDist, clamped, now);
      car.dist = clamped;
      this.enterPit(car);
      return;
    }

    car.dist = newDist;
    this.updateTiming(car, prevDist, newDist, now);
    if (!car.finished) this.checkOvertakeDetection(car, prevS, car.s);
  }

  /** Look ahead: pick the line, check traffic, plan the braking point and set the pedals. */
  private planAI(car: CarState, st: AiBrainState, s: number, offTrack: boolean): void {
    const T = this.track;
    const L = T.L;
    const now = this.raceTime;
    const teamFactor = this.paceFactorForTeam(car.team.id);
    const wearGrip = this.mode === 'quali' ? 1 : baseTyreGrip(car.tyreWear);
    const suit = tyreSuitability(car.tyre, this.wetness);
    const progressFrac = this.mode === 'race' && this.totalLaps > 0 ? clamp(car.dist / (this.totalLaps * L), 0, 1) : 0;
    const fuelMult = this.mode === 'race' ? 0.992 + 0.008 * progressFrac : 1;
    const gripMult = teamFactor * wearGrip * suit * fuelMult * (1 - 0.1 * car.damage);
    const paceMul = clamp(car.aiPaceFactor / Math.max(teamFactor, 0.8), 0.5, 1.15);
    // Better drivers use more of the grip and make fewer small errors. Rain makes everyone careful.
    let caution = clamp(0.985 - (97 - car.driver.rating) * 0.0014, 0.955, 0.99);
    if (this.wetness > 0.4) caution *= 0.95;
    if (car.engineTrouble) caution *= 0.95;

    const maxD = T.halfWidthAt(s) * 0.72;
    const launchAge = this.mode === 'race' ? clamp((now - 4.6) / 5.4, 0, 1) : 1;
    const inGridPhase = launchAge < 1 && car.dist < 900;
    const yellowHere = this.yellowActive && this.yellowSector === Math.floor(s / (L / 3));
    // When a stop is planned, move to the pit side before the entry line.
    const toPitEntry = mod(T.pitEntryS - s, L);
    const pitApproach = this.mode === 'race' && car.boxRequested && toPitEntry <= 170;
    // A lapped car must let the faster car through: no fighting, move off the line and lift.
    const blueYield = !pitApproach && this.mode === 'race' && car.blueFlagActive && car.blueLapper != null;

    // This driver's own line. On the grid, hold the grid lane first and blend onto it.
    let lane = aiLineOffsetAt(st.line, T, s);
    if (inGridPhase) {
      const gridLane = (car.gridPosition % 2 === 1 ? -1 : 1) * T.halfWidth * 0.32;
      const k = launchAge * launchAge * (3 - 2 * launchAge);
      lane = gridLane + (lane - gridLane) * k;
    }
    lane = pitApproach ? T.pitSide * maxD : blueYield ? clamp(this.blueYieldOffset(car, maxD), -maxD, maxD) : clamp(lane, -maxD, maxD);

    // Stop a pass when it is done, when the target lane gets blocked, or under yellow.
    // A car under blue flags also gives up any fight for position.
    if (st.passSide !== 0) {
      const targetBlocked = this.cars.some((other) => {
        if (other === car || other.ghost || other.inPit || other.retired) return false;
        const gap = mod(other.dist - car.dist, L);
        return gap > 0.5 && gap < 13 && Math.abs(other.d - st.passD) < 2.9;
      });
      if (yellowHere || inGridPhase || pitApproach || blueYield || now > st.passUntil || targetBlocked) {
        st.passSide = 0;
        st.passD = 0;
        st.passUntil = 0;
      }
    }

    // Decide to pass: look for a slower car in this lane, then score both sides for
    // room and for how close the side is to this driver's own line ahead.
    if (st.passSide === 0 && !inGridPhase && !yellowHere && !pitApproach && !blueYield && car.v > 18) {
      let block: CarState | null = null;
      let blockGap = Infinity;
      for (const other of this.cars) {
        if (other === car || other.ghost || other.inPit || other.retired) continue;
        const gap = mod(other.dist - car.dist, L);
        if (gap <= 0.5 || gap > 34) continue;
        if (Math.abs(other.d - lane) < 2.8 && gap < blockGap) {
          block = other;
          blockGap = gap;
        }
      }
      if (block && car.v > block.v + 0.25) {
        const options = [block.d - 3.3, block.d + 3.3].filter((d) => Math.abs(d) <= maxD + 0.1);
        let bestD = 0;
        let bestScore = -Infinity;
        const lineAhead = aiLineOffsetAt(st.line, T, s + 22);
        for (const d of options) {
          let room = 99;
          for (const other of this.cars) {
            if (other === car || other.ghost || other.inPit || other.retired) continue;
            let gap = mod(other.dist - car.dist, L);
            if (gap > L / 2) gap -= L;
            if (Math.abs(gap) > 22) continue;
            room = Math.min(room, Math.abs(other.d - d));
          }
          if (room <= 3.05) continue;
          const score = Math.min(room, 6) - 0.22 * Math.abs(d - lineAhead);
          if (score > bestScore) {
            bestScore = score;
            bestD = d;
          }
        }
        if (bestScore > -Infinity) {
          st.passD = bestD;
          st.passSide = bestD >= block.d ? 1 : -1;
          st.passUntil = now + 4.2;
        }
      }
    }
    if (pitApproach) lane = T.pitSide * maxD;
    else if (blueYield) lane = clamp(this.blueYieldOffset(car, maxD), -maxD, maxD);
    else if (st.passSide !== 0) lane = clamp(st.passD, -maxD, maxD);

    // Plan the speed: scan the road ahead and keep a speed from which this car can
    // still brake in time for every corner. The corner limit uses the real grip of
    // this car (team, tyres, fuel, damage and weather).
    let target = TOP_SPEED * paceMul;
    const horizon = clamp(car.v * 3.8 + 70, 110, 480);
    for (let k = 0; k <= horizon; k += 6) {
      const corner = cornerSpeedAt(T, s + k, gripMult, st.line.kappa) * paceMul * caution;
      const allowed = Math.sqrt(corner * corner + 2 * AI_PLAN_BRAKE * k);
      if (allowed < target) target = allowed;
    }
    const wantOvertake = car.overtakeEligible && car.ers > 0.12 && car.v > 20 && !yellowHere && !pitApproach && !blueYield;
    if (wantOvertake) target *= 1.032;
    if (yellowHere) target *= 0.72;
    // Brake smoothly down to the pit-lane speed limit before the entry line.
    if (pitApproach) {
      const pitCap = Math.sqrt(PIT_LIMIT * PIT_LIMIT + 2 * AI_PLAN_BRAKE * toPitEntry);
      if (pitCap < target) target = pitCap;
    }
    // Under blue flags: lift a little while the lapping car is close behind, so it passes soon.
    if (blueYield && car.blueGap > -6 && car.blueGap < 80) target *= 0.9;

    // Traffic in the chosen lane: sit behind a car we cannot pass, with a safe gap.
    let ahead: CarState | null = null;
    let aheadGap = Infinity;
    for (const other of this.cars) {
      if (other === car || other.ghost || other.inPit || other.retired) continue;
      const gap = mod(other.dist - car.dist, L);
      if (gap <= 0.5 || gap > 90) continue;
      if (Math.abs(other.d - lane) < 2.8 && gap < aheadGap) {
        ahead = other;
        aheadGap = gap;
      }
    }
    if (ahead) {
      const gapWant = 5.5 + car.v * 0.09;
      const alongside = aheadGap < 5.5 && Math.abs(ahead.d - car.d) > 2.0;
      if (!alongside && aheadGap < gapWant * 1.5) {
        const follow = Math.max(5, ahead.v + clamp((aheadGap - gapWant) * 0.55, -6, 2.5));
        if (follow < target) target = follow;
      }
      if (aheadGap < 2.8) target = Math.min(target, Math.max(0, ahead.v) * 0.9);
    }
    target = clamp(target, 0, TOP_SPEED);

    // Pedals: feed in throttle below the plan, brake early above it.
    const err = target - car.v;
    if (err > 0.1) {
      st.throttle = clamp(0.2 + err * 0.75, 0.15, 1);
      st.brake = 0;
    } else if (err < -0.15) {
      st.throttle = 0;
      st.brake = clamp(0.15 + (-err) * 0.65, 0.1, 1);
    } else {
      st.throttle = 0;
      st.brake = 0;
    }
    if (offTrack) st.throttle *= 0.7;
    st.useOvertake = wantOvertake;
    st.laneTarget = lane;
    st.targetSpeed = target;
  }

  /** Put a rival that is stuck or has a bad position back on its own line. */
  private recoverAI(car: CarState, st: AiBrainState): void {
    const T = this.track;
    const L = T.L;
    const fallbackS = Number.isFinite(car.s) ? mod(car.s, L) : 0;
    const dist = Number.isFinite(car.dist) ? car.dist : fallbackS;
    const s = mod(dist, L);
    const d = aiLineOffsetAt(st.line, T, s);
    const pos = T.posAt(s, d);
    car.dist = dist;
    car.s = s;
    car.d = d;
    car.x = pos.x;
    car.y = pos.y;
    car.angle = pos.angle;
    car.idxHint = Math.floor(s / T.ds) % T.N;
    car.v = Number.isFinite(car.v) ? clamp(car.v, 10, 30) : 12;
    car.passOffset = d;
    car.passOffsetTarget = d;
    car.passTimer = 0;
    st.steer = 0;
    st.stuckTime = 0;
    st.passSide = 0;
    st.passD = 0;
    st.passUntil = 0;
    st.thinkIn = 0;
  }

  /** Start an AI mistake. Most are off-track moments; some end in the barrier. */
  private startMistake(car: CarState, s: number, opts: { crash?: boolean; yellow?: boolean } = {}): void {
    const T = this.track;
    const L = T.L;
    const crash = opts.crash ?? this.rng() < INCIDENT_RATES[this.incidentLevel].crash;
    car.spinCrash = crash;
    const st = this.aiStates.get(car);
    const laneD = st ? aiLineOffsetAt(st.line, T, s) : T.racingOffsetAt(s);
    if (Math.abs(car.d - laneD) < 0.25) car.spinSide = this.rng() < 0.5 ? 1 : -1;
    else car.spinSide = car.d > laneD ? 1 : -1;
    car.passTimer = 0;
    if (st) {
      st.passSide = 0;
      st.passD = 0;
      st.passUntil = 0;
      st.steer = 0;
    }
    car.spinUntil = this.raceTime + (crash ? 2.8 : 2.0 + this.rng() * 1.8);
    if (!crash && this.raceTime - this.lastMistakeMsgAt > 7 && Math.abs(car.dist - this.player.dist) < 420) {
      this.lastMistakeMsgAt = this.raceTime;
      this.addMessage(`${car.driver.code.toUpperCase()} RUNS WIDE AT SECTOR ${Math.floor(s / (L / 3)) + 1}`, 'flag', 'control');
    }
    // A car sliding off the road brings out a local yellow flag. A crash brings out a
    // longer yellow when the car retires (see retireCar).
    if (!crash && this.mode === 'race' && (opts.yellow ?? true)) this.triggerYellow(s, 7);
  }

  /** A car out of control: slides to the run-off, slows, then rejoins or retires. */
  private stepSpin(car: CarState, dt: number): void {
    const T = this.track;
    const L = T.L;
    const now = this.raceTime;
    const prev = car.dist;
    const remain = Math.max(0, car.spinUntil - now);
    const maxD = T.halfWidthAt(car.dist) * 0.72;
    const laneD = clamp(T.racingOffsetAt(mod(car.dist + 6, L)), -maxD, maxD);
    const rejoining = !car.spinCrash && remain < 1.4;
    const spinBoundary = T.limitAtS(car.dist, car.spinSide) - 1.5;
    const targetD = rejoining ? laneD : car.spinSide * Math.min(spinBoundary, T.halfWidthAt(car.dist) + 2.0);
    const targetV = car.spinCrash ? 6 + remain * 9 : 32;
    car.v = approach(car.v, targetV, dt * (car.spinCrash ? 30 : 20));
    car.d = approach(car.d, targetD, dt * (rejoining ? 4.2 : car.spinCrash ? 7.5 : 5.5));
    car.passOffset = car.d;
    car.dist += car.v * dt;
    const ns = mod(car.dist, L);
    car.s = ns;
    const spinClamp = T.boundaryAt(Math.floor(ns / T.ds) % T.N, car.d >= 0 ? 1 : -1) - 1.3;
    const pos = T.posAt(ns, clamp(car.d, -spinClamp, spinClamp));
    car.x = pos.x;
    car.y = pos.y;
    const wobble = Math.sin(now * 12 + car.gridPosition * 1.7) * (0.35 + 0.5 * Math.min(1, remain / 1.6));
    car.angle = pos.angle + car.spinSide * wobble;
    car.straightMode = false;
    car.overtakeActive = false;
    car.overtakeEligible = false;
    this.updateTiming(car, prev, car.dist, now);
    if (car.spinCrash) this.fxQueue.push({ type: 'smoke', x: car.x, y: car.y, strength: 0.8 });
    if (now >= car.spinUntil) {
      if (car.spinCrash) {
        this.retireCar(car, 'Accident');
      } else if (Math.abs(car.d) > Math.abs(laneD) + 0.2 || car.v < 30) {
        // Not back on the road yet: keep recovering.
        car.spinUntil = now + 0.1;
      } else {
        car.spinUntil = 0;
      }
    }
  }

  /** The car stops for good: parked off the racing line, yellow flag, DNF. */
  private retireCar(car: CarState, reason: string): void {
    if (car.retired || car.finished) return;
    const T = this.track;
    const s = mod(car.dist, T.L);
    car.retired = true;
    car.retireReason = reason;
    car.spinUntil = 0;
    car.v = 0;
    car.inPit = false;
    car.pitState = 'none';
    car.boxRequested = false;
    car.straightMode = false;
    car.overtakeActive = false;
    car.overtakeEligible = false;
    car.s = s;
    // Park off the racing line, beside the track and inside the barrier.
    const side: 1 | -1 = car.spinCrash ? car.spinSide : car.d >= 0 ? 1 : -1;
    car.d = side * Math.min(T.limitAtS(s, side) - 1.5, T.halfWidthAt(s) + 2.3);
    car.passOffset = car.d;
    const pos = T.posAt(s, car.d);
    car.x = pos.x;
    car.y = pos.y;
    car.angle = pos.angle + side * 0.45;
    car.intervalText = 'DNF';
    car.gapAheadText = 'DNF';
    car.interval = null;
    if (this.mode === 'race') {
      this.addMessage(`${car.isPlayer ? 'YOU ARE OUT' : `${car.driver.code.toUpperCase()} IS OUT`} — ${reason.toUpperCase()}`, 'flag', 'control');
      this.fxQueue.push({ type: 'smoke', x: car.x, y: car.y, strength: 1 });
      this.callbacks.onFx?.('radio');
      // The player's retirement ends the session at once, so only rival cars bring out a yellow.
      if (!car.isPlayer) this.triggerYellow(s, 14);
    }
  }

  private stepCoolDown(car: CarState, dt: number): void {
    if (car.inPit) { this.stepPit(car, dt); return; }
    const T = this.track;
    const s = mod(car.dist, T.L);
    const target = T.speedAt(s) * Math.min(car.aiPaceFactor, 0.85) * 0.62;
    car.v = approach(car.v, target, dt * (target > car.v ? 5 : 14));
    car.dist += car.v * dt;
    const ns = mod(car.dist, T.L);
    const lane = clamp(T.racingOffsetAt(ns) * 0.4, -T.halfWidth * 0.45, T.halfWidth * 0.45);
    car.passOffset = approach(car.passOffset, lane, dt * 3.0);
    car.d = clamp(car.passOffset, -T.halfWidth * 0.55, T.halfWidth * 0.55);
    car.s = ns;
    const pos = T.posAt(ns, car.d);
    car.x = pos.x;
    car.y = pos.y;
    car.angle = pos.angle;
    car.overtakeActive = false;
    car.overtakeEligible = false;
    car.straightMode = false;
  }

  // ─────────────────────────────── Pit lane ───────────────────────────────

  private enterPit(car: CarState): void {
    car.inPit = true;
    car.pitState = 'entering';
    car.pitEntryDist = car.dist;
    car.pitEntryD = car.d;
    car.pitOrder = ++this.pitSeq;
    car.pitU = 0;
    car.boxRequested = false;
    car.overtakeActive = false;
    car.overtakeEligible = false;
    car.straightMode = false;
    car.v = Math.min(car.v, PIT_LIMIT);
    if (car.isPlayer) {
      this.addMessage('PIT LANE — SPEED LIMIT 80 KM/H', 'info');
      this.callbacks.onFx?.('pit');
    }
  }

  private stepPit(car: CarState, dt: number): void {
    const prevVirtual = car.pitEntryDist + car.pitU;
    const T = this.track;
    const boxU = T.pitBoxU;
    if (car.pitState === 'entering') {
      // Queue behind any car that is in the box area ahead of us, so two cars never share a box.
      let stopU = boxU;
      for (const other of this.cars) {
        if (other === car || !other.inPit) continue;
        const ahead = other.pitU > car.pitU + 0.05 || (Math.abs(other.pitU - car.pitU) <= 0.05 && other.pitOrder < car.pitOrder);
        if (!ahead) continue;
        if (other.pitU - 7.6 < stopU) stopU = other.pitU - 7.6;
      }
      stopU = Math.max(car.pitU, stopU);
      const toStop = Math.max(0, stopU - car.pitU);
      const reqSpeed = Math.sqrt(2 * 22 * Math.max(0, toStop - 0.05));
      const target = Math.min(PIT_LIMIT, reqSpeed);
      if (car.v < target) car.v = Math.min(target, car.v + 9 * dt);
      else car.v = Math.max(target, car.v - 34 * dt);
      car.pitU = Math.min(stopU, car.pitU + car.v * dt);
      if (boxU - car.pitU <= 0.06) {
        car.pitU = boxU;
        car.v = 0;
        car.pitState = 'stationary';
        car.pitStopTotal = car.isPlayer ? 2.3 + this.rng() * 0.7 : 2.2 + this.rng() * 0.85;
        car.pitStopTimer = car.pitStopTotal;
        car.pitHalfCalled = false;
        if (car.isPlayer) {
          this.addMessage(`BOX BOX — CAR ON THE JACKS. ${TYRES[car.nextTyre].name.toUpperCase()} READY.`, 'info', 'mechanic');
          this.callbacks.onFx?.('pit');
        }
      }
    } else if (car.pitState === 'stationary') {
      car.v = 0;
      car.pitStopTimer -= dt;
      if (!car.pitHalfCalled && car.pitStopTimer <= car.pitStopTotal * 0.5 && car.pitStopTimer > 0) {
        car.pitHalfCalled = true;
        if (car.isPlayer) {
          this.addMessage('WHEELS OFF — NEW TYRES GOING ON.', 'info', 'mechanic');
          this.callbacks.onFx?.('pit');
        }
      }
      if (car.pitStopTimer <= 0) {
        car.pitStopTimer = 0;
        car.tyre = car.nextTyre;
        car.tyreWear = 0;
        car.stintStartLap = car.lapsCompleted;
        car.stops += 1;
        car.compoundsUsed.add(car.nextTyre);
        car.pitState = 'exiting';
        if (car.isPlayer) {
          this.addMessage(`STOP ${car.pitStopTotal.toFixed(1)}s — ${TYRES[car.tyre].name.toUpperCase()} FITTED. GO, GO, GO!`, 'good', 'mechanic');
          this.callbacks.onFx?.('pit');
        } else {
          this.planAfterStop(car);
        }
      }
    } else if (car.pitState === 'exiting') {
      car.v = Math.min(PIT_LIMIT, car.v + 8.5 * dt);
      car.pitU += car.v * dt;
      if (car.pitU >= T.pitLength) {
        car.pitU = T.pitLength;
        car.inPit = false;
        car.pitState = 'none';
        car.pitOrder = 0;
        // The lane merges back onto the track near the outer edge. Start there, then
        // the car (or the driver) moves smoothly onto the racing line.
        const exitD = T.pitLaneOffsetAtU(T.pitLength);
        car.passOffset = exitD;
        car.passOffsetTarget = exitD;
        car.passTimer = 0;
        car.dist = car.pitEntryDist + T.pitLength;
        car.s = mod(car.dist, T.L);
        car.d = exitD;
        car.idxHint = Math.floor(car.s / T.ds) % T.N;
        const pitState = this.aiStates.get(car);
        if (pitState) {
          pitState.steer = 0;
          pitState.passSide = 0;
          pitState.passD = 0;
          pitState.passUntil = 0;
          pitState.stuckTime = 0;
          pitState.thinkIn = 0;
        }
        this.checkUnsafeRelease(car);
      }
    }
    const sample = T.pitPosAtU(car.pitU);
    let px = sample.x;
    let py = sample.y;
    if (car.inPit && car.pitState === 'entering' && car.pitU < 75) {
      // Blend from where the car left the track onto the pit lane (no sideways jump).
      // At u = 0 the lane centre sits on the track edge, so only the difference counts.
      const m = 1 - smoothstep(car.pitU / 75);
      const extra = car.pitEntryD - T.pitLaneOffsetAtU(0);
      if (Math.abs(extra) > 0.001) {
        const nx = -Math.sin(sample.angle);
        const ny = Math.cos(sample.angle);
        px += nx * extra * m;
        py += ny * extra * m;
      }
    }
    car.x = px;
    car.y = py;
    car.angle = sample.angle;
    if (!car.inPit) {
      car.s = mod(car.dist, T.L);
      const pos = T.posAt(car.s, car.d);
      car.x = pos.x;
      car.y = pos.y;
      car.angle = pos.angle;
    } else {
      car.s = sample.s;
      car.d = 0;
    }
    const newVirtual = car.inPit ? car.pitEntryDist + car.pitU : car.dist;
    if (car.inPit) car.dist = newVirtual;
    if (car.inPit || newVirtual > prevVirtual) this.updateTiming(car, prevVirtual, newVirtual, this.raceTime);
  }

  private checkUnsafeRelease(car: CarState): void {
    // Released into the path of a car approaching the pit-exit merge.
    let unsafe = false;
    for (const other of this.cars) {
      if (other === car || other.ghost || other.inPit || other.finished || other.retired) continue;
      const toExit = mod(this.track.pitExitS - other.s, this.track.L);
      if (toExit > 0.5 && toExit < 4.0 && other.v > 14 && Math.abs(other.d) < 3.2) {
        unsafe = true;
        break;
      }
    }
    if (!unsafe) return;
    if (car.isPlayer) {
      // Full assists: the auto-driver cannot judge the release, so race control lets it go.
      if (this.fullAssist) return;
      const pen = this.rules.unsafeReleasePenalty;
      if (pen > 0) {
        this.addPenalty(car, pen, 'Unsafe release');
        this.callbacks.onFx?.('penalty');
      } else {
        this.addMessage('UNSAFE RELEASE — WARNING ONLY', 'warn', 'control');
      }
    } else if (!this.player.finished) {
      // AI yields rather than taking a penalty.
      car.v = Math.min(car.v, 12);
    }
  }

  private planAfterStop(car: CarState): void {
    if (car.lapsCompleted >= this.totalLaps) {
      car.nextPitLap = Infinity;
      return;
    }
    const remaining = this.totalLaps - car.lapsCompleted;
    const rate = wearPerLap(car.tyre, this.track.def.abrasion, this.wetness);
    const life = Math.max(2, Math.floor(88 / rate));
    const needsMore = remaining > life + 1;
    car.nextPitLap = needsMore ? clamp(car.lapsCompleted + Math.min(life, remaining - 1), car.lapsCompleted + 2, Math.max(car.lapsCompleted + 2, this.totalLaps - 1)) : Infinity;
  }

  private suggestNextTyre(car: CarState, current: Compound, isInitial: boolean): Compound {
    if (this.wetness > 0.4) {
      return this.wetness > 0.7 ? 'I' : 'W';
    }
    const remaining = Math.max(1, this.totalLaps - car.lapsCompleted);
    const rateFor = (c: Compound) => wearPerLap(c, this.track.def.abrasion, this.wetness);
    const life = (c: Compound) => 86 / rateFor(c);
    const options: Compound[] = ['S', 'M', 'H'];
    let pick: Compound;
    if (remaining <= life('S') * 0.92) pick = 'S';
    else if (remaining <= life('M') * 0.94) pick = 'M';
    else pick = 'H';
    const needsDifferent = this.mandatoryPit && !isInitial;
    const usedDry = [...car.compoundsUsed].filter((c) => TYRES[c].dry);
    if (usedDry.length === 0 || (usedDry.length < 2 && (pick === usedDry[0] || pick === current))) {
      if (needsDifferent || this.mandatoryPit) {
        const alt = options
          .filter((c) => c !== current && !usedDry.includes(c))
          .sort((a, b) => Math.abs(life(a) - remaining) - Math.abs(life(b) - remaining));
        if (alt.length) pick = alt[0];
        else if (pick === current) pick = options.find((c) => c !== current) ?? pick;
      }
    }
    if (isInitial && this.mandatoryPit && pick === current) {
      pick = options.find((c) => c !== current) ?? pick;
    }
    return pick;
  }

  // ─────────────────────────────── Modes, energy, flags ───────────────────────────────

  private trackZoneState(car: CarState, inZone: AeroZone | null): void {
    if (car.overtakeZone >= 0) {
      if (inZone && inZone.index === car.overtakeZone) {
        car.overtakeInZone = true;
      } else if (car.overtakeInZone) {
        car.overtakeZone = -1;
        car.overtakeInZone = false;
      }
    }
  }

  private overtakeEligibility(car: CarState, inZone: AeroZone | null): boolean {
    if (this.wetness >= 0.5) return false;
    if (this.mode === 'quali') return true;
    if (car.lapsCompleted < 1) return false;
    return inZone !== null && car.overtakeZone === inZone.index && car.overtakeInZone;
  }

  private checkOvertakeDetection(car: CarState, prevS: number, newS: number): void {
    if (this.mode !== 'race' || this.wetness >= 0.5) return;
    for (const z of this.track.zones) {
      if (!this.track.crossed(prevS, newS, z.detectS)) continue;
      let eligible = false;
      const idx = this.order.indexOf(car);
      if (idx > 0) {
        const ahead = this.order[idx - 1];
        const gap = ahead.dist - car.dist;
        if (gap > 0 && gap < this.track.L * 0.5) {
          const gapTime = gap / Math.max(18, car.v);
          if (gapTime <= 1.0) eligible = true;
        }
      }
      car.overtakeZone = eligible ? z.index : -1;
      car.overtakeInZone = false;
      if (car.isPlayer && eligible) {
        if (this.lastOvertakeMsgZone !== z.index || this.raceTime - this.lastOvertakeMsgAt > 4) {
          this.lastOvertakeMsgZone = z.index;
          this.lastOvertakeMsgAt = this.raceTime;
          this.addMessage(`OVERTAKE MODE ARMED — ZONE ${z.index + 1}`, 'good');
          this.callbacks.onFx?.('radio');
        }
      }
    }
  }

  private updateERS(car: CarState, dt: number, active: boolean, brake: number): void {
    if (this.mode === 'quali') {
      if (active) car.ers = Math.max(0.1, car.ers - dt * 0.045);
      else car.ers = Math.min(1, car.ers + dt * 0.03 + brake * dt * 0.06);
      return;
    }
    if (active) car.ers = Math.max(0, car.ers - dt * 0.034);
    else car.ers = Math.min(1, car.ers + dt * 0.012 + brake * dt * 0.075);
  }

  /** Side offset a lapped car uses to let the lapping car pass. */
  private blueYieldOffset(car: CarState, maxD: number): number {
    const lapper = car.blueLapper;
    if (!lapper) return clamp(car.d * 0.5, -maxD, maxD);
    // Move to the side away from the lapping car.
    const side = lapper.d >= car.d ? -1 : 1;
    return clamp(side * maxD, -maxD, maxD);
  }

  /**
   * Blue flags: a car that is a lap (or more) down and has a faster car close behind must
   * let it through. Rivals move off the racing line and lift; the player gets the flag,
   * a radio call and a time penalty only if they keep blocking on the racing line.
   */
  private updateBlueFlag(dt: number): void {
    const L = this.track.L;
    const active = this.mode === 'race' && this.phase === 'racing' && !this.config.freeDrive && !this.config.timeTrial;
    const clear = (car: CarState): void => {
      car.blueFlagActive = false;
      car.blueFlagTime = 0;
      car.blueFlagDone = false;
      car.blueLapper = null;
      car.blueGap = 0;
    };
    if (!active) {
      for (const car of this.cars) clear(car);
      return;
    }
    for (const car of this.cars) {
      if (car.ghost || car.external || car.finished || car.retired || car.inPit) {
        clear(car);
        continue;
      }
      // Find the closest car that is at least one lap ahead and catching from behind.
      let lapper: CarState | null = null;
      let bestGap = Infinity;
      for (const other of this.cars) {
        if (other === car || other.ghost || other.external || other.finished || other.retired || other.inPit) continue;
        if (other.dist - car.dist < L - BLUE_RANGE) continue;
        const behind = mod(car.dist - other.dist, L);
        const gap = behind <= L / 2 ? behind : behind - L;
        // Keep the flag up for a moment after the lapping car gets alongside, so it does not flicker.
        const minGap = car.blueLapper === other && car.blueFlagActive ? -18 : 0.5;
        if (gap > minGap && gap <= BLUE_RANGE && gap < bestGap) {
          lapper = other;
          bestGap = gap;
        }
      }
      if (!lapper) {
        clear(car);
        continue;
      }
      car.blueLapper = lapper;
      car.blueGap = bestGap;
      if (car.isPlayer) {
        if (!car.blueFlagActive) {
          car.blueFlagTime = 0;
          car.blueFlagDone = false;
          this.addMessage('BLUE FLAG — LET THE LEADING CAR THROUGH', 'flag', 'control');
          this.callbacks.onFx?.('radio');
        }
        car.blueFlagActive = true;
        if (!car.blueFlagDone) {
          // Moving off the racing line lets the lapping car through. Full assists move over
          // for you. Only a driver who stays on the racing line and blocks is penalised.
          const line = this.track.racingOffsetAt(mod(car.dist, L));
          const yielding = this.fullAssist || Math.abs(car.d - line) > 1.5;
          if (yielding) {
            car.blueFlagTime = 0;
          } else {
            car.blueFlagTime += dt;
            if (car.blueFlagTime > this.rules.blueFlagGrace && this.rules.blueFlagPenalty > 0) {
              car.blueFlagDone = true;
              this.addPenalty(car, this.rules.blueFlagPenalty, 'Ignoring blue flags');
              this.callbacks.onFx?.('penalty');
            }
          }
        }
      } else {
        if (!car.blueFlagActive) {
          car.blueFlagTime = 0;
          car.blueFlagDone = false;
        }
        car.blueFlagActive = true;
        // When the player is lapping a rival, race control tells the player that the rival will yield.
        if (lapper.isPlayer && bestGap < 70 && this.raceTime - this.lastBlueCallAt > 6 && !this.player.finished && !this.player.retired) {
          this.lastBlueCallAt = this.raceTime;
          this.addMessage(`BLUE FLAG — ${car.driver.code.toUpperCase()} MUST LET YOU THROUGH`, 'flag', 'control');
        }
      }
    }
  }

  // ─────────────────────────────── Timing ───────────────────────────────

  private updateTiming(car: CarState, prevDist: number, newDist: number, now: number): void {
    if (car.ghost) return;
    if (newDist <= prevDist) return;
    const L = this.track.L;
    let guard = 0;
    while (guard++ < 6) {
      const boundary = car.lapsCompleted * L + ((car.sectorIndex + 1) * L) / 3;
      if (newDist + 1e-6 < boundary) break;
      const si = car.sectorIndex;
      const rawSector = Math.max(0, now - car.sectorStartTime);
      car.tentativeSectors[si] = rawSector;

      if (si < 2) {
        const global = this.bestSectors[si];
        const personal = car.bestSectors[si];
        let status = 0;
        if (global == null || rawSector <= global) status = 2;
        else if (personal == null || rawSector < personal) status = 1;
        car.sectors[si] = status;
        car.sectorIndex = si + 1;
        car.sectorStartTime = now;
        continue;
      }

      // Lap completed.
      const lapTime = now - car.lapStartTime;
      const lapNumber = car.lapsCompleted + 1;
      const cutRules = this.mode === 'quali' || this.config.timeTrial;
      let valid = true;
      let invalidReason: 'cut' | 'speed' | 'track' | 'time' | '' = '';
      if (car.isPlayer) {
        // Track limits only apply to qualifying and online time trials; Track Time
        // free driving has no cuts and no penalties.
        if (cutRules && !this.config.freeDrive && car.lapCuts >= this.rules.qualiCuts) {
          valid = false;
          invalidReason = 'cut';
        } else if (!lapSpeedOk(car.lapMaxSpeed)) {
          // The car reached 400 km/h or more.
          valid = false;
          invalidReason = 'speed';
        } else if (car.lapCheat) {
          valid = false;
          invalidReason = 'track';
        } else if (!lapTimeOk(lapTime, this.track, TOP_SPEED)) {
          // A lap time that is not possible on this circuit.
          valid = false;
          invalidReason = 'time';
        }
      }

      if (valid) {
        const statuses = [0, 0, 0];
        for (let s = 0; s < 3; s++) {
          const t = car.tentativeSectors[s] ?? 0;
          const global = this.bestSectors[s];
          const personal = car.bestSectors[s];
          if (global == null || t <= global) {
            this.bestSectors[s] = t;
            car.bestSectors[s] = t;
            statuses[s] = 2;
          } else if (personal == null || t < personal) {
            car.bestSectors[s] = t;
            statuses[s] = 1;
          }
        }
        car.sectors = statuses;
        car.lastLap = lapTime;
        car.lapTimes.push(lapTime);
        const isBest = car.bestLap == null || lapTime < car.bestLap;
        if (isBest) car.bestLap = lapTime;
        if (this.fastestLap == null || lapTime < this.fastestLap.time) {
          this.fastestLap = { driverId: car.driver.id, time: lapTime };
          if (car.isPlayer) {
            this.addMessage(`FASTEST LAP — ${formatLapTime(lapTime)}`, 'purple');
          } else if (this.mode === 'race') {
            this.addMessage(`FASTEST LAP: ${car.driver.code} ${formatLapTime(lapTime)}`, 'purple', 'control');
          }
        }
        if (cutRules && car.isPlayer) {
          if (isBest) this.addMessage(`PERSONAL BEST — ${formatLapTime(lapTime)}`, 'good');
          else this.addMessage(`LAP TIME — ${formatLapTime(lapTime)}`, 'info');
          this.callbacks.onFx?.('lap');
        } else if (this.mode === 'race' && car.isPlayer) {
          if (this.fastestLap?.driverId === car.driver.id && this.fastestLap.time === lapTime) {
            // already announced as fastest
          } else if (isBest) {
            this.addMessage(`PERSONAL BEST — ${formatLapTime(lapTime)}`, 'good');
          }
          this.callbacks.onFx?.('lap');
        }
      } else if (car.isPlayer) {
        car.sectors = [5, 5, 5];
        car.lastLap = null;
        if (invalidReason === 'cut') {
          this.addMessage('LAP DELETED — TRACK LIMITS', 'warn', 'control');
          this.callbacks.onFx?.('penalty');
        } else if (invalidReason === 'speed') {
          this.addMessage('LAP NOT COUNTED — SPEED 400 KM/H OR MORE', 'warn', 'control');
        } else if (invalidReason === 'track') {
          this.addMessage('LAP NOT COUNTED — INVALID MOVEMENT', 'warn', 'control');
        } else {
          this.addMessage('LAP NOT COUNTED — LAP TIME NOT POSSIBLE', 'warn', 'control');
        }
      }

      // Track Time: keep every lap for the HUD list, plus the reason a lap did not count.
      if (car.isPlayer && this.config.freeDrive) {
        const notes: Record<string, string> = {
          cut: 'TRACK LIMITS',
          speed: 'SPEED 400 KM/H OR MORE',
          track: 'INVALID MOVEMENT',
          time: 'LAP TIME NOT POSSIBLE',
        };
        this.lapLog.push(valid
          ? { lap: lapNumber, time: lapTime, valid: true, note: '' }
          : { lap: lapNumber, time: null, valid: false, note: notes[invalidReason] || 'NOT COUNTED' });
        if (this.lapLog.length > 30) this.lapLog = this.lapLog.slice(-30);
        // A clean lap becomes the ghost car when it is the fastest clean lap so far.
        if (valid && lapTime <= MAX_GHOST_LAP) {
          const ghost = this.finishLapGhost(lapTime, newDist - this.lapGhostStartDist);
          if (!this.bestGhost || ghost.time < this.bestGhost.time) {
            this.bestGhost = ghost;
            this.ensureBestGhostCar();
          }
          this.callbacks.onGhostLap?.(ghost);
        }
        this.resetLapGhostCapture(car.dist);
      }

      // Reset for the next lap.
      if (cutRules) car.lapCuts = 0;
      car.lapMaxSpeed = car.v;
      car.lapCheat = false;
      car.lapsCompleted += 1;
      car.sectorIndex = 0;
      car.sectorStartTime = now;
      car.lapStartTime = now;
      car.tentativeSectors = [null, null, null];

      if (this.mode === 'race' && this.totalLaps > 0 && car.lapsCompleted >= this.totalLaps) {
        car.finished = true;
        // Interpolate the exact crossing moment within this step.
        const targetDist = this.totalLaps * L;
        const overshoot = Math.max(0, newDist - targetDist);
        car.finishTime = now - overshoot / Math.max(car.v, 15);
        if (car.isPlayer) {
          car.lapStartTime = now;
          // finishRace() runs at the end of this step and shows the results.
          this.addMessage('CHEQUERED FLAG — RACE COMPLETE!', 'flag', 'control');
          this.callbacks.onFx?.('radio');
        }
        break;
      }
      if (this.mode === 'race' && this.totalLaps > 0 && car.isPlayer && lapNumber === this.totalLaps - 1 && !car.finished) {
        this.addMessage('FINAL LAP — PUSH NOW!', 'flag', 'mechanic');
        this.callbacks.onFx?.('radio');
      }
    }
  }

  private revealQualiAttempts(): void {
    const elapsed = (this.config.quali?.duration ?? 0) - this.remainingTime;
    for (const [driverId, state] of this.qualiPlanByDriver) {
      while (state.next < state.attempts.length && elapsed >= state.attempts[state.next].at) {
        const t = state.attempts[state.next].time;
        state.next++;
        this.qualiLaps[driverId] = (this.qualiLaps[driverId] ?? 0) + 1;
        if (t < state.best) state.best = t;
        const car = this.cars.find((c) => c.driver.id === driverId);
        if (car) {
          car.bestLap = state.best;
          car.lastLap = t;
        }
      }
    }
  }

  /** Update an online rival ghost car from a Realtime message. */
  setGhostRival(userId: string, state: {
    s: number; d: number; angle: number; lapsCompleted: number;
    bestLap: number | null; lastLap: number | null;
    finished: boolean; retired: boolean; finishTime?: number | null;
  }): void {
    const car = this.cars.find((c) => c.onlineId === userId);
    if (!car) return;
    const L = this.track.L;
    car.s = mod(state.s, L);
    car.d = clamp(state.d, -this.track.limitAtS(car.s, state.d >= 0 ? 1 : -1), this.track.limitAtS(car.s, state.d >= 0 ? 1 : -1));
    const pos = this.track.posAt(car.s, car.d);
    car.x = pos.x;
    car.y = pos.y;
    car.angle = Number.isFinite(state.angle) ? state.angle : pos.angle;
    car.idxHint = Math.floor(car.s / this.track.ds) % this.track.N;
    car.lapsCompleted = Math.max(0, Math.floor(state.lapsCompleted));
    car.retired = state.retired;
    car.bestLap = state.bestLap;
    car.lastLap = state.lastLap;
    car.finished = state.finished;
    if (state.finished) {
      car.finishTime = state.finishTime ?? this.raceTime;
      car.dist = this.totalLaps * L;
    } else {
      car.finishTime = null;
      car.dist = car.lapsCompleted * L + car.s;
    }
    car.v = 45;
  }

  // ─────────────────────────────── Track Time ghost ───────────────────────────────

  private resetLapGhostCapture(startDist: number): void {
    this.lapGhostStartDist = startDist;
    this.lapGhostS = [];
    this.lapGhostD = [];
    this.lapGhostNext = 0;
  }

  /** Save one ghost sample each 1/GHOST_HZ seconds of the current Track Time lap. */
  private captureLapGhost(elapsed: number, progress: number, d: number): void {
    if (elapsed < 0 || elapsed > MAX_GHOST_LAP) return;
    while (this.lapGhostNext <= elapsed + 1e-9) {
      this.lapGhostS.push(Math.max(0, progress));
      this.lapGhostD.push(d);
      this.lapGhostNext += 1 / GHOST_HZ;
    }
  }

  /** Close the ghost trace at the finish line and make it compact for storage. */
  private finishLapGhost(lapTime: number, endProgress: number): LapGhost {
    const lastD = this.lapGhostD[this.lapGhostD.length - 1] ?? this.track.racingOffsetAt(0);
    this.lapGhostS.push(Math.max(endProgress, this.lapGhostS[this.lapGhostS.length - 1] ?? 0));
    this.lapGhostD.push(clamp(lastD, -this.track.limitAtS(0, lastD >= 0 ? 1 : -1), this.track.limitAtS(0, lastD >= 0 ? 1 : -1)));
    return packLapGhost(lapTime, GHOST_HZ, this.lapGhostS, this.lapGhostD);
  }

  private placeGhost(car: CarState, sRaw: number, dRaw: number): void {
    const L = this.track.L;
    const s = mod(sRaw, L);
    const d = clamp(dRaw, -this.track.limitAtS(s, dRaw >= 0 ? 1 : -1), this.track.limitAtS(s, dRaw >= 0 ? 1 : -1));
    const pos = this.track.posAt(s, d);
    car.s = s;
    car.d = d;
    car.x = pos.x;
    car.y = pos.y;
    car.angle = pos.angle;
    car.idxHint = Math.floor(s / this.track.ds) % this.track.N;
    car.dist = sRaw;
    car.v = 45;
  }

  /** Make the ghost car when a saved ghost or a new best clean lap exists. */
  private ensureBestGhostCar(): void {
    const g = this.bestGhost;
    if (!g) return;
    if (!this.ghostCar) {
      const base = this.driverMap[this.config.playerDriverId] ?? this.driverMap.antonelli ?? Object.values(this.driverMap)[0];
      const ghostDriver: Driver = { ...base, id: 'ghost-best-lap', name: 'GHOST', firstName: 'GHOST', lastName: 'GHOST', code: 'GHO', number: 0 };
      const ghostCar = this.makeCar(ghostDriver, true);
      ghostCar.external = true;
      ghostCar.onlineId = 'best-lap-ghost';
      ghostCar.tyre = 'S';
      this.ghostCar = ghostCar;
      const pose = ghostPoseAt(g, 0);
      this.placeGhost(ghostCar, pose.s, pose.d);
    }
    this.ghostCar.onlineName = `BEST ${formatLapTime(g.time)}`;
  }

  /** Put the ghost car on the track at the same point of the lap as the player. */
  private updateBestGhostCar(): void {
    const car = this.ghostCar;
    const g = this.bestGhost;
    if (!car || !g) return;
    const elapsed = this.raceTime - this.player.lapStartTime;
    if (elapsed < 0) return;
    const pose = ghostPoseAt(g, elapsed);
    this.placeGhost(car, pose.s, pose.d);
  }

  private computeOrder(): void {
    const cars = this.cars;
    if (this.mode === 'quali') {
      cars.sort((a, b) => {
        if (a.isPlayer === b.isPlayer) {
          const ta = a.bestLap ?? Infinity;
          const tb = b.bestLap ?? Infinity;
          if (ta !== tb) return ta - tb;
          return a.driver.id.localeCompare(b.driver.id);
        }
        // Stable tie-breaker when neither has a time.
        const ta = a.bestLap ?? Infinity;
        const tb = b.bestLap ?? Infinity;
        if (ta !== tb) return ta - tb;
        return a.driver.id.localeCompare(b.driver.id);
      });
    } else {
      cars.sort((a, b) => {
        if (a.retired !== b.retired) return a.retired ? 1 : -1;
        if (a.retired) return b.dist - a.dist;
        if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.dist - a.dist;
      });
    }
    cars.forEach((c, i) => {
      c.position = i + 1;
    });
    this.order = cars;
  }

  private computeGaps(): void {
    const order = this.order;
    const L = this.track.L;
    if (this.mode === 'quali') {
      const best = order[0]?.bestLap ?? null;
      order.forEach((car, i) => {
        if (i === 0) {
          car.intervalText = car.bestLap != null ? '—' : '—';
          car.interval = null;
          car.intervalLaps = 0;
        } else if (car.bestLap != null && best != null) {
          const gap = car.bestLap - best;
          car.interval = gap;
          car.intervalText = `+${gap.toFixed(3)}`;
          car.intervalLaps = 0;
        } else {
          car.interval = null;
          car.intervalText = '—';
          car.intervalLaps = 0;
        }
        car.gapAheadText = car.intervalText;
        car.gapBehindText = '—';
      });
      // Player gap behind.
      const pi = this.player.position - 1;
      if (pi >= 0 && pi < order.length - 1) {
        const behind = order[pi + 1];
        if (behind.bestLap != null && this.player.bestLap != null) {
          const gap = behind.bestLap - this.player.bestLap;
          this.player.gapBehindText = gap > 0.0005 ? `+${gap.toFixed(3)}` : '—';
        } else {
          this.player.gapBehindText = '—';
        }
      }
      return;
    }
    order.forEach((car, i) => {
      if (car.retired) {
        car.intervalText = 'DNF';
        car.interval = null;
        car.intervalLaps = 0;
        car.gapAheadText = 'DNF';
        return;
      }
      if (i === 0) {
        car.intervalText = 'LEADER';
        car.interval = 0;
        car.intervalLaps = 0;
        car.gapAheadText = 'LEADER';
        return;
      }
      const ahead = order[i - 1];
      if (car.finished && ahead.finished && car.finishTime != null && ahead.finishTime != null) {
        const gap = Math.max(0, car.finishTime + car.penaltySeconds - (ahead.finishTime + ahead.penaltySeconds));
        car.interval = gap;
        car.intervalText = gap > 0 ? `+${gap.toFixed(3)}` : '—';
        car.intervalLaps = 0;
        car.gapAheadText = car.intervalText;
        return;
      }
      const gapMeters = Math.max(0, ahead.dist - car.dist);
      if (gapMeters >= L * 0.98) {
        const laps = Math.max(1, Math.floor(gapMeters / L + 0.02));
        car.intervalLaps = laps;
        car.interval = gapMeters / Math.max(25, car.v);
        car.intervalText = `+${laps} LAP${laps > 1 ? 'S' : ''}`;
        car.gapAheadText = car.intervalText;
      } else {
        const avgSpeed = Math.max(26, (ahead.v + car.v) / 2 + 2);
        const gap = gapMeters / avgSpeed;
        car.intervalLaps = 0;
        car.interval = gap;
        car.intervalText = `+${gap.toFixed(3)}`;
        car.gapAheadText = car.intervalText;
      }
    });
    const pi = this.player.position - 1;
    if (pi >= 0 && pi < order.length - 1) {
      const behind = order[pi + 1];
      if (behind.retired) {
        this.player.gapBehindText = '—';
        return;
      }
      const gapMeters = Math.max(0, this.player.dist - behind.dist);
      if (gapMeters >= L * 0.98) {
        const laps = Math.max(1, Math.floor(gapMeters / L + 0.02));
        this.player.gapBehindText = `+${laps} LAP${laps > 1 ? 'S' : ''}`;
      } else {
        const gap = gapMeters / Math.max(26, (this.player.v + behind.v) / 2 + 2);
        this.player.gapBehindText = `+${gap.toFixed(3)}`;
      }
    } else {
      this.player.gapBehindText = '—';
    }
  }

  private addPenalty(car: CarState, seconds: number, reason: string): void {
    car.penaltySeconds += seconds;
    car.penaltyLog.push(`+${seconds}s ${reason}`);
    this.addMessage(`+${seconds}s TIME PENALTY — ${reason.toUpperCase()}`, 'penalty', 'control');
  }

  // ─────────────────────────────── Collisions ───────────────────────────────

  private resolveCollisions(dt: number): void {
    const cars = this.cars.filter((c) => !c.ghost && !c.inPit && !c.retired);
    const R = 1.16;
    const OFFSET = 1.42;
    const MIN_D = R * 2;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i];
        const b = cars[j];
        if (a.retired || b.retired) continue;
        // Quick broad-phase.
        const dxc = a.x - b.x;
        const dyc = a.y - b.y;
        if (dxc * dxc + dyc * dyc > 49) continue;
        let hit: { nx: number; ny: number; overlap: number } | null = null;
        for (const oa of [-OFFSET, OFFSET]) {
          const ax = a.x + Math.cos(a.angle) * oa;
          const ay = a.y + Math.sin(a.angle) * oa;
          for (const ob of [-OFFSET, OFFSET]) {
            const bx = b.x + Math.cos(b.angle) * ob;
            const by = b.y + Math.sin(b.angle) * ob;
            const dx = bx - ax;
            const dy = by - ay;
            const dist = Math.hypot(dx, dy);
            if (dist < MIN_D && dist > 1e-5) {
              const overlap = MIN_D - dist;
              if (!hit || overlap > hit.overlap) hit = { nx: dx / dist, ny: dy / dist, overlap };
            }
          }
        }
        if (!hit) continue;
        // Separate: push b along +n and a along -n.
        const push = hit.overlap * 0.52;
        const va = { x: Math.cos(a.angle) * a.v, y: Math.sin(a.angle) * a.v };
        const vb = { x: Math.cos(b.angle) * b.v, y: Math.sin(b.angle) * b.v };
        const relN = (vb.x - va.x) * hit.nx + (vb.y - va.y) * hit.ny;
        const approachSpeed = Math.max(0, -relN);
        this.pushCar(a, -hit.nx * push, -hit.ny * push);
        this.pushCar(b, hit.nx * push, hit.ny * push);
        if (approachSpeed > 2.5) {
          // Both cars are marked as pushed for a moment: the stewards do not blame a driver
          // for running wide right after contact.
          a.pushedTime = 2.5;
          b.pushedTime = 2.5;
          let fresh = false;
          if (a.bumpCooldown <= 0) {
            a.bumpCooldown = 0.28;
            fresh = true;
            a.v *= 1 - Math.min(0.2, approachSpeed * 0.01);
            if (approachSpeed > 6 && (a.isPlayer || b.isPlayer || this.raceTime > 15)) {
              a.damage += approachSpeed * (a.isPlayer ? 0.006 : 0.0025);
              if (this.mode === 'race' && a.isPlayer && a.damage >= 1) {
                a.damage = 1;
                this.retireCar(a, 'Crash');
              }
            }
          }
          if (b.bumpCooldown <= 0) {
            b.bumpCooldown = 0.28;
            fresh = true;
            b.v *= 1 - Math.min(0.2, approachSpeed * 0.01);
            if (approachSpeed > 6 && (a.isPlayer || b.isPlayer || this.raceTime > 15)) {
              b.damage += approachSpeed * (b.isPlayer ? 0.006 : 0.0025);
              if (this.mode === 'race' && b.isPlayer && b.damage >= 1) {
                b.damage = 1;
                this.retireCar(b, 'Crash');
              }
            }
          }
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          if (fresh) this.fxQueue.push({ type: 'sparks', x: mx, y: my, strength: clamp(approachSpeed / 12, 0.3, 1) });
          if (fresh && (a.isPlayer || b.isPlayer)) {
            this.shake = Math.max(this.shake, clamp(approachSpeed * 0.055, 0.25, 1.1));
            this.callbacks.onFx?.('impact', clamp(approachSpeed / 15, 0.25, 1));
          }
          // Player contact ruling.
          if (a.isPlayer || b.isPlayer) {
            const playerCar = a.isPlayer ? a : b;
            const other = a.isPlayer ? b : a;
            // Closing speed of each car toward the other.
            const nPlayerToOther = a.isPlayer ? { x: hit.nx, y: hit.ny } : { x: -hit.nx, y: -hit.ny };
            const vPlayer = { x: Math.cos(playerCar.angle) * playerCar.v, y: Math.sin(playerCar.angle) * playerCar.v };
            const vOther = { x: Math.cos(other.angle) * other.v, y: Math.sin(other.angle) * other.v };
            const closingPlayer = vPlayer.x * nPlayerToOther.x + vPlayer.y * nPlayerToOther.y;
            const closingOther = -(vOther.x * nPlayerToOther.x + vOther.y * nPlayerToOther.y);
            // Only clearly at fault when the player was much faster into the contact.
            const fault = closingPlayer > closingOther * 1.3 + 0.8;
            this.registerContact(playerCar, other, approachSpeed, fault);
          }
        }
        void dt;
      }
    }
  }

  private pushCar(car: CarState, dx: number, dy: number): void {
    if (car.isPlayer) {
      // Only move the car sideways and along its path. Never touch its lap distance here:
      // bumping at the start line must not count as a lap or a sector.
      car.x += dx;
      car.y += dy;
      const info = this.track.nearest(car.x, car.y, car.idxHint);
      car.idxHint = info.idx;
      car.s = info.s;
      car.d = info.d;
    } else if (this.aiStates.has(car)) {
      // Rivals drive with real physics, so a push only moves the car. The next track
      // lookup gives its new position, heading and race distance for that move.
      const before = this.track.nearest(car.x, car.y, car.idxHint);
      car.x += dx;
      car.y += dy;
      const info = this.track.nearest(car.x, car.y, before.idx);
      car.idxHint = info.idx;
      car.s = info.s;
      car.d = info.d;
      const dsMove = mod(info.s - before.s + this.track.L / 2, this.track.L) - this.track.L / 2;
      if (Math.abs(dsMove) < this.track.L * 0.25) car.dist += dsMove;
      car.passOffset = car.d;
    } else {
      const along = dx * this.track.tx[car.idxHint] + dy * this.track.ty[car.idxHint];
      const lateral = dx * this.track.nx[car.idxHint] + dy * this.track.ny[car.idxHint];
      car.dist += along * 0.5;
      const maxD = this.track.halfWidth * 0.72;
      car.d = clamp(car.d + lateral, -maxD, maxD);
      car.passOffset = car.d;
      const ns = mod(car.dist, this.track.L);
      car.s = ns;
      car.idxHint = Math.floor(ns / this.track.ds) % this.track.N;
      const pos = this.track.posAt(ns, car.d);
      car.x = pos.x;
      car.y = pos.y;
      car.angle = pos.angle + clamp(Math.atan2(lateral, Math.max(8, car.v)) * 0.3, -0.25, 0.25);
    }
  }

  private registerContact(player: CarState, other: CarState, impact: number, fault: boolean): void {
    if (impact < this.rules.contactThreshold) {
      // Light rubbing: the stewards have a look and let it go.
      return;
    }
    if (player.contactCooldown > 0 || other.contactCooldown > 0) return;
    player.contactCooldown = 2.2;
    other.contactCooldown = 2.2;
    if (this.mode === 'quali') return;
    const rules = this.rules;
    const heavy = impact > rules.contactThreshold * 1.8;
    if (!fault) {
      // Smart stewards: no clear fault (or a light touch) is a racing incident.
      if (!heavy && this.raceTime - this.lastNfaAt > 14) {
        this.lastNfaAt = this.raceTime;
        this.addMessage('STEWARDS: CONTACT REVIEWED — NO FURTHER ACTION, RACING INCIDENT', 'info', 'control');
      }
      return;
    }
    this.addMessage('INCIDENT NOTED — STEWARDS ARE INVESTIGATING', 'warn', 'control');
    this.review(2.6, () => {
      if (this.mode !== 'race' || this.phase !== 'racing' || player.finished) return;
      if (rules.collisionFirstWarning && !this.contactWarned) {
        this.contactWarned = true;
        this.addMessage('STEWARDS: WARNING ONLY — BLACK AND WHITE FLAG FOR THE CAR THAT CAUSED CONTACT', 'warn', 'control');
        this.callbacks.onFx?.('penalty');
        return;
      }
      const pen = heavy ? rules.heavyCollisionPenalty : rules.collisionPenalty;
      if (pen > 0) {
        this.addPenalty(player, pen, heavy ? 'Causing a heavy collision' : 'Causing a collision');
        this.callbacks.onFx?.('penalty');
      } else {
        this.addMessage('STEWARDS: CONTACT — WARNING ONLY, NO FURTHER ACTION', 'warn', 'control');
      }
    });
  }

  private contactWarned = false;

  // ─────────────────────────────── End of session ───────────────────────────────

  private dryRuleMet(car: CarState): boolean {
    let dryCount = 0;
    let wetUsed = false;
    for (const c of car.compoundsUsed) {
      if (TYRES[c].dry) dryCount++;
      else wetUsed = true;
    }
    return wetUsed || dryCount >= 2;
  }

  private finishRace(): void {
    if (this.finishHandled) return;
    this.finishHandled = true;
    this.phase = 'finished';
    const L = this.track.L;
    const freeDrive = !!this.config.freeDrive;
    const entries = this.cars.filter((c) => !c.ghost).map((car) => {
      if (car.retired) return { car, total: Infinity };
      let ft = car.finishTime;
      if (ft == null) {
        if (freeDrive) {
          // Track Time: the run ends when the player stops, so the run time is now.
          ft = this.raceTime;
        } else {
          const remaining = Math.max(0, this.totalLaps * L - car.dist);
          ft = this.raceTime + remaining / Math.max(30, car.v || 42);
        }
        car.finishTime = ft;
      }
      car.dsq = false;
      car.dsqReason = null;
      if (car.isPlayer && this.mandatoryPit && !this.dryRuleMet(car)) {
        car.dsq = true;
        car.dsqReason = 'Did not use two dry tyre compounds';
      }
      return { car, total: ft + car.penaltySeconds };
    });
    entries.sort((a, b) => {
      if (a.car.dsq !== b.car.dsq) return a.car.dsq ? 1 : -1;
      if (a.car.retired !== b.car.retired) return a.car.retired ? 1 : -1;
      return a.total - b.total;
    });
    const winnerTotal = entries.find((e) => !e.car.dsq && !e.car.retired)?.total ?? entries[0].total;
    const lapCount = freeDrive ? Math.max(1, this.player.lapsCompleted) : Math.max(1, this.totalLaps);
    const avgLap = Math.max(30, winnerTotal / lapCount);
    const scoring = this.config.scoring ?? 'points';
    const rows: SessionClassificationRow[] = entries.map((e, idx) => {
      const { car } = e;
      const position = idx + 1;
      let gap: string;
      let time: number | null;
      if (car.dsq) {
        gap = 'DSQ';
        time = null;
      } else if (car.retired) {
        gap = 'DNF';
        time = null;
      } else if (idx === 0) {
        gap = 'WINNER';
        time = e.total;
      } else {
        const diff = Math.max(0, e.total - winnerTotal);
        const lapsDown = Math.floor(diff / (avgLap * 1.08));
        gap = lapsDown >= 1 ? `+${lapsDown} LAP${lapsDown > 1 ? 'S' : ''}` : `+${diff.toFixed(3)}`;
        time = e.total;
      }
      const points = car.dsq || car.retired || scoring === 'none' ? 0 : pointsForPosition(position, !!this.config.isSprintRace);
      return {
        driverId: car.driver.id,
        teamId: car.team.id,
        position,
        points,
        time,
        gap,
        bestLap: car.bestLap,
        laps: freeDrive || car.retired ? car.lapsCompleted : this.totalLaps,
        stops: car.stops,
        penalties: car.penaltySeconds,
        status: car.dsq ? 'dsq' : car.retired ? 'dnf' : 'finished',
        note: car.dsqReason ?? car.retireReason ?? (car.penaltySeconds > 0 ? car.penaltyLog.join(', ') : undefined),
      };
    });
    const playerRow = rows.find((r) => r.driverId === this.config.playerDriverId);
    const winnerRow = rows[0];
    const result: SessionResult = {
      mode: 'race',
      trackId: this.config.trackId,
      laps: freeDrive ? this.player.lapsCompleted : this.totalLaps,
      weather: this.weather,
      isSprint: !!this.config.isSprintRace,
      classification: rows,
      fastestLap: this.fastestLap,
      playerDriverId: this.config.playerDriverId,
      playerPosition: playerRow?.position ?? this.player.position,
      playerPoints: playerRow?.points ?? 0,
      winnerDriverId: winnerRow.driverId,
      winnerTime: winnerRow.time ?? winnerTotal,
      raceTime: this.raceTime,
      dsq: !!this.player.dsq,
      sessionLabel: this.config.sessionLabel ?? 'RACE',
    };
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.callbacks.onFx?.('finish');
    this.callbacks.onRaceFinish(result);
  }

  private endQuali(): void {
    if (this.phase === 'finished') return;
    this.phase = 'finished';
    const q = this.config.quali!;
    const rows = rankQualiRows(q.activeDrivers, q.plan, this.config.playerDriverId, this.player.bestLap, this.qualiLaps, this.config.customCar);
    // Replace the plan times with what was actually revealed (handles odd configs).
    for (const row of rows) {
      if (row.driverId !== this.config.playerDriverId) {
        const state = this.qualiPlanByDriver.get(row.driverId);
        if (state && Number.isFinite(state.best)) row.bestLap = state.best;
      }
    }
    // Re-rank after applying revealed times.
    rows.sort((a, b) => {
      if (a.bestLap == null && b.bestLap == null) return a.position - b.position;
      if (a.bestLap == null) return 1;
      if (b.bestLap == null) return -1;
      return a.bestLap - b.bestLap;
    });
    const best = rows[0]?.bestLap ?? null;
    rows.forEach((r, i) => {
      r.position = i + 1;
      r.gap = r.bestLap != null && best != null ? r.bestLap - best : null;
    });
    const cutLine = q.segment === 2 ? null : QUALI_CUT_LINES[q.segment];
    const playerPosition = rows.find((r) => r.driverId === this.config.playerDriverId)?.position ?? rows.length;
    const times: Record<string, number | null> = {};
    for (const r of rows) times[r.driverId] = r.bestLap;
    const advanced = cutLine == null || playerPosition <= cutLine;
    const eliminatedDriverIds = cutLine == null ? [] : rows.slice(cutLine).map((r) => r.driverId);
    const advancingDriverIds = cutLine == null ? rows.map((r) => r.driverId) : rows.slice(0, cutLine).map((r) => r.driverId);
    const result: QualiSegmentResult = {
      segment: q.segment,
      rows,
      playerPosition,
      playerBest: this.player.bestLap,
      cutLine,
      advanced,
      eliminatedDriverIds,
      advancingDriverIds,
      times,
    };
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.callbacks.onFx?.('finish');
    this.callbacks.onQualiEnd(result);
  }

  // ─────────────────────────────── Snapshots ───────────────────────────────

  addMessage(text: string, tone: SessionMessage['tone'], speaker?: MessageSpeaker): void {
    // Track Time: silence the pit wall and race control. Only the HUD shows timing.
    if (this.config.freeDrive) return;
    const who: MessageSpeaker = speaker ?? (tone === 'penalty' ? 'control' : 'mechanic');
    this.messages.push({ id: this.messageId++, text, tone, time: this.raceTime, speaker: who });
    if (this.messages.length > 10) this.messages = this.messages.slice(-10);
  }

  /** The pit wall mechanic speaks. */
  private say(text: string, tone: SessionMessage['tone'] = 'info'): void {
    this.addMessage(text, tone, 'mechanic');
    this.callbacks.onFx?.('radio');
  }

  private tyreLapsLeft(car: CarState): number {
    const rate = wearPerLap(car.tyre, this.track.def.abrasion, this.wetness);
    return Math.max(0, (100 - car.tyreWear) / Math.max(0.1, rate));
  }

  private recommendedPitLap(): number | null {
    if (!this.mandatoryPit || this.mode !== 'race' || this.player.stops > 0) return null;
    return clamp(Math.round(this.totalLaps * 0.45), 2, Math.max(2, this.totalLaps - 1));
  }

  /** Live updates from the pit wall mechanic: short calls, only when they add something new. */
  private updateEngineer(): void {
    if (this.mode !== 'race' || this.phase !== 'racing') return;
    const p = this.player;
    if (p.finished || p.retired) return;
    const now = this.raceTime;

    if (!this.startCallDone) {
      if (now < 1.4) return;
      this.startCallDone = true;
      this.lastEngineerPos = p.position;
      this.lastEngineerStops = p.stops;
      this.lastEngineerAt = now;
      this.say(`You are P${p.position} after the start. Look after the tyres.`, 'info');
      return;
    }

    // Pit stops change the order. Do not call them place gains or losses.
    if (p.inPit) {
      this.lastEngineerPos = p.position;
      this.lastEngineerInPit = true;
      this.lastEngineerStops = p.stops;
      return;
    }
    if (this.lastEngineerInPit || p.stops !== this.lastEngineerStops) {
      this.lastEngineerInPit = false;
      this.lastEngineerStops = p.stops;
      this.lastEngineerPos = p.position;
    } else if (p.position !== this.lastEngineerPos && now - this.lastEngineerAt > 10) {
      const gained = p.position < this.lastEngineerPos;
      this.lastEngineerPos = p.position;
      this.lastEngineerAt = now;
      if (gained) this.say(`You're up to P${p.position}.`, 'good');
      else this.say(`You've dropped to P${p.position}.`, 'warn');
      return;
    }

    // Pit window calls use the tyre that is actually fitted next.
    const recLap = this.recommendedPitLap();
    if (recLap != null && !p.boxRequested && !p.inPit) {
      const lapNow = p.lapsCompleted + 1;
      const tyre = TYRES[p.nextTyre].name;
      if (lapNow === recLap && this.lastPitCallLap !== p.lapsCompleted) {
        this.lastPitCallLap = p.lapsCompleted;
        this.lastEngineerAt = now;
        this.say(`Box this lap. Press P to confirm. ${tyre} tyres are ready.`, 'info');
        return;
      }
      if (lapNow === recLap - 1 && now - this.lastEngineerAt > 9) {
        this.lastEngineerAt = now;
        this.say(`Pit window opens next lap. ${tyre} tyres are ready.`, 'info');
        return;
      }
    }

    // Tyre life warning: one short call at two laps of life, one at one lap.
    const lapsLeft = this.tyreLapsLeft(p);
    if (p.stops !== this.tyreWarnStop) {
      this.tyreWarnStop = p.stops;
      this.tyreWarnStage = 0;
    }
    const warnStage = lapsLeft <= 1.2 ? 2 : lapsLeft <= 2.2 ? 1 : 0;
    if (warnStage > this.tyreWarnStage && p.lapsCompleted >= 2 && now - this.lastEngineerAt > 6) {
      this.tyreWarnStage = warnStage;
      this.lastEngineerAt = now;
      if (warnStage >= 2) this.say('Tyres are almost gone. Box this lap if you can.', 'warn');
      else this.say(`Tyres are at the end of their life: about ${Math.max(1, Math.round(lapsLeft))} laps left. Box this lap if you can.`, 'warn');
      return;
    }

    // Damage reminder.
    if (p.damage > 0.35 && now - this.lastEngineerAt > 24 && this.lastEngineerLap !== p.lapsCompleted) {
      this.lastEngineerLap = p.lapsCompleted;
      this.lastEngineerAt = now;
      this.say('The car has damage. Be smooth with the steering.', 'warn');
      return;
    }

    // Periodic updates: at most one call every 28 seconds.
    if (now - this.lastEngineerAt < 28) return;
    this.lastEngineerAt = now;
    const gapKey = `${p.position}|${p.gapAheadText}|${p.gapBehindText}`;
    const info = this.engineerInfoIndex++ % 5;
    if (info === 0) {
      if (gapKey === this.lastEngineerGapKey) return;
      this.lastEngineerGapKey = gapKey;
      this.say(this.gapCall());
    } else if (info === 1) {
      if (lapsLeft > 8) return;
      this.say(this.tyreCall(lapsLeft));
    } else if (info === 2) {
      const lap = Math.min(this.totalLaps, p.lapsCompleted + 1);
      this.say(p.position === 1 ? `Lap ${lap} of ${this.totalLaps}. You are leading.` : `Lap ${lap} of ${this.totalLaps}. You are P${p.position}.`);
    } else if (info === 3) {
      if (recLap == null) return;
      this.say(`Remember the two-compound rule. Plan to box around lap ${recLap}.`);
    } else if (p.ers < 0.25) {
      this.say('ERS is low. It charges under braking.');
    } else {
      this.say(`ERS at ${Math.round(p.ers * 100)} percent.`);
    }
  }

  /** Read a gap string such as '+0.532' or '+1 LAP'. */
  private gapParts(text: string): { laps: number; seconds: number } | null {
    const clean = text.replace('+', '').trim();
    if (!clean || clean === '—' || clean === 'LEADER' || clean === 'DNF') return null;
    const lapMatch = /^(\d+)\s*LAPS?$/i.exec(clean);
    if (lapMatch) return { laps: Number(lapMatch[1]), seconds: 0 };
    const sec = Number(clean);
    return Number.isFinite(sec) ? { laps: 0, seconds: sec } : null;
  }

  private secondsText(seconds: number): string {
    const rounded = Math.round(seconds * 10) / 10;
    if (rounded < 0.1) return 'less than a tenth of a second';
    return `${rounded.toFixed(1)} seconds`;
  }

  private lapsText(laps: number): string {
    return laps <= 1 ? 'one lap' : `${laps} laps`;
  }

  private tyreCall(lapsLeft: number): string {
    const p = this.player;
    const name = TYRES[p.tyre].name;
    if (lapsLeft <= 1.2) return `${name} tyres are almost gone: less than one lap left.`;
    return `${name} tyres: about ${Math.max(1, Math.round(lapsLeft))} laps of life left.`;
  }

  private gapCall(): string {
    const p = this.player;
    const ahead = this.gapParts(p.gapAheadText);
    const behind = this.gapParts(p.gapBehindText);
    if (p.position === 1) {
      if (!behind) return 'You are leading.';
      if (behind.laps > 0) return `You lead by ${this.lapsText(behind.laps)}.`;
      return `You lead by ${this.secondsText(behind.seconds)}.`;
    }
    const parts = [`You are P${p.position}.`];
    if (ahead) {
      if (ahead.laps > 0) parts.push(`You are ${this.lapsText(ahead.laps)} behind the car ahead.`);
      else parts.push(`${this.secondsText(ahead.seconds)} behind the car ahead.`);
    }
    if (behind) {
      if (behind.laps > 0) parts.push(`The car behind is ${this.lapsText(behind.laps)} down.`);
      else parts.push(`${this.secondsText(behind.seconds)} to the car behind.`);
    }
    return parts.join(' ');
  }

  private overtakeText(): { text: string; upcoming: number | null } {
    const p = this.player;
    if (this.mode === 'quali') {
      return { text: this.wetness >= 0.5 ? 'OVERTAKE UNAVAILABLE — WET' : 'OVERTAKE ENABLED', upcoming: null };
    }
    if (this.wetness >= 0.5) return { text: 'OVERTAKE UNAVAILABLE — WET', upcoming: null };
    const s = mod(p.dist, this.track.L);
    const inZone = this.track.zoneAtS(s);
    if (inZone) {
      if (p.overtakeEligible) return { text: `OVERTAKE MODE ARMED — ZONE ${inZone.index + 1}`, upcoming: 0 };
      return { text: `OVERTAKE ZONE ${inZone.index + 1} — GET WITHIN 1.0s`, upcoming: 0 };
    }
    let bestDist = Infinity;
    let bestIdx = -1;
    for (const z of this.track.zones) {
      const d = mod(z.startS - s, this.track.L);
      if (d < bestDist) { bestDist = d; bestIdx = z.index; }
    }
    if (bestIdx >= 0 && bestDist < 650) {
      return { text: `OVERTAKE ZONE ${bestIdx + 1} IN ${Math.max(10, Math.round(bestDist / 10) * 10)}m`, upcoming: bestDist };
    }
    return { text: 'STRAIGHT MODE READY', upcoming: null };
  }

  private carSnapshot(car: CarState, fastestId: string | null): CarSnapshot {
    return {
      driverId: car.driver.id,
      code: car.driver.code,
      name: car.driver.name,
      shortName: car.driver.lastName,
      teamId: car.team.id,
      teamName: car.team.shortName,
      teamColor: car.team.color,
      teamColor2: car.team.color2,
      number: car.driver.number,
      isPlayer: car.isPlayer,
      position: car.position,
      prevPosition: car.gridPosition || car.position,
      positionChange: car.gridPosition ? car.gridPosition - car.position : 0,
      bestLap: car.bestLap,
      lastLap: car.lastLap,
      intervalText: car.intervalText,
      interval: car.interval,
      intervalLaps: car.intervalLaps,
      tyre: car.tyre,
      tyreAgeLaps: Math.max(0, car.lapsCompleted - car.stintStartLap),
      tyreWear: car.tyreWear,
      stops: car.stops,
      lapsCompleted: car.lapsCompleted,
      finished: car.finished,
      penaltySeconds: car.penaltySeconds,
      inPit: car.inPit,
      sectors: [...car.sectors],
      fastest: fastestId === car.driver.id,
      status: car.dsq ? 'dsq' : car.retired ? 'retired' : car.finished ? 'finished' : 'running',
      x: car.x,
      y: car.y,
      angle: car.angle,
      isGhost: car.ghost,
    };
  }

  /** Metres to the pit entry for this lap, or null when the entry has gone past or no stop is planned. */
  private pitEntryDistanceFor(p: CarState): number | null {
    if (this.mode !== 'race' || !p.boxRequested || p.inPit || p.retired || p.finished) return null;
    if (p.dist < 0) return mod(this.track.pitEntryS - mod(p.dist, this.track.L), this.track.L);
    const toEntry = mod(this.track.pitEntryS - mod(p.dist, this.track.L), this.track.L);
    const toLine = this.track.L - mod(p.dist, this.track.L);
    // The entry of this lap is 22-190 m before the line. If the line is closer than the
    // entry, the car has already gone past the pit entry and boxes on the next lap.
    return toEntry > toLine - 10 ? null : toEntry;
  }

  private playerSnapshot(): PlayerSnapshot {
    const p = this.player;
    const lapTime = this.phase === 'racing' ? Math.max(0, this.raceTime - p.lapStartTime) : 0;
    const speed = p.v * 3.6;
    const gear = speed < 1 ? 0 : speed < 90 ? 1 : speed < 130 ? 2 : speed < 170 ? 3 : speed < 210 ? 4 : speed < 250 ? 5 : speed < 290 ? 6 : speed < 335 ? 7 : 8;
    const currentLap = this.mode === 'race' ? (this.totalLaps > 0 ? Math.min(this.totalLaps, p.lapsCompleted + 1) : p.lapsCompleted + 1) : 1;
    return {
      position: p.position,
      speedKmh: speed,
      gear,
      throttle: this.smooth.throttle,
      brake: this.smooth.brake,
      steer: this.smooth.steer,
      ers: p.ers,
      overtakeEligible: p.overtakeEligible,
      overtakeActive: p.overtakeActive,
      straightMode: p.straightMode,
      inAeroZone: this.track.zoneAtS(mod(p.dist, this.track.L)) !== null,
      tyre: p.tyre,
      tyreWear: this.config.freeDrive ? 0 : p.tyreWear,
      tyreAgeLaps: this.config.freeDrive ? 0 : Math.max(0, p.lapsCompleted - p.stintStartLap),
      tyreLapsLeft: this.config.freeDrive ? 99 : this.tyreLapsLeft(p),
      recommendedPitLap: this.recommendedPitLap(),
      lapTime,
      lastLap: p.lastLap,
      bestLap: p.bestLap,
      lapLog: this.config.freeDrive ? this.lapLog.map((e) => ({ ...e })) : [],
      gapAheadText: p.gapAheadText,
      gapBehindText: p.gapBehindText,
      penaltySeconds: p.penaltySeconds,
      pitRequested: p.boxRequested,
      pitTyreNext: p.nextTyre,
      inPit: p.inPit,
      pitState: p.pitState,
      pitTimer: p.pitStopTimer,
      pitStopTotal: p.pitStopTotal,
      mandatoryPit: this.mandatoryPit,
      compoundsUsed: [...p.compoundsUsed],
      dryRuleMet: this.dryRuleMet(p),
      lapsCompleted: p.lapsCompleted,
      currentLap,
      sector: p.sectorIndex,
      sectors: [...p.sectors],
      trackLimitCuts: p.trackLimitStrikes,
      trackLimitWarnLimit: this.rules.trackWarnLimit,
      qualiCutLimit: this.rules.qualiCuts,
      cutMode: this.mode === 'quali' || !!this.config.timeTrial,
      pitEntryDistance: this.pitEntryDistanceFor(p),
      pitEntrySide: this.track.pitSide === 1 ? 'right' : 'left',
      blueFlag: p.blueFlagActive,
      offTrack: !p.inPit && Math.abs(p.d) > this.track.halfWidthAt(p.dist) + 0.15,
      damage: p.damage,
      lapsTotal: this.totalLaps,
    };
  }

  emitSnapshot(): void {
    const fastestId = this.fastestLap?.driverId ?? null;
    const order = this.order.length ? this.order : this.cars;
    const carsSnap = order.map((c) => this.carSnapshot(c, fastestId));
    const leader = order[0];
    const leaderLap = this.mode === 'race' ? (this.totalLaps > 0 ? Math.min(this.totalLaps, (leader?.lapsCompleted ?? 0) + 1) : (leader?.lapsCompleted ?? 0) + 1) : 1;
    const oz = this.overtakeText();
    const playerSnap = this.playerSnapshot();
    const manageableFastest = this.mode === 'quali'
      ? (order[0]?.bestLap != null ? { driverId: order[0].driver.id, time: order[0].bestLap } : null)
      : this.fastestLap;
    const sessionBest = this.mode === 'quali' ? (order[0]?.bestLap ?? null) : (this.fastestLap?.time ?? null);
    let flag: SessionSnapshot['flag'] = 'none';
    if (this.phase === 'racing') flag = this.yellowActive ? 'yellow' : playerSnap.blueFlag ? 'blue' : 'green';
    else if (this.phase === 'finished') flag = 'chequered';
    const snapshot: SessionSnapshot = {
      mode: this.mode,
      phase: this.phase,
      trackId: this.config.trackId,
      raceTime: this.raceTime,
      remainingTime: this.remainingTime,
      lightsOn: this.lightsOn,
      lightsOut: this.lightsOut,
      jumpStartPenalty: this.rules.falseStartPenalty,
      totalLaps: this.totalLaps,
      currentLap: playerSnap.currentLap,
      leaderLap,
      totalCars: this.cars.length,
      playerPosition: this.player.position,
      player: playerSnap,
      cars: carsSnap,
      messages: this.messages.slice(-4),
      fastestLap: manageableFastest,
      sessionBestLap: sessionBest,
      bestSectors: [...this.bestSectors],
      paused: this.paused,
      flag,
      sessionLabel: this.config.sessionLabel ?? (this.mode === 'quali' ? `QUALIFYING Q${(this.config.quali?.segment ?? 0) + 1}` : 'RACE'),
      sector: this.player.sectorIndex,
      overtakeZoneText: oz.text,
      wetness: this.wetness,
      upcomingZoneDistance: oz.upcoming,
    };
    this.callbacks.onSnapshot(snapshot);
  }
}

