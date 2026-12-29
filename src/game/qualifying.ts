import { DRIVERS, DRIVER_MAP, TEAM_MAP, teamPaceFactor } from '../data/teams';
import type { Track } from './track';
import type { Difficulty } from '../core/storage';
import { gaussian, seededRng, shuffle } from '../core/rng';
import { clamp } from '../core/format';
import { type Compound, tyrePaceMultiplier } from './tyres';
import type { QualiPlanEntry, QualiRow, Weather } from './types';

export function difficultyPaceFactor(difficulty: Difficulty): number {
  switch (difficulty) {
    case 'kids':
      return 0.86;
    case 'rookie':
      return 0.93;
    case 'pro':
      return 0.958;
    case 'legend':
      return 0.981;
  }
}

/** Deterministic theoretical qualifying pace (no random noise). */
export function theoreticalLapTime(track: Track, driverId: string, difficulty: Difficulty, wetness: number, compound?: Compound): number {
  const driver = DRIVER_MAP[driverId] ?? DRIVERS[0];
  const team = TEAM_MAP[driver.teamId];
  const tyre: Compound = compound ?? (wetness > 0.4 ? 'I' : 'S');
  const factor =
    teamPaceFactor(team.id) *
    (1 - driver.delta * 0.011) *
    difficultyPaceFactor(difficulty) *
    tyrePaceMultiplier(tyre, 0, wetness);
  return track.predictLapTime(factor);
}

/** Simulated single-lap time with driver/track noise. */
export function simulatedLapTime(track: Track, driverId: string, difficulty: Difficulty, wetness: number, seed: string, noiseScale = 1): number {
  const rng = seededRng(seed + driverId);
  const driver = DRIVER_MAP[driverId] ?? DRIVERS[0];
  const team = TEAM_MAP[driver.teamId];
  const tyre: Compound = wetness > 0.4 ? 'I' : 'S';
  const base = track.predictLapTime(
    teamPaceFactor(team.id) * (1 - driver.delta * 0.011) * difficultyPaceFactor(difficulty) * tyrePaceMultiplier(tyre, 0, wetness),
  );
  const consistency = 0.85 + (100 - driver.rating) * 0.012;
  const noise = gaussian(rng) * 0.16 * noiseScale * consistency;
  const teamTrackBonus = ((team.paceDelta * 1000 * (driver.rating % 7)) % 3) * 0.012 * noiseScale;
  return base + noise + teamTrackBonus;
}

/** Simulated qualifying classification for a quick race grid or sprint grid. */
export function simulateStartingGrid(track: Track, weather: Weather, difficulty: Difficulty, seed: string): { order: string[]; times: Record<string, number> } {
  const wetness = weather === 'wet' ? 0.9 : 0;
  const rng = seededRng('grid-' + seed + track.def.id);
  const times: Record<string, number> = {};
  for (const d of DRIVERS) {
    const t1 = simulatedLapTime(track, d.id, difficulty, wetness, seed + '-a', 1);
    const t2 = simulatedLapTime(track, d.id, difficulty, wetness, seed + '-b', 0.65) - 0.06;
    times[d.id] = Math.min(t1, t2);
  }
  // A small grid shake-up so every quick race feels different.
  const order = [...DRIVERS].map((d) => d.id);
  shuffle(order, rng);
  order.sort((a, b) => times[a] - times[b] + (rng() - 0.5) * 0.035);
  return { order, times };
}

/** Create the simulated running order for one qualifying segment. */
export function createQualiPlan(
  track: Track,
  activeDrivers: string[],
  weather: Weather,
  difficulty: Difficulty,
  segment: 0 | 1 | 2,
  duration: number,
  seed: string,
  playerDriverId: string,
): QualiPlanEntry[] {
  const wetness = weather === 'wet' ? 0.9 : 0;
  const improve = segment === 0 ? 0 : segment === 1 ? 0.14 : 0.24;
  const plan: QualiPlanEntry[] = [];
  for (const driverId of activeDrivers) {
    if (driverId === playerDriverId) continue;
    const rng = seededRng(`quali-${track.def.id}-${segment}-${seed}-${driverId}`);
    const driver = DRIVER_MAP[driverId];
    if (!driver) continue;
    const baseT = simulatedLapTime(track, driverId, difficulty, wetness, seed + '-q' + segment, 0.9) - improve;
    const firstAt = duration * (0.16 + rng() * 0.22);
    const secondAt = clamp(firstAt + duration * (0.26 + rng() * 0.16), firstAt + 8, duration - 7);
    const firstTime = baseT + 0.08 + rng() * 0.32;
    const secondTime = baseT - 0.02 + (rng() - 0.45) * 0.22;
    const thirdAt = clamp(secondAt + duration * 0.14, secondAt + 6, duration - 4);
    const attempts = [
      { at: firstAt, time: firstTime },
      { at: secondAt, time: secondTime },
    ];
    // The leading contenders usually get a late third run in Q3.
    if (segment === 2 && rng() < 0.45) {
      attempts.push({ at: thirdAt, time: baseT - 0.05 + (rng() - 0.5) * 0.18 });
    }
    // Occasional scruffy lap for lower-rated drivers.
    if (driver.rating < 82 && rng() < 0.18) {
      attempts[0].time += 0.45 + rng() * 0.4;
    }
    const best = Math.min(...attempts.map((a) => a.time));
    plan.push({ driverId, attempts, best });
  }
  return plan;
}

