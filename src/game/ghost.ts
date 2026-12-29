import type { LapGhost } from '../core/storage';

/** Samples per second for a saved Track Time ghost lap. */
export const GHOST_HZ = 10;
/** A ghost lap longer than this (seconds) is not recorded. */
export const MAX_GHOST_LAP = 180;

function clampNum(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Make a compact ghost from lap samples. s[i] is the track progress in metres and d[i]
 * is the lateral offset in metres at i / hz seconds. The last sample is at the lap time.
 */
export function packLapGhost(time: number, hz: number, s: number[], d: number[]): LapGhost {
  const n = Math.min(s.length, d.length);
  const outS: number[] = [];
  const outD: number[] = [];
  for (let i = 0; i < n; i++) {
    outS.push(Math.round(clampNum(s[i], 0, 1e6) * 10) / 10);
    outD.push(Math.round(clampNum(d[i], -100, 100) * 100) / 100);
  }
  return { time: Math.round(time * 1000) / 1000, hz, s: outS, d: outD };
}

/**
 * Ghost pose at t seconds into the lap: track progress s (metres, 0 to lap length)
 * and lateral offset d (metres). After the ghost lap time it waits at the line.
 */
export function ghostPoseAt(g: LapGhost, t: number): { s: number; d: number } {
  const n = Math.min(g.s.length, g.d.length);
  if (n === 0) return { s: 0, d: 0 };
  if (n === 1) return { s: g.s[0], d: g.d[0] };
  const hz = g.hz > 0 ? g.hz : GHOST_HZ;
  if (t >= g.time) return { s: g.s[n - 1], d: g.d[n - 1] };
  const time = clampNum(t, 0, g.time);
  let i = Math.floor(time * hz);
  if (i > n - 2) i = n - 2;
  const t0 = i / hz;
  const t1 = i === n - 2 ? g.time : (i + 1) / hz;
  const frac = t1 > t0 ? clampNum((time - t0) / (t1 - t0), 0, 1) : 0;
  return {
    s: g.s[i] + (g.s[i + 1] - g.s[i]) * frac,
    d: g.d[i] + (g.d[i + 1] - g.d[i]) * frac,
  };
}

/** True when a saved ghost has enough samples to show on track. */
export function isUsableGhost(g: LapGhost | null | undefined): g is LapGhost {
  return !!g
    && Number.isFinite(g.time) && g.time > 1 && g.time <= MAX_GHOST_LAP
    && Number.isFinite(g.hz) && g.hz > 0 && g.hz <= 60
    && g.s.length >= 2 && g.s.length === g.d.length;
}
