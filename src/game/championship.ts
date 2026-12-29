import { DRIVERS, DRIVER_MAP, TEAMS, TEAM_MAP } from '../data/teams';
import { TRACKS } from '../data/tracks';
import { POINTS_SYSTEM, type ChampionshipState, type RoundResult } from '../core/storage';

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

export function createChampionship(playerDriverId: string, format: 'quick' | 'weekend', distance: number, weatherMode: ChampionshipState['weatherMode']): ChampionshipState {
  return {
    season: 2026,
    roundIndex: 0,
    playerDriverId,
    format,
    distance,
    weatherMode,
    results: [],
    createdAt: Date.now(),
  };
}

export function computeDriverStandings(results: RoundResult[]): StandingRow[] {
  const map = new Map<string, StandingRow>();
  for (const d of DRIVERS) {
    const t = TEAM_MAP[d.teamId];
    map.set(d.id, {
      id: d.id, name: d.name, shortName: d.lastName, code: d.code, color: t.color,
      points: 0, wins: 0, podiums: 0, bestFinish: 99, rounds: 0,
    });
  }
  for (const round of results) {
    const tables = [round.classification, ...(round.sprintClassification ? [round.sprintClassification] : [])];
    for (const table of tables) {
      for (const row of table) {
        const entry = map.get(row.driverId);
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

export function computeTeamStandings(results: RoundResult[]): StandingRow[] {
  const map = new Map<string, StandingRow>();
  for (const t of TEAMS) {
    map.set(t.id, {
      id: t.id, name: t.name, shortName: t.shortName, code: t.code, color: t.color,
      points: 0, wins: 0, podiums: 0, bestFinish: 99, rounds: 0,
    });
  }
  for (const round of results) {
    const tables = [round.classification, ...(round.sprintClassification ? [round.sprintClassification] : [])];
    for (const table of tables) {
      const teamRound = new Set<string>();
      for (const row of table) {
        const entry = map.get(row.teamId);
        if (!entry) continue;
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
  const drivers = computeDriverStandings(state.results);
  const teams = computeTeamStandings(state.results);
  const playerIdx = drivers.findIndex((d) => d.id === state.playerDriverId);
  const driver = drivers[Math.max(0, playerIdx)] ?? drivers[0];
  const teamId = DRIVER_MAP[state.playerDriverId]?.teamId;
  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  const roundsDone = state.results.length;
  const totalPoints = state.results.length * POINTS_SYSTEM.length;
  return { driver, team, roundsDone, totalPoints };
}

