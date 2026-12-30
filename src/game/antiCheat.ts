import { buildTrack } from './track';
import type { CustomTrack } from './customTracks';

/**
 * Lap validity checks ("anti-cheat").
 *
 * A Track Time lap counts only when the car stayed inside the physics limits and
 * the lap time is possible for this circuit. These checks do not add penalties.
 */

/** Top speed the physics can reach, in metres per second (about 418 km/h). */
export const ENGINE_TOP_SPEED = 116;
/** A lap does not count when the car reaches this speed or more, in km/h. */
export const LAP_SPEED_LIMIT_KMH = 400;
/** Margin above the physics top speed used by the step movement check, in km/h. */
export const STEP_SPEED_MARGIN_KMH = 10;

/** Highest speed used for the step movement check, in m/s. */
export function speedLimitMs(topSpeed = ENGINE_TOP_SPEED, marginKmh = STEP_SPEED_MARGIN_KMH): number {
  return topSpeed + marginKmh / 3.6;
}

/** True when the fastest speed of the lap is below 400 km/h. */
export function lapSpeedOk(maxSpeedMs: number): boolean {
  return Number.isFinite(maxSpeedMs) && maxSpeedMs < LAP_SPEED_LIMIT_KMH / 3.6;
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
export function minimumLapTimeForCircuit(trackId: string, customTracks?: CustomTrack[] | null, topSpeed = ENGINE_TOP_SPEED): number {
  const key = `${trackId}:${customTracks?.find((t) => t.id === trackId)?.updatedAt ?? 0}:${topSpeed}`;
  const cached = floorCache.get(key);
  if (cached != null) return cached;
  const floor = minimumLapTimeSeconds(buildTrack(trackId, customTracks), topSpeed);
  floorCache.set(key, floor);
  return floor;
}

/**
 * True when the car moved a possible distance in one physics step. This catches a
 * position jump (teleport) that would otherwise give a fake lap time.
 *
 * Check the real distance between two car positions, not the distance along the
 * track: on a tight corner the track distance of a legal step can be larger than
 * the car movement, and the nearest-node projection can snap by one track step.
 */
export function stepDistanceOk(dsMove: number, dt: number, topSpeed = ENGINE_TOP_SPEED): boolean {
  if (!Number.isFinite(dsMove) || !Number.isFinite(dt) || dt <= 0) return false;
  const maxStep = speedLimitMs(topSpeed) * dt * 1.5 + 0.05;
  return Math.abs(dsMove) <= maxStep;
}
