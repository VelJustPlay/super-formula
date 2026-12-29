import { clamp } from '../core/format';

export type Compound = 'S' | 'M' | 'H' | 'I' | 'W';

export interface TyreInfo {
  id: Compound;
  name: string;
  short: string;
  color: string;
  text: string;
  /** Base percentage of life used per racing lap at abrasion 1.0. */
  wearPerLap: number;
  dry: boolean;
}

export const TYRES: Record<Compound, TyreInfo> = {
  S: { id: 'S', name: 'Soft', short: 'SOFT', color: '#F0182B', text: '#FFFFFF', wearPerLap: 7.4, dry: true },
  M: { id: 'M', name: 'Medium', short: 'MEDIUM', color: '#FFD12E', text: '#1B1600', wearPerLap: 5.3, dry: true },
  H: { id: 'H', name: 'Hard', short: 'HARD', color: '#F4F5F7', text: '#16181D', wearPerLap: 3.9, dry: true },
  I: { id: 'I', name: 'Intermediate', short: 'INTER', color: '#2FCB55', text: '#05230D', wearPerLap: 4.2, dry: false },
  W: { id: 'W', name: 'Wet', short: 'WET', color: '#2E86FF', text: '#FFFFFF', wearPerLap: 3.1, dry: false },
};

export const DRY_COMPOUNDS: Compound[] = ['S', 'M', 'H'];
export const WET_COMPOUNDS: Compound[] = ['I', 'W'];
export const ALL_COMPOUNDS: Compound[] = ['S', 'M', 'H', 'I', 'W'];

export function isDryCompound(c: Compound): boolean {
  return TYRES[c].dry;
}

/** Grip multiplier from tyre wear (0 = fresh, 100 = fully worn). */
export function baseTyreGrip(wear: number): number {
  const w = clamp(wear / 100, 0, 1);
  const cliff = w > 0.8 ? Math.pow((w - 0.8) / 0.2, 1.4) * 0.05 : 0;
  return clamp(1 - 0.10 * w - cliff, 0.0, 1.0);
}

/**
 * Grip multiplier of a compound on a track with the given wetness (0 dry, 1 wet).
 * This feeds the car handling directly.
 */
export function tyreSuitability(compound: Compound, wetness: number): number {
  const w = clamp(wetness, 0, 1);
  switch (compound) {
    case 'S':
    case 'M':
    case 'H':
      return 1 - 0.30 * w;
    case 'I':
      return 0.86 + 0.08 * w;
    case 'W':
      return 0.78 + 0.22 * w;
  }
}

/** Total player grip multiplier from compound, wear and weather. */
export function tyreGrip(compound: Compound, wear: number, wetness: number): number {
  return baseTyreGrip(wear) * tyreSuitability(compound, wetness);
}

/**
 * Pace multiplier for the AI speed profile relative to a dry-track profile.
 * Wet weather slows every car, more so on the wrong tyre.
 */
export function tyrePaceMultiplier(compound: Compound, wear: number, wetness: number): number {
  const w = clamp(wetness, 0, 1);
  let weather: number;
  switch (compound) {
    case 'S':
    case 'M':
    case 'H':
      weather = 1 - 0.17 * w;
      break;
    case 'I':
      weather = 0.935 + 0.012 * w;
      break;
    case 'W':
      weather = 0.86 + 0.08 * w;
      break;
  }
  const wearFactor = 0.945 + 0.055 * baseTyreGrip(wear);
  return wearFactor * weather * (1 - 0.045 * w);
}

/** Percentage of tyre life used per lap. */
export function wearPerLap(compound: Compound, abrasion: number, wetness: number): number {
  const info = TYRES[compound];
  let rate = info.wearPerLap * abrasion;
  if (!info.dry) {
    // Wet tyres overheat quickly on a dry track and wear faster.
    rate *= 1 + (1 - clamp(wetness, 0, 1)) * 0.55;
  }
  return rate;
}

export function tyreColor(compound: Compound): string {
  return TYRES[compound].color;
}