/** Build sorted rows from a plan and an optional physical player time. */
export function rankQualiRows(
  activeDrivers: string[],
  plan: QualiPlanEntry[],
  playerDriverId: string,
  playerBest: number | null,
  laps: Record<string, number> = {},
): QualiRow[] {
  const times: Record<string, number | null> = {};
  const planMap = new Map(plan.map((p) => [p.driverId, p]));
  for (const id of activeDrivers) {
    times[id] = id === playerDriverId ? playerBest : (planMap.get(id)?.best ?? null);
  }
  const sorted = [...activeDrivers].sort((a, b) => {
    const ta = times[a];
    const tb = times[b];
    if (ta == null && tb == null) return a.localeCompare(b);
    if (ta == null) return 1;
    if (tb == null) return -1;
    return ta - tb;
  });
  const best = sorted.length && times[sorted[0]] != null ? (times[sorted[0]] as number) : null;
  return sorted.map((id, index) => {
    const driver = DRIVER_MAP[id];
    const t = times[id];
    return {
      driverId: id,
      teamId: driver?.teamId ?? '',
      position: index + 1,
      bestLap: t,
      gap: t != null && best != null ? t - best : null,
      laps: laps[id] ?? 0,
    };
  });
}

/**
 * Fast-forward the rest of a qualifying session if the player has been eliminated.
 * Returns the final grid order (driver IDs, P1 first). The player's position is preserved.
 */
export function completeGridAfterElimination(
  track: Track,
  weather: Weather,
  difficulty: Difficulty,
  seed: string,
  playerDriverId: string,
  currentSegment: 0 | 1 | 2,
  currentRows: QualiRow[],
  currentTimes: Record<string, number | null>,
): { order: string[]; times: Record<string, number | null> } {
  const wetness = weather === 'wet' ? 0.9 : 0;
  const times: Record<string, number | null> = { ...currentTimes };
  const cutAfter = currentSegment === 0 ? 16 : 10;
  const advancing = currentRows.slice(0, cutAfter).map((r) => r.driverId);
  const eliminated = currentRows.slice(cutAfter).map((r) => r.driverId);
  let remaining = advancing;
  for (let seg = currentSegment + 1; seg <= 2; seg++) {
    const improve = seg === 1 ? 0.14 : 0.24;
    const nextTimes: { id: string; t: number }[] = [];
    for (const id of remaining) {
      const rng = seededRng(`ff-${track.def.id}-${seg}-${seed}-${id}`);
      const base = simulatedLapTime(track, id, difficulty, wetness, seed + '-ff' + seg, 0.8) - improve + (rng() - 0.5) * 0.1;
      const prev = times[id] ?? Infinity;
      const t = Math.min(prev, base);
      times[id] = t;
      nextTimes.push({ id, t });
    }
    nextTimes.sort((a, b) => a.t - b.t);
    const advanceCount = seg === 1 ? 10 : nextTimes.length;
    remaining = nextTimes.slice(0, advanceCount).map((x) => x.id);
  }
  // Final grid: Q3 participants by their best time, then eliminated groups by their last segment time.
  const q3 = remaining;
  const rest = currentRows.map((r) => r.driverId).filter((id) => !q3.includes(id));
  const orderedQ3 = [...q3].sort((a, b) => (times[a] ?? Infinity) - (times[b] ?? Infinity));
  // Rest keeps their segment classification (Q2 eliminated stay ahead of Q1 eliminated).
  const finalOrder = [...orderedQ3, ...rest];
  void eliminated;
  void playerDriverId;
  return { order: finalOrder, times };
}

export const QUALI_DURATIONS = [150, 115, 90];
export const QUALI_CUT_LINES = [16, 10, 0];
