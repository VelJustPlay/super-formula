import type { Compound } from '../game/tyres';
import type { Strictness } from '../game/rules';
import type { Difficulty } from '../core/storage';
import type { TrackDef } from '../data/tracks';

export type DistanceKey = 'blitz' | 'short' | 'quarter' | 'half' | 'full';
export type SetupContext = 'standalone' | 'championship';

export interface SetupState {
  context: SetupContext;
  trackId: string;
  playerDriverId: string;
  format: 'quick' | 'weekend';
  distanceKey: DistanceKey;
  weather: 'dry' | 'wet';
  strictness: Strictness;
  difficulty: Difficulty;
  startTyre: Compound;
}

export interface DistanceOption {
  key: DistanceKey;
  label: string;
  sub: string;
  laps: number;
  fraction: number | null;
  sprint: boolean;
}

export const DIFFICULTY_META: { id: Difficulty; label: string; sub: string; desc: string }[] = [
  { id: 'kids', label: 'Kids', sub: 'Auto drive · slow AI', desc: 'Easiest. The car steers, brakes and accelerates for you, and the AI is slower. Just steer and have fun.' },
  { id: 'rookie', label: 'Rookie', sub: 'Light driving help', desc: 'Gentle steering and braking help, with a relaxed AI pace. Good for learning the circuits.' },
  { id: 'pro', label: 'Pro', sub: 'Real pace · no help', desc: 'No driving aids. Close to real 2026 pace. Clean fights, sharp strategy.' },
  { id: 'legend', label: 'Legend', sub: 'Maximum attack · no help', desc: 'The fastest AI and no driving aids. Every mistake costs you a place.' },
];

export function lapsForDistance(track: TrackDef, key: DistanceKey): number {
  switch (key) {
    case 'blitz': return 5;
    case 'short': return Math.min(10, Math.max(5, track.laps));
    case 'quarter': return Math.max(6, Math.round(track.laps * 0.25));
    case 'half': return Math.max(10, Math.round(track.laps * 0.5));
    case 'full': return track.laps;
  }
}

export function distanceOptions(track: TrackDef, context: SetupContext): DistanceOption[] {
  if (context === 'championship') {
    return [
      { key: 'quarter', label: '25%', sub: `${lapsForDistance(track, 'quarter')} laps`, laps: lapsForDistance(track, 'quarter'), fraction: 0.25, sprint: false },
      { key: 'half', label: '50%', sub: `${lapsForDistance(track, 'half')} laps`, laps: lapsForDistance(track, 'half'), fraction: 0.5, sprint: false },
      { key: 'full', label: '100%', sub: `${lapsForDistance(track, 'full')} laps`, laps: lapsForDistance(track, 'full'), fraction: 1, sprint: false },
    ];
  }
  return [
    { key: 'blitz', label: 'SPRINT', sub: `${lapsForDistance(track, 'blitz')} laps · no stop`, laps: lapsForDistance(track, 'blitz'), fraction: null, sprint: true },
    { key: 'short', label: 'SHORT', sub: `${lapsForDistance(track, 'short')} laps · pit rule`, laps: lapsForDistance(track, 'short'), fraction: null, sprint: false },
    { key: 'quarter', label: '25%', sub: `${lapsForDistance(track, 'quarter')} laps`, laps: lapsForDistance(track, 'quarter'), fraction: 0.25, sprint: false },
    { key: 'half', label: '50%', sub: `${lapsForDistance(track, 'half')} laps`, laps: lapsForDistance(track, 'half'), fraction: 0.5, sprint: false },
    { key: 'full', label: '100%', sub: `${lapsForDistance(track, 'full')} laps`, laps: lapsForDistance(track, 'full'), fraction: 1, sprint: false },
  ];
}

export function distanceFraction(key: DistanceKey): number {
  switch (key) {
    case 'quarter': return 0.25;
    case 'half': return 0.5;
    case 'full': return 1;
    case 'short': return 0.25;
    default: return 0.25;
  }
}

export function keyForFraction(fraction: number): DistanceKey {
  if (fraction <= 0.3) return 'quarter';
  if (fraction <= 0.7) return 'half';
  return 'full';
}

export function isSprintDistance(key: DistanceKey, context: SetupContext): boolean {
  return context === 'standalone' && key === 'blitz';
}

export function mandatoryPitFor(weather: 'dry' | 'wet', laps: number, isSprint: boolean): boolean {
  return weather === 'dry' && laps >= 6 && !isSprint;
}

export function distanceSummary(key: DistanceKey, laps: number, sprint: boolean): string {
  if (sprint) return `SPRINT · ${laps} LAPS`;
  switch (key) {
    case 'short': return `SHORT RACE · ${laps} LAPS`;
    case 'quarter': return `25% DISTANCE · ${laps} LAPS`;
    case 'half': return `50% DISTANCE · ${laps} LAPS`;
    case 'full': return `FULL DISTANCE · ${laps} LAPS`;
    default: return `${laps} LAPS`;
  }
}

export function validTyre(weather: 'dry' | 'wet', current: Compound): Compound {
  const dry = weather === 'dry';
  if (dry && (current === 'I' || current === 'W')) return 'M';
  if (!dry && (current === 'S' || current === 'M' || current === 'H')) return 'I';
  return current;
}

export const TYRE_OPTIONS: Record<'dry' | 'wet', { id: Compound; name: string; tag: string }[]> = {
  dry: [
    { id: 'S', name: 'Soft', tag: 'Fast · low life' },
    { id: 'M', name: 'Medium', tag: 'Balanced' },
    { id: 'H', name: 'Hard', tag: 'Durable' },
  ],
  wet: [
    { id: 'I', name: 'Intermediate', tag: 'Damp / light rain' },
    { id: 'W', name: 'Wet', tag: 'Standing water' },
  ],
};

export function formatChip(format: 'quick' | 'weekend'): string {
  return format === 'weekend' ? 'QUALIFYING + RACE' : 'QUICK RACE';
}
