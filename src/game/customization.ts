import { DRIVERS, DRIVER_MAP, TEAMS, TEAM_MAP, teamPaceFactor, driverPaceFactor, type Driver, type Team } from '../data/teams';

/** Player-made car identity. It is used as a full custom team entry in every solo mode. */
export const CUSTOM_DRIVER_ID = 'custom';
export const CUSTOM_TEAM_ID = 'custom';
/** Base pace delta (seconds per lap) of a new custom team before season development. */
export const CUSTOM_PACE_DELTA = 0.42;

export type CustomPattern = 'stripe' | 'split' | 'chevron' | 'solar';
export const CUSTOM_PATTERNS: { id: CustomPattern; label: string }[] = [
  { id: 'stripe', label: 'Twin stripe' },
  { id: 'split', label: 'Colour split' },
  { id: 'chevron', label: 'Chevron' },
  { id: 'solar', label: 'Sunburst' },
];

export interface CarCustomization {
  driverName: string;
  teamName: string;
  code: string;
  number: number;
  primary: string;
  secondary: string;
  accent: string;
  pattern: CustomPattern;
  helmet: [string, string, string];
}

export const DEFAULT_CUSTOM_CAR: CarCustomization = {
  driverName: 'Alex Racer',
  teamName: 'Apex Custom',
  code: 'ALX',
  number: 7,
  primary: '#E8223A',
  secondary: '#F5F7FA',
  accent: '#FFD400',
  pattern: 'stripe',
  helmet: ['#FFD400', '#E8223A', '#F5F7FA'],
};

export const CAR_COLOR_PRESETS: { name: string; primary: string; secondary: string; accent: string }[] = [
  { name: 'Racing red', primary: '#E8223A', secondary: '#F5F7FA', accent: '#FFD400' },
  { name: 'Ocean blue', primary: '#1368E8', secondary: '#F4F8FF', accent: '#31E0FF' },
  { name: 'Lime volt', primary: '#B6F21C', secondary: '#0D1118', accent: '#FFFFFF' },
  { name: 'Sunset orange', primary: '#FF6A1A', secondary: '#111827', accent: '#FFD23F' },
  { name: 'Royal purple', primary: '#7B2CF0', secondary: '#F3E8FF', accent: '#FF5CD6' },
  { name: 'Emerald', primary: '#009E73', secondary: '#F2FFF9', accent: '#FFE066' },
  { name: 'Midnight', primary: '#111827', secondary: '#E5EDF7', accent: '#FF3B5C' },
  { name: 'Rose quartz', primary: '#FF4F9A', secondary: '#FFF1F7', accent: '#3A1C4D' },
];

