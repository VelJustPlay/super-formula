import { describe, expect, it } from 'vitest';
import { championshipRecap, computeDriverStandings, computeTeamStandings, createChampionship, nextRoundIndex, roundForIndex } from '../src/game/championship';
import { DRIVERS, TEAM_MAP } from '../src/data/teams';
import { TRACKS } from '../src/data/tracks';
import { POINTS_SYSTEM, type RoundResult } from '../src/core/storage';

function makeRound(round: number, order: string[]): RoundResult {
  return {
    round,
    trackId: TRACKS[round - 1].id,
    weather: 'dry',
    distanceLabel: 'Short race',
    laps: 10,
    fastestLap: null,
    classification: order.map((driverId, i) => {
      const d = DRIVERS.find((x) => x.id === driverId)!;
      return {
        driverId,
        teamId: d.teamId,
        position: i + 1,
        points: POINTS_SYSTEM[i] ?? 0,
        time: i === 0 ? 600 : 600 + i * 1.5,
        gap: i === 0 ? 'WINNER' : `+${(i * 1.5).toFixed(3)}`,
        bestLap: 90 + i * 0.1,
        laps: 10,
        stops: 1,
        penalties: 0,
        status: 'finished' as const,
      };
    }),
  };
}

describe('championship', () => {
  it('creates a fresh 2026 season with the chosen player', () => {
    const player = DRIVERS[0].id;
    const champ = createChampionship(player, 'weekend', 0.5, 'dry');
    expect(champ.season).toBe(2026);
    expect(champ.roundIndex).toBe(0);
    expect(champ.playerDriverId).toBe(player);
    expect(champ.results).toHaveLength(0);
    expect(roundForIndex(0)).toBe(TRACKS[0]);
    expect(roundForIndex(23)).toBe(TRACKS[23]);
    expect(nextRoundIndex(champ)).toBe(0);
  });

  it('sorts drivers by points and counts wins and podiums', () => {
    const order = DRIVERS.map((d) => d.id);
    const winner = order[0];
    const runnerUp = order[1];
    const reversed = [...order].reverse();
    const results = [makeRound(1, [winner, ...order.slice(1).filter((id) => id !== winner)]), makeRound(2, [winner, runnerUp, ...reversed.filter((id) => id !== winner && id !== runnerUp)])];
    const standings = computeDriverStandings(results);
    expect(standings).toHaveLength(22);
    expect(standings[0].id).toBe(winner);
    expect(standings[0].points).toBe(50);
    expect(standings[0].wins).toBe(2);
    expect(standings[0].podiums).toBe(2);
    expect(standings[1].points).toBeLessThanOrEqual(36);
    expect(standings[1].points).toBeGreaterThan(0);

    const teams = computeTeamStandings(results);
    expect(teams).toHaveLength(11);
    const driverTotal = standings.reduce((sum, r) => sum + r.points, 0);
    const teamTotal = teams.reduce((sum, r) => sum + r.points, 0);
    expect(teamTotal).toBe(driverTotal);
    for (const t of teams) {
      expect(TEAM_MAP[t.id]).toBeDefined();
    }
    const recap = championshipRecap({ ...createChampionship(winner, 'quick', 0.5, 'dry'), results, roundIndex: 2 });
    expect(recap.roundsDone).toBe(2);
    expect(recap.driver.id).toBe(winner);
    expect(recap.team.points).toBeGreaterThan(0);
  });
});
