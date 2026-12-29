import type { Strictness } from '../game/rules';
import type { Compound } from '../game/tyres';

export type Difficulty = 'kids' | 'rookie' | 'pro' | 'legend';
export type CameraMode = 'chase' | 'north';

export interface Settings {
  sound: boolean;
  /** The pit wall mechanic reads new radio messages aloud with the browser voice. */
  voice: boolean;
  racingLine: boolean;
  camera: CameraMode;
  strictness: Strictness;
  difficulty: Difficulty;
  autoPitTyre: boolean;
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
}

export interface SaveData {
  version: 1;
  settings: Settings;
  favouriteTrackId: string;
  favouriteDriverId: string;
  bestLaps: Record<string, { time: number; driverId: string; compound: Compound }>;
  championship: ChampionshipState | null;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  voice: true,
  racingLine: true,
  camera: 'chase',
  strictness: 'standard',
  difficulty: 'kids',
  autoPitTyre: false,
};

export const DEFAULT_SAVE: SaveData = {
  version: 1,
  settings: { ...DEFAULT_SETTINGS },
  favouriteTrackId: 'australia',
  favouriteDriverId: 'antonelli',
  bestLaps: {},
  championship: null,
};

const KEY = 'superformula.save.v1';

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...structuredClone(DEFAULT_SAVE),
      ...parsed,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      bestLaps: parsed.bestLaps ?? {},
      championship: parsed.championship ?? null,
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
