import { TEAMS, TEAM_MAP, DRIVER_MAP } from '../data/teams';
import type { ChampionshipState } from '../core/storage';
import { seededRng } from '../core/rng';
import { clamp } from '../core/format';
import { CUSTOM_TEAM_ID, basePaceDelta, customTeam, type CarCustomization } from './customization';

/**
 * Season car development.
 *
 * Every team can improve its car between rounds. The player spends upgrade tokens in the
 * season hub. Other teams develop their own cars after every round, like real-life in-season
 * upgrades. A player driving the custom team uses the same upgrade system.
 */
export type UpgradeKey = 'aero' | 'power' | 'grip' | 'reliability';

export interface TeamUpgrades {
  aero: number;
  power: number;
  grip: number;
  reliability: number;
}

export type SeasonDevelopment = Record<string, TeamUpgrades>;

export const UPGRADE_KEYS: UpgradeKey[] = ['aero', 'power', 'grip', 'reliability'];
export const UPGRADE_MAX = 5;
export const STARTING_TOKENS = 2;

export interface UpgradeInfo {
  key: UpgradeKey;
  label: string;
  short: string;
  desc: string;
  /** Lap-time gain (seconds per lap) for each level. */
  gain: number;
  color: string;
}

export const UPGRADE_INFO: UpgradeInfo[] = [
  { key: 'aero', label: 'Aero package', short: 'AERO', desc: 'New floor, wings and diffuser. More downforce in the corners.', gain: 0.022, color: '#55e2ff' },
  { key: 'power', label: 'Power unit', short: 'POWER', desc: 'Better energy deployment and cooling. More speed on the straights.', gain: 0.018, color: '#ffcf4a' },
  { key: 'grip', label: 'Mechanical grip', short: 'GRIP', desc: 'Suspension and tyre work. The car turns and stops better.', gain: 0.022, color: '#b6f21c' },
  { key: 'reliability', label: 'Reliability', short: 'RELIABILITY', desc: 'Stronger parts. Fewer engine problems and retirements.', gain: 0.006, color: '#2ee6a6' },
];

export const UPGRADE_INFO_MAP: Record<UpgradeKey, UpgradeInfo> = Object.fromEntries(
  UPGRADE_INFO.map((u) => [u.key, u]),
) as Record<UpgradeKey, UpgradeInfo>;

export function emptyUpgrades(): TeamUpgrades {
  return { aero: 0, power: 0, grip: 0, reliability: 0 };
}

export function teamIdsForSeason(playerDriverId: string, customCar?: CarCustomization): string[] {
  const ids = TEAMS.map((t) => t.id);
  if (playerDriverId === 'custom' || customCar) ids.push(CUSTOM_TEAM_ID);
  return ids;
}

/** Create a zeroed development table for every team in a season. */
export function createDevelopment(playerDriverId: string, customCar?: CarCustomization): SeasonDevelopment {
  const out: SeasonDevelopment = {};
  for (const id of teamIdsForSeason(playerDriverId, customCar)) out[id] = emptyUpgrades();
  return out;
}

/** Add any missing teams to an older or partial save. */
export function ensureDevelopment(champ: ChampionshipState): SeasonDevelopment {
  if (!champ.development || typeof champ.development !== 'object') champ.development = {};
  const needed = teamIdsForSeason(champ.playerDriverId, champ.customCar);
  for (const id of needed) {
    const row = champ.development[id];
    champ.development[id] = {
      aero: clamp(Math.round(Number(row?.aero) || 0), 0, UPGRADE_MAX),
      power: clamp(Math.round(Number(row?.power) || 0), 0, UPGRADE_MAX),
      grip: clamp(Math.round(Number(row?.grip) || 0), 0, UPGRADE_MAX),
      reliability: clamp(Math.round(Number(row?.reliability) || 0), 0, UPGRADE_MAX),
    };
  }
  if (!Number.isFinite(champ.upgradeTokens)) champ.upgradeTokens = STARTING_TOKENS;
  if (!Array.isArray(champ.developmentNews)) champ.developmentNews = [];
  return champ.development;
}

export function teamUpgrades(dev: SeasonDevelopment | undefined, teamId: string): TeamUpgrades {
  return dev?.[teamId] ?? emptyUpgrades();
}

export function totalUpgradeLevels(u: TeamUpgrades): number {
  return UPGRADE_KEYS.reduce((sum, k) => sum + (u[k] || 0), 0);
}

/** Total lap-time gain (seconds per lap) from the team's upgrades. */
export function upgradePaceGain(u: TeamUpgrades): number {
  return UPGRADE_KEYS.reduce((sum, k) => sum + Math.min(UPGRADE_MAX, Math.max(0, u[k] || 0)) * UPGRADE_INFO_MAP[k].gain, 0);
}

/** Effective pace delta after development. Lower is faster. */
export function effectivePaceDelta(teamId: string, dev: SeasonDevelopment | undefined, customCar?: CarCustomization): number {
  const base = basePaceDelta(teamId, customCar);
  const gain = upgradePaceGain(teamUpgrades(dev, teamId));
  // Even the fastest car can find a little more time. The floor keeps upgrades meaningful.
  return Math.max(-0.16, base - gain);
}