function normHex(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const m = value.trim().match(/^#?([0-9a-fA-F]{6})$/);
  if (!m) return fallback;
  return `#${m[1].toUpperCase()}`;
}

function shade(hex: string, factor: number): string {
  const m = hex.match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const r = Math.round(((n >> 16) & 255) * factor);
  const g = Math.round(((n >> 8) & 255) * factor);
  const b = Math.round((n & 255) * factor);
  return `#${[r, g, b].map((v) => Math.min(255, Math.max(0, v)).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function readableText(hex: string): string {
  const m = hex.match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return '#FFFFFF';
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.62 ? '#0B0E13' : '#FFFFFF';
}

function cleanName(value: unknown, fallback: string, max: number): string {
  const s = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  return s.length >= 2 ? s : fallback;
}

/** Keep a custom car safe to draw, store and show. Bad fields fall back to defaults. */
export function sanitizeCustomCar(input?: Partial<CarCustomization> | null): CarCustomization {
  const raw = input ?? {};
  const primary = normHex(raw.primary, DEFAULT_CUSTOM_CAR.primary);
  const secondary = normHex(raw.secondary, DEFAULT_CUSTOM_CAR.secondary);
  const accent = normHex(raw.accent, DEFAULT_CUSTOM_CAR.accent);
  const pattern = CUSTOM_PATTERNS.some((p) => p.id === raw.pattern) ? raw.pattern as CustomPattern : DEFAULT_CUSTOM_CAR.pattern;
  const rawCode = typeof raw.code === 'string' ? raw.code.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3) : '';
  const code = rawCode.length >= 2 ? rawCode : DEFAULT_CUSTOM_CAR.code;
  const num = Number.isFinite(raw.number) ? Math.round(Number(raw.number)) : DEFAULT_CUSTOM_CAR.number;
  const number = Math.min(99, Math.max(1, num));
  const teamName = cleanName(raw.teamName, DEFAULT_CUSTOM_CAR.teamName, 22);
  const driverName = cleanName(raw.driverName, DEFAULT_CUSTOM_CAR.driverName, 22);
  const helmetRaw = Array.isArray(raw.helmet) ? raw.helmet : [];
  const helmet: [string, string, string] = [
    normHex(helmetRaw[0], primary),
    normHex(helmetRaw[1], secondary),
    normHex(helmetRaw[2], accent),
  ];
  return { driverName, teamName, code, number, primary, secondary, accent, pattern, helmet };
}

function teamCode(teamName: string, fallback: string): string {
  const words = teamName.toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0] + (words[1][1] ?? words[0][1] ?? 'X')).slice(0, 3);
  const compact = words[0] ?? '';
  return (compact || fallback).slice(0, 3).padEnd(3, 'X');
}

export function customDriver(input?: Partial<CarCustomization> | null): Driver {
  const c = sanitizeCustomCar(input);
  const parts = c.driverName.split(' ');
  const firstName = parts[0] ?? c.driverName;
  const lastName = parts.length > 1 ? parts.slice(1).join(' ') : c.driverName;
  return {
    id: CUSTOM_DRIVER_ID,
    name: c.driverName,
    firstName,
    lastName,
    code: c.code,
    number: c.number,
    country: 'Custom entry',
    flag: '🏁',
    teamId: CUSTOM_TEAM_ID,
    rating: 90,
    delta: -0.02,
    helmet: c.helmet,
  };
}

export function customTeam(input?: Partial<CarCustomization> | null): Team {
  const c = sanitizeCustomCar(input);
  const shortName = c.teamName.length > 16 ? `${c.teamName.slice(0, 15)}…` : c.teamName;
  return {
    id: CUSTOM_TEAM_ID,
    name: c.teamName,
    shortName,
    code: teamCode(c.teamName, c.code.slice(0, 2) + 'X'),
    base: 'Your garage',
    chassis: `SF-C${String(c.number).padStart(2, '0')}`,
    powerUnit: 'Custom',
    principal: c.driverName,
    color: c.primary,
    color2: c.secondary,
    accent: c.accent,
    textOnColor: readableText(c.primary),
    paceDelta: CUSTOM_PACE_DELTA,
    livery: {
      primary: c.primary,
      secondary: c.secondary,
      accent: c.accent,
      dark: shade(c.primary, 0.42),
      pattern: c.pattern,
    },
  };
}

/** Resolve any driver id, including the player's custom entry. */
export function resolveDriver(id: string, custom?: Partial<CarCustomization> | null): Driver | undefined {
  if (id === CUSTOM_DRIVER_ID) return customDriver(custom);
  return DRIVER_MAP[id];
}

/** Resolve a team id, including the player's custom team. */
export function resolveTeam(teamId: string, custom?: Partial<CarCustomization> | null): Team | undefined {
  if (teamId === CUSTOM_TEAM_ID) return customTeam(custom);
  return TEAM_MAP[teamId];
}

export function resolveTeamForDriver(driver: Driver, custom?: Partial<CarCustomization> | null): Team | undefined {
  return resolveTeam(driver.teamId, custom);
}

/** The full grid. Set includeCustom to add the player's custom team as its 23rd entry. */
export function rosterDrivers(custom?: Partial<CarCustomization> | null, includeCustom = false): Driver[] {
  return includeCustom ? [...DRIVERS, customDriver(custom)] : [...DRIVERS];
}

export function rosterTeams(custom?: Partial<CarCustomization> | null, includeCustom = false): Team[] {
  return includeCustom ? [...TEAMS, customTeam(custom)] : [...TEAMS];
}

/** Base pace delta for any team, including the custom team. */
export function basePaceDelta(teamId: string, _custom?: Partial<CarCustomization> | null): number {
  if (teamId === CUSTOM_TEAM_ID) return CUSTOM_PACE_DELTA;
  return TEAM_MAP[teamId]?.paceDelta ?? CUSTOM_PACE_DELTA;
}

/** Pace factor of a team with an optional effective pace delta (season development). */
export function teamFactor(teamId: string, custom?: Partial<CarCustomization> | null, paceDeltaOverride?: number): number {
  const delta = paceDeltaOverride ?? basePaceDelta(teamId, custom);
  return teamPaceFactor(teamId, delta);
}

export { driverPaceFactor };

/** True when a driver id belongs to the custom team. */
export function isCustomDriverId(id: string): boolean {
  return id === CUSTOM_DRIVER_ID;
}

/** Normalise a name typed in the garage so the UI can show it safely. */
export function customCarInitials(c: CarCustomization): string {
  return c.driverName.split(/\s+/).map((p) => p[0] ?? '').join('').slice(0, 2).toUpperCase();
}
