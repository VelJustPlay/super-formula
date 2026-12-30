import type { Strictness } from '../game/rules';
import type { Compound } from '../game/tyres';
import { sanitizeCustomCar, type CarCustomization } from '../game/customization';
import { normalizeCustomTrack, type CustomTrack } from '../game/customTracks';
import type { TeamUpgrades } from '../game/development';

/** How fast the other drivers (AI) go. This is separate from the driving assists. */
export type Pace = 'easy' | 'normal' | 'fast' | 'expert';
/** How much help the player's car gives. */
export type Assists = 'full' | 'some' | 'off';
/** How often race incidents happen: yellow flags, mistakes, mechanical trouble and DNFs. */
export type Incidents = 'low' | 'normal' | 'high' | 'chaos';
export type CameraMode = 'chase' | 'north';

/** Where the player put one HUD panel. x and y are a fraction of the screen (0 to 1). */
export interface HudWidgetLayout {
  x?: number;
  y?: number;
  hidden?: boolean;
}

/** Player HUD layout: one entry per panel, keyed by panel id. */
export type HudLayout = Record<string, HudWidgetLayout>;

export interface Settings {
  sound: boolean;
  /** The pit wall mechanic reads new radio messages aloud with the browser voice. */
  voice: boolean;
  racingLine: boolean;
  camera: CameraMode;
  strictness: Strictness;
  pace: Pace;
  assists: Assists;
  /** How often yellow flags, crashes and retirements happen in a race. */
  incidents: Incidents;
  /** Places and hidden state of the HUD panels, set in Edit HUD. Empty means the default layout. */
  hudLayout: HudLayout;
}

export interface SessionClassificationRow {
  driverId: string;
  teamId: string;
  position: number;
  points: number;
  time: number | null;
  gap: string;
  bestLap: number | null;
  laps: number;
  stops: number;
  penalties: number;
  status: 'finished' | 'dsq' | 'dnf';
  note?: string;
}

export interface RoundResult {
  round: number;
  trackId: string;
  weather: 'dry' | 'wet';
  distanceLabel: string;
  laps: number;
  classification: SessionClassificationRow[]; // sorted by final position
  fastestLap: { driverId: string; time: number } | null;
  sprintClassification?: SessionClassificationRow[] | null;
}

export interface ChampionshipState {
  season: number;
  roundIndex: number; // 0-based index of the next round
  playerDriverId: string;
  format: 'quick' | 'weekend';
  distance: number; // fraction 0.25 / 0.5 / 1
  weatherMode: 'dynamic' | 'dry' | 'wet';
  results: RoundResult[];
  createdAt: number;
  /** Snapshot of the player's custom car at the start of the season. */
  customCar?: CarCustomization;
  /** Car development levels for every team in the season. */
  development?: Record<string, TeamUpgrades>;
  /** Upgrade tokens the player can spend on their team's car. */
  upgradeTokens?: number;
  /** Recent development news from other teams. */
  developmentNews?: string[];
}

/** A saved Track Time best-lap ghost: positions around the lap at a fixed sample rate. */
export interface LapGhost {
  /** Lap time in seconds. */
  time: number;
  /** Samples per second. */
  hz: number;
  /** Track progress in metres for each sample. */
  s: number[];
  /** Lateral offset from the track centre in metres for each sample. */
  d: number[];
}

export interface SaveData {
  version: 1;
  settings: Settings;
  favouriteTrackId: string;
  favouriteDriverId: string;
  bestLaps: Record<string, { time: number; driverId: string; compound: Compound }>;
  /** Best clean Track Time lap as a ghost car, saved on this device for each circuit. */
  trackGhosts: Record<string, LapGhost>;
  championship: ChampionshipState | null;
  /** The player's own car: name, number, colours, pattern and helmet. */
  customCar: CarCustomization;
  /** Private maps made in Map Builder. They stay in this browser only. */
  customTracks: CustomTrack[];
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  voice: true,
  racingLine: true,
  camera: 'chase',
  strictness: 'standard',
  pace: 'easy',
  assists: 'full',
  incidents: 'normal',
  hudLayout: {},
};

export const DEFAULT_SAVE: SaveData = {
  version: 1,
  settings: { ...DEFAULT_SETTINGS },
  favouriteTrackId: 'australia',
  favouriteDriverId: 'antonelli',
  bestLaps: {},
  trackGhosts: {},
  championship: null,
  customCar: { ...sanitizeCustomCar(null) },
  customTracks: [],
};

const KEY = 'superformula.save.v1';

const PACES: Pace[] = ['easy', 'normal', 'fast', 'expert'];
const ASSISTS: Assists[] = ['full', 'some', 'off'];
const INCIDENTS: Incidents[] = ['low', 'normal', 'high', 'chaos'];

/** Older saves had one "difficulty" setting. Map it to a pace and an assist level. */
const LEGACY_DIFFICULTY: Record<string, { pace: Pace; assists: Assists }> = {
  kids: { pace: 'easy', assists: 'full' },
  rookie: { pace: 'normal', assists: 'some' },
  pro: { pace: 'fast', assists: 'off' },
  legend: { pace: 'expert', assists: 'off' },
};

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw) as Partial<SaveData> & { settings?: Partial<Settings> & { difficulty?: string } };
    const legacy = parsed.settings?.difficulty ? LEGACY_DIFFICULTY[parsed.settings.difficulty] : undefined;
    const merged: Settings = { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) };
    if (!PACES.includes(merged.pace)) merged.pace = legacy?.pace ?? DEFAULT_SETTINGS.pace;
    if (!ASSISTS.includes(merged.assists)) merged.assists = legacy?.assists ?? DEFAULT_SETTINGS.assists;
    if (!INCIDENTS.includes(merged.incidents)) merged.incidents = DEFAULT_SETTINGS.incidents;
    delete (merged as unknown as { difficulty?: string }).difficulty;
    return {
      ...structuredClone(DEFAULT_SAVE),
      ...parsed,
      settings: merged,
      bestLaps: parsed.bestLaps ?? {},
      trackGhosts: parsed.trackGhosts && typeof parsed.trackGhosts === 'object' ? parsed.trackGhosts : {},
      championship: parsed.championship ?? null,
      customCar: sanitizeCustomCar(parsed.customCar),
      customTracks: Array.isArray(parsed.customTracks)
        ? parsed.customTracks.map((t) => normalizeCustomTrack(t)).filter((t): t is CustomTrack => !!t)
        : [],
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function persistSave(save: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Storage may be unavailable (private mode, quota). The game still works.
  }
}

export const POINTS_SYSTEM = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];

export function pointsForPosition(position: number, sprint = false): number {
  const table = sprint ? SPRINT_POINTS : POINTS_SYSTEM;
  return position >= 1 && position <= table.length ? table[position - 1] : 0;
}
