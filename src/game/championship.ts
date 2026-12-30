import { DRIVERS, TEAMS, TEAM_MAP, driverTeam } from '../data/teams';
import { TRACKS } from '../data/tracks';
import { POINTS_SYSTEM, type ChampionshipState, type RoundResult } from '../core/storage';
import { CUSTOM_DRIVER_ID, customDriver, customTeam, resolveDriver, resolveTeam, type CarCustomization } from './customization';
import { STARTING_TOKENS, createDevelopment, ensureDevelopment } from './development';

export interface StandingRow {
  id: string;
  name: string;
  shortName: string;
  code: string;
  color: string;
  points: number;
  wins: number;
  podiums: number;
  bestFinish: number;
  rounds: number;
}

export function createChampionship(
  playerDriverId: string,
  format: 'quick' | 'weekend',
  distance: number,
  weatherMode: ChampionshipState['weatherMode'],
  customCar?: CarCustomization,
): ChampionshipState {
  const isCustom = playerDriverId === CUSTOM_DRIVER_ID;
  const carSnapshot = isCustom ? customCar : undefined;
  return {
    season: 2026,
    roundIndex: 0,
    playerDriverId,
    format,
    distance,
    weatherMode,
    results: [],
    createdAt: Date.now(),
    ...(carSnapshot ? { customCar: carSnapshot } : {}),
    development: createDevelopment(playerDriverId, carSnapshot),
    upgradeTokens: STARTING_TOKENS,
    developmentNews: [],
  };
}

function hasCustomEntry(results: RoundResult[]): boolean {
  return results.some((round) => {
    const tables = [round.classification, ...(round.sprintClassification ? [round.sprintClassification] : [])];
    return tables.some((table) => table.some((row) => row.driverId === CUSTOM_DRIVER_ID || row.teamId === 'custom'));
  });
}

function customColorFor(id: string, customCar?: CarCustomization): string {
  if (id === CUSTOM_DRIVER_ID || id === 'custom') return customTeam(customCar).color;
  return resolveTeam(id, customCar)?.color ?? '#9aa7ba';
}

export function computeDriverStandings(results: RoundResult[], customCar?: CarCustomization): StandingRow[] {
  const map = new Map<string, StandingRow>();
  for (const d of DRIVERS) {
    const t = TEAM_MAP[d.teamId];
    map.set(d.id, {
      id: d.id, name: d.name, shortName: d.lastName, code: d.code, color: t.color,
      points: 0, wins: 0, podiums: 0, bestFinish: 99, rounds: 0,
    });
  }
  const includeCustom = !!customCar || hasCustomEntry(results);
  if (includeCustom) {
    const d = customDriver(customCar);
    map.set(d.id, {
      id: d.id, name: d.name, shortName: d.lastName, code: d.code, color: customTeam(customCar).color,
      points: 0, wins: 0, podiums: 0, bestFinish: 99, rounds: 0,
    });
  }
  for (const round of results) {
    const tables = [round.classification, ...(round.sprintClassification ? [round.sprintClassification] : [])];
    for (const table of tables) {
      for (const row of table) {
        let entry = map.get(row.driverId);
        // Unknown extra entries (from a custom season saved elsewhere) still get a row.
        if (!entry && row.driverId === CUSTOM_DRIVER_ID) {
          const d = customDriver(customCar);
          entry = { id: d.id, name: d.name, shortName: d.lastName, code: d.code, color: customColorFor(row.driverId, customCar), points: 0, wins: 0, podiums: 0, bestFinish: 99, rounds: 0 };
          map.set(d.id, entry);
        }
        if (!entry) continue;
        entry.points += row.points;
        if (row.position === 1 && row.points > 0) entry.wins++;
        if (row.position <= 3 && row.points > 0) entry.podiums++;
        if (row.points > 0) entry.rounds++;
        if (row.position < entry.bestFinish) entry.bestFinish = row.position;
      }
    }
  }
  return [...map.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || b.podiums - a.podiums || a.bestFinish - b.bestFinish || a.name.localeCompare(b.name));
}

export function computeTeamStandings(results: RoundResult[], customCar?: CarCustomization): StandingRow[] {
  const map = new Map<string, StandingRow>();
  for (const t of TEAMS) {
    map.set(t.id, {
      id: t.id, name: t.name, shortName: t.shortName, code: t.code, color: t.color,
      points: 0, wins: 0, podiums: 0, bestFinish: 99, rounds: 0,
    });
  }
  const teamsById = new Map<string, { id: string; name: string; shortName: string; code: string; color: string }>(
    TEAMS.map((t) => [t.id, { id: t.id, name: t.name, shortName: t.shortName, code: t.code, color: t.color }]),
  );
  if (customCar || hasCustomEntry(results)) {
    const ct = customTeam(customCar);
    teamsById.set(ct.id, { id: ct.id, name: ct.name, shortName: ct.shortName, code: ct.code, color: ct.color });
    map.set(ct.id, {
      id: ct.id, name: ct.name, shortName: ct.shortName, code: ct.code, color: ct.color,
      points: 0, wins: 0, podiums: 0, bestFinish: 99, rounds: 0,
    });
  }
  for (const round of results) {
    const tables = [round.classification, ...(round.sprintClassification ? [round.sprintClassification] : [])];
    for (const table of tables) {
      const teamRound = new Set<string>();
      for (const row of table) {
        let entry = map.get(row.teamId);
        if (!entry) {
          const t = teamsById.get(row.teamId) ?? (row.teamId === 'custom' ? customTeam(customCar) : undefined);
          if (!t) continue;
          entry = { id: t.id, name: t.name, shortName: t.shortName, code: t.code, color: t.color, points: 0, wins: 0, podiums: 0, bestFinish: 99, rounds: 0 };
          map.set(t.id, entry);
        }
        entry.points += row.points;
        if (row.points > 0) teamRound.add(row.teamId);
        if (row.position === 1 && row.points > 0) entry.wins++;
        if (row.position <= 3 && row.points > 0) entry.podiums++;
        if (row.position < entry.bestFinish) entry.bestFinish = row.position;
      }
      for (const id of teamRound) map.get(id)!.rounds++;
    }
  }
  return [...map.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || b.podiums - a.podiums || a.bestFinish - b.bestFinish || a.name.localeCompare(b.name));
}

export function nextRoundIndex(state: ChampionshipState): number {
  return Math.min(state.roundIndex, TRACKS.length - 1);
}

export function roundForIndex(index: number) {
  return TRACKS[Math.max(0, Math.min(TRACKS.length - 1, index))];
}

export function championshipRecap(state: ChampionshipState): { driver: StandingRow; team: StandingRow; roundsDone: number; totalPoints: number } {
  ensureDevelopment(state);
  const drivers = computeDriverStandings(state.results, state.customCar);
  const teams = computeTeamStandings(state.results, state.customCar);
  const playerIdx = drivers.findIndex((d) => d.id === state.playerDriverId);
  const driver = drivers[Math.max(0, playerIdx)] ?? drivers[0];
  const playerDriver = resolveDriver(state.playerDriverId, state.customCar) ?? DRIVERS[0];
  const teamId = playerDriver.teamId;
  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  const roundsDone = state.results.length;
  const totalPoints = state.results.length * POINTS_SYSTEM.length;
  return { driver, team, roundsDone, totalPoints };
}

void driverTeam;
