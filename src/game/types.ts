import type { Compound } from './tyres';
import type { SessionClassificationRow } from '../core/storage';
import type { CarCustomization } from './customization';
import type { CustomTrack } from './customTracks';

export type Weather = 'dry' | 'wet';
export type SessionMode = 'race' | 'quali';
export type SessionPhase = 'prestart' | 'lights' | 'racing' | 'finished';
export type MessageTone = 'info' | 'good' | 'warn' | 'penalty' | 'purple' | 'flag';

export type MessageSpeaker = 'mechanic' | 'control';

export interface SessionMessage {
  id: number;
  text: string;
  tone: MessageTone;
  time: number;
  /** Who is speaking: the pit wall mechanic or race control. */
  speaker: MessageSpeaker;
}

export interface QualiPlanAttempt {
  at: number;
  time: number;
}

export interface QualiPlanEntry {
  driverId: string;
  attempts: QualiPlanAttempt[];
  best: number;
}

export interface QualiSessionConfig {
  segment: 0 | 1 | 2;
  duration: number;
  activeDrivers: string[];
  plan: QualiPlanEntry[];
}

export interface EngineConfig {
  mode: SessionMode;
  trackId: string;
  playerDriverId: string;
  weather: Weather;
  strictness: import('./rules').Strictness;
  /** How fast the other drivers go. */
  pace: import('../core/storage').Pace;
  /** How much the player's car helps. */
  assists: import('../core/storage').Assists;
  /** How often yellow flags, mistakes, mechanical trouble and DNFs happen. */
  incidents?: import('../core/storage').Incidents;
  totalLaps: number;
  /** Driver IDs in grid order (race only). */
  grid?: string[];
  /** Enforce the two-compound rule in a dry race. */
  mandatoryPit?: boolean;
  startTyre?: Compound;
  scoring?: 'points' | 'sprint' | 'none';
  isSprintRace?: boolean;
  sessionLabel?: string;
  seed?: string;
  quali?: QualiSessionConfig;
  camera?: import('../core/storage').CameraMode;
  racingLine?: boolean;
  /** Other players in an online race. They are shown as ghost cars and driven by network updates. */
  ghostRivals?: { id: string; username: string; driverId?: string }[];
  /** Epoch milliseconds when an online race starts. All players get lights out at this moment. */
  syncStartAt?: number;
  /** Time attack rules: clean laps only, no pit stops and no mechanical failures. */
  timeTrial?: boolean;
  /** Track Time free driving: no lap limit, soft tyres only, no tyre wear, no rain and no radio talk. */
  freeDrive?: boolean;
  /** Track Time: the saved best clean lap, replayed as a faint ghost car. */
  bestLapGhost?: import('../core/storage').LapGhost | null;
  /** The player's custom car, used when the custom team takes part. */
  customCar?: CarCustomization;
  /** The player's private maps, so a Map Builder circuit can be loaded. */
  customTracks?: CustomTrack[];
  /** Season development: effective pace delta (s/lap) for every team. */
  teamPaceDeltas?: Record<string, number>;
  /** Season development: mechanical failure multiplier for every team. */
  teamReliability?: Record<string, number>;
}

export interface Controls {
  throttle: number;
  brake: number;
  steer: number;
  overtake: boolean;
}

export interface CarSnapshot {
  driverId: string;
  code: string;
  name: string;
  shortName: string;
  teamId: string;
  teamName: string;
  teamColor: string;
  teamColor2: string;
  number: number;
  isPlayer: boolean;
  position: number;
  prevPosition: number;
  positionChange: number;
  bestLap: number | null;
  lastLap: number | null;
  intervalText: string;
  interval: number | null;
  intervalLaps: number;
  tyre: Compound;
  tyreAgeLaps: number;
  tyreWear: number;
  stops: number;
  lapsCompleted: number;
  finished: boolean;
  penaltySeconds: number;
  inPit: boolean;
  sectors: number[];
  fastest: boolean;
  status: 'running' | 'finished' | 'dsq' | 'retired';
  x: number;
  y: number;
  angle: number;
  isGhost: boolean;
}

