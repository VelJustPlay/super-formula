import { buildTrack } from './track';

/**
 * Lap validity checks ("anti-cheat").
 *
 * A Track Time lap counts only when the car stayed inside the physics limits and
 * the lap time is possible for this circuit. These checks do not add penalties.
 */

/** Top speed the physics can reach, in metres per second (about 418 km/h). */
export const ENGINE_TOP_SPEED = 116;
/** A car may be at most this much faster than its real maximum before the lap stops counting. */
export const SPEED_TOLERANCE_KMH = 10;

/** Highest allowed speed in m/s, including the 10 km/h tolerance. */
export function speedLimitMs(topSpeed = ENGINE_TOP_SPEED, toleranceKmh = SPEED_TOLERANCE_KMH): number {
  return topSpeed + toleranceKmh / 3.6;
}

/** True when the fastest speed of the lap is within the car's limit plus 10 km/h. */
export function lapSpeedOk(maxSpeedMs: number, topSpeed = ENGINE_TOP_SPEED): boolean {
  return Number.isFinite(maxSpeedMs) && maxSpeedMs <= speedLimitMs(topSpeed) + 1e-6;
}

export interface TrackForLapCheck {
  L: number;
  ds: number;
  speedBase: ArrayLike<number>;
}

/**
 * Fastest physically possible lap time for a circuit, in seconds.
 *
 * It comes from two limits:
 * 1. The car cannot cover the lap faster than its top speed.
 * 2. The cornering and braking speed profile of the track, made 10% faster to
 *    allow for a perfect driver, overtake boost and car setup. A real lap is
 *    never faster than this.
 */
export function minimumLapTimeSeconds(track: TrackForLapCheck, topSpeed = ENGINE_TOP_SPEED): number {
  const absoluteFloor = track.L / topSpeed;
  let profileTime = 0;
  if (track.ds > 0 && track.speedBase && track.speedBase.length > 0) {
    for (let i = 0; i < track.speedBase.length; i++) {
      const v = Number(track.speedBase[i]);
      if (Number.isFinite(v) && v > 0) profileTime += track.ds / Math.max(v, 5);
    }
  }
  const profileFloor = profileTime > 0 ? profileTime * 0.9 : 0;
  return Math.max(absoluteFloor, profileFloor, 15);
}

/** True when the lap time is physically possible on this circuit. */
export function lapTimeOk(lapTimeSeconds: number, track: TrackForLapCheck, topSpeed = ENGINE_TOP_SPEED): boolean {
  if (!Number.isFinite(lapTimeSeconds) || lapTimeSeconds <= 0) return false;
  return lapTimeSeconds >= minimumLapTimeSeconds(track, topSpeed) - 1e-6;
}

const floorCache = new Map<string, number>();

/** Cached minimum lap time (seconds) for a circuit id, built from its real speed profile. */
export function minimumLapTimeForCircuit(trackId: string, topSpeed = ENGINE_TOP_SPEED): number {
  const cached = floorCache.get(trackId);
  if (cached != null) return cached;
  const floor = minimumLapTimeSeconds(buildTrack(trackId), topSpeed);
  floorCache.set(trackId, floor);
  return floor;
}

/**
 * True when the car moved a possible distance in one physics step. This catches a
 * position or progress jump (teleport) that would otherwise give a fake lap time.
 */
export function stepDistanceOk(dsMove: number, dt: number, topSpeed = ENGINE_TOP_SPEED): boolean {
  if (!Number.isFinite(dsMove) || !Number.isFinite(dt) || dt <= 0) return false;
  const maxStep = speedLimitMs(topSpeed) * dt * 1.5 + 0.05;
  return Math.abs(dsMove) <= maxStep;
}