/** Pace delta for every team. Pass this to qualifying, the engine and the UI. */
export function developmentPaceDeltas(champ: ChampionshipState | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!champ) return out;
  const dev = ensureDevelopment(champ);
  const ids = teamIdsForSeason(champ.playerDriverId, champ.customCar);
  for (const id of ids) out[id] = effectivePaceDelta(id, dev, champ.customCar);
  return out;
}

/** Multiplier for mechanical failure chance (lower is more reliable). */
export function developmentReliability(champ: ChampionshipState | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!champ) return out;
  const dev = ensureDevelopment(champ);
  const ids = teamIdsForSeason(champ.playerDriverId, champ.customCar);
  for (const id of ids) {
    const level = teamUpgrades(dev, id).reliability;
    out[id] = Math.max(0.6, 1 - level * 0.07);
  }
  return out;
}

/** Upgrade one part for a team if a token is free and the part is not at maximum level. */
export function spendUpgrade(champ: ChampionshipState, teamId: string, key: UpgradeKey): boolean {
  const dev = ensureDevelopment(champ);
  const row = dev[teamId] ?? (dev[teamId] = emptyUpgrades());
  if ((champ.upgradeTokens ?? 0) <= 0) return false;
  if ((row[key] || 0) >= UPGRADE_MAX) return false;
  row[key] = (row[key] || 0) + 1;
  champ.upgradeTokens = (champ.upgradeTokens ?? 0) - 1;
  return true;
}

/** Tokens earned from one race result. */
export function tokensForResult(position: number | null, status: 'finished' | 'dsq' | 'dnf' | undefined): number {
  if (status === 'dsq') return 0;
  let tokens = 2;
  if (status !== 'dnf' && position != null) {
    if (position <= 3) tokens += 1;
    if (position === 1) tokens += 1;
  }
  return tokens;
}

export interface DevelopmentUpdate {
  tokensEarned: number;
  aiUpgrades: { teamId: string; key: UpgradeKey; gain: number }[];
  news: string[];
}

/**
 * Run development after a championship round. Other teams bring upgrades (deterministic
 * for the season seed and round), and the player earns tokens for their own car.
 */
export function advanceDevelopment(
  champ: ChampionshipState,
  playerResult?: { position: number | null; status?: 'finished' | 'dsq' | 'dnf' } | null,
): DevelopmentUpdate {
  const dev = ensureDevelopment(champ);
  const playerTeamId = DRIVER_MAP[champ.playerDriverId]?.teamId ?? CUSTOM_TEAM_ID;
  const tokensEarned = playerResult ? tokensForResult(playerResult.position, playerResult.status) : 0;
  champ.upgradeTokens = (champ.upgradeTokens ?? 0) + tokensEarned;

  const rng = seededRng(`season-dev-v1:${champ.season}:${champ.roundIndex}:${champ.playerDriverId}`);
  const aiUpgrades: DevelopmentUpdate['aiUpgrades'] = [];
  const news: string[] = [];
  const custom = champ.customCar;
  for (const team of TEAMS) {
    if (team.id === playerTeamId) continue;
    const row = dev[team.id] ?? (dev[team.id] = emptyUpgrades());
    const openKeys = UPGRADE_KEYS.filter((k) => row[k] < UPGRADE_MAX);
    if (!openKeys.length) continue;
    // Front-running teams bring fewer big steps; midfield and back teams work harder.
    const workRate = team.paceDelta > 0.55 ? 0.82 : team.paceDelta > 0.2 ? 0.62 : 0.46;
    const roll = rng();
    let steps = roll < workRate ? 1 : 0;
    if (rng() < workRate * 0.35) steps += 1;
    if (team.id === playerTeamId) steps = 0;
    for (let s = 0; s < steps && openKeys.length; s++) {
      // Pick one open part. The random source stays deterministic per team and round.
      const weights: Record<UpgradeKey, number> = { aero: 0.3, power: 0.25, grip: 0.3, reliability: 0.15 };
      let pick = openKeys[0];
      let best = -1;
      for (const k of openKeys) {
        const w = weights[k] * (0.55 + rng() * 0.9);
        if (w > best) { best = w; pick = k; }
      }
      row[pick] += 1;
      openKeys.splice(openKeys.indexOf(pick), 1);
      const info = UPGRADE_INFO_MAP[pick];
      aiUpgrades.push({ teamId: team.id, key: pick, gain: info.gain });
      const teamName = team.id === CUSTOM_TEAM_ID ? (custom?.teamName ?? customTeam(custom).shortName) : team.shortName;
      news.push(`${teamName} brings a new ${info.label.toLowerCase()} (+${info.gain.toFixed(3)} s/lap).`);
    }
  }
  // Refresh reliability values in the development map for the custom team row if it existed.
  if (dev[CUSTOM_TEAM_ID] == null && custom) dev[CUSTOM_TEAM_ID] = emptyUpgrades();
  champ.developmentNews = [...news, ...(champ.developmentNews ?? [])].slice(0, 6);
  return { tokensEarned, aiUpgrades, news };
}

/** Latest development step for each team over the last round, for the news feed. */
export function latestDevelopmentNews(champ: ChampionshipState | null | undefined): string[] {
  return champ?.developmentNews ?? [];
}

export function teamNameFor(teamId: string, customCar?: CarCustomization): string {
  if (teamId === CUSTOM_TEAM_ID) return customCar?.teamName ?? customTeam(customCar).shortName;
  return TEAM_MAP[teamId]?.shortName ?? teamId;
}