/** One lap in Track Time free driving: a clean lap time, or why the lap did not count. */
export interface LapLogEntry {
  lap: number;
  time: number | null;
  valid: boolean;
  note: string;
}

export interface PlayerSnapshot {
  position: number;
  speedKmh: number;
  gear: number;
  throttle: number;
  brake: number;
  steer: number;
  ers: number;
  overtakeEligible: boolean;
  overtakeActive: boolean;
  straightMode: boolean;
  inAeroZone: boolean;
  tyre: Compound;
  tyreWear: number;
  tyreAgeLaps: number;
  /** Estimated full laps left on the current tyres. */
  tyreLapsLeft: number;
  /** Lap the pit wall recommends for the mandatory stop (null if not needed or done). */
  recommendedPitLap: number | null;
  lapTime: number;
  lastLap: number | null;
  bestLap: number | null;
  /** Track Time only: every lap in this run, with clean laps and rejected laps. */
  lapLog: LapLogEntry[];
  gapAheadText: string;
  gapBehindText: string;
  penaltySeconds: number;
  pitRequested: boolean;
  pitTyreNext: Compound;
  inPit: boolean;
  pitState: 'none' | 'entering' | 'stationary' | 'exiting';
  pitTimer: number;
  pitStopTotal: number;
  mandatoryPit: boolean;
  compoundsUsed: Compound[];
  dryRuleMet: boolean;
  lapsCompleted: number;
  currentLap: number;
  sector: number;
  sectors: number[];
  trackLimitCuts: number;
  trackLimitWarnLimit: number;
  /** Cuts in a qualifying lap that delete the lap. */
  qualiCutLimit: number;
  /** The session deletes laps for track limits (qualifying, Track Time and online races). */
  cutMode: boolean;
  /** Metres to the pit entry for this lap, or null (no stop planned, or the entry has gone past). */
  pitEntryDistance: number | null;
  pitEntrySide: 'left' | 'right';
  blueFlag: boolean;
  offTrack: boolean;
  damage: number;
  lapsTotal: number;
}

export interface SessionSnapshot {
  mode: SessionMode;
  phase: SessionPhase;
  trackId: string;
  raceTime: number;
  remainingTime: number;
  lightsOn: number;
  lightsOut: boolean;
  /** Time penalty in seconds for moving before lights out. */
  jumpStartPenalty: number;
  totalLaps: number;
  currentLap: number; // player's display lap
  leaderLap: number;
  totalCars: number;
  playerPosition: number;
  player: PlayerSnapshot;
  cars: CarSnapshot[];
  messages: SessionMessage[];
  fastestLap: { driverId: string; time: number } | null;
  sessionBestLap: number | null;
  bestSectors: [number | null, number | null, number | null];
  paused: boolean;
  flag: 'none' | 'green' | 'chequered' | 'blue' | 'yellow';
  sessionLabel: string;
  sector: number;
  overtakeZoneText: string;
  wetness: number;
  upcomingZoneDistance: number | null;
}

export interface QualiRow {
  driverId: string;
  teamId: string;
  position: number;
  bestLap: number | null;
  gap: number | null;
  laps: number;
}

export interface QualiSegmentResult {
  segment: 0 | 1 | 2;
  rows: QualiRow[];
  playerPosition: number;
  playerBest: number | null;
  cutLine: number | null;
  advanced: boolean;
  eliminatedDriverIds: string[];
  advancingDriverIds: string[];
  times: Record<string, number | null>;
}

export interface PodiumInfo {
  driverId: string;
  teamId: string;
  position: number;
  points: number;
}

export interface SessionResult {
  mode: 'race';
  trackId: string;
  laps: number;
  weather: Weather;
  isSprint: boolean;
  classification: SessionClassificationRow[];
  fastestLap: { driverId: string; time: number } | null;
  playerDriverId: string;
  playerPosition: number;
  playerPoints: number;
  winnerDriverId: string;
  winnerTime: number;
  raceTime: number;
  dsq: boolean;
  sessionLabel: string;
}
