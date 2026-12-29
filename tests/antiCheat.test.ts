import { describe, expect, it } from 'vitest';
import {
  ENGINE_TOP_SPEED,
  SPEED_TOLERANCE_KMH,
  lapSpeedOk,
  lapTimeOk,
  minimumLapTimeSeconds,
  speedLimitMs,
  stepDistanceOk,
} from '../src/game/antiCheat';

function fakeTrack(length: number, speed: number): { L: number; ds: number; speedBase: Float64Array } {
  const ds = 50;
  const count = Math.round(length / ds);
  return { L: length, ds, speedBase: new Float64Array(count).fill(speed) };
}

describe('lap anti-cheat', () => {
  it('rejects speed more than 10 km/h above the car maximum', () => {
    const limit = speedLimitMs();
    expect(limit).toBeCloseTo(ENGINE_TOP_SPEED + SPEED_TOLERANCE_KMH / 3.6, 6);
    expect(lapSpeedOk(ENGINE_TOP_SPEED)).toBe(true);
    expect(lapSpeedOk(limit)).toBe(true);
    expect(lapSpeedOk(limit + 0.05)).toBe(false);
    expect(lapSpeedOk(Number.NaN)).toBe(false);
  });

  it('rejects lap times that are not physically possible for the circuit', () => {
    // 5 km at 100 m/s = 50 s profile. 10% margin makes the floor 45 s.
    const track = fakeTrack(5000, 100);
    const floor = minimumLapTimeSeconds(track);
    expect(floor).toBeGreaterThan(44);
    expect(floor).toBeLessThan(46);
    expect(lapTimeOk(floor + 0.1, track)).toBe(true);
    expect(lapTimeOk(floor - 0.1, track)).toBe(false);
    // A circuit cannot be driven faster than its length divided by top speed.
    const fast = fakeTrack(5000, 500);
    expect(minimumLapTimeSeconds(fast)).toBeCloseTo(5000 / ENGINE_TOP_SPEED, 6);
    expect(lapTimeOk(5000 / ENGINE_TOP_SPEED - 1, fast)).toBe(false);
  });

  it('flags a position or progress jump in one physics step', () => {
    const dt = 1 / 120;
    expect(stepDistanceOk(ENGINE_TOP_SPEED * dt, dt)).toBe(true);
    expect(stepDistanceOk(0, dt)).toBe(true);
    // Moving 200 m/s worth of track in one step is a teleport.
    expect(stepDistanceOk(200 * dt, dt)).toBe(false);
    expect(stepDistanceOk(Number.NaN, dt)).toBe(false);
  });
});
