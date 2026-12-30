import { clamp, mod, wrapAngle } from '../core/format';
import { seededRng } from '../core/rng';
import { ENGINE_TOP_SPEED } from './antiCheat';
import type { Track } from './track';

/** Car lateral-grip constants. The player car and the rival cars use the same values. */
export const CAR_LAT_A = 28.5;
export const CAR_LAT_B = 0.0026;

/** Rivals use one line in the race and a separate, more aggressive line in qualifying. */
export type AiLineMode = 'race' | 'quali';

/** One rival driver's personal racing line: corner style, centre bias and a slow weave. */
export interface AiLine {
  /** Whether this is the driver's race line or their qualifying line. */
  mode: AiLineMode;
  /** How much of the standard racing line the driver uses. */
  scale: number;
  /** Small constant offset from the standard line (m). */
  bias: number;
  /** Slow side-to-side change over the lap (m). */
  weave: number;
  phase: number;
  /** Number of slow weaves in one lap. */
  waves: number;
  /** How strongly this driver cuts to the inside of a corner. */
  apex: number;
  /** Smoothing radius of the corner cuts in track nodes. */
  smooth: number;
  /** Prepared offsets for one circuit, or null before the line is prepared. */
  offsets: Float64Array | null;
  /** Curvature of the prepared line at each track node, or null before it is prepared. */
  kappa: Float64Array | null;
}

/** Stable seed for one driver's race line or qualifying line at one circuit. */
export function rivalLineSeed(trackId: string, driverId: string, mode: AiLineMode): string {
  return `rival-line-v2:${trackId}:${driverId}:${mode}`;
}

/**
 * Build a different, stable line for each driver and session type.
 * Race lines are wider and use the whole road; qualifying lines cut the apex harder
 * and stay closer to the ideal line for one fast lap.
 */
export function createAiLine(seed: string, mode: AiLineMode = 'race'): AiLine {
  const rng = seededRng(`${mode}:${seed}`);
  if (mode === 'quali') {
    return {
      mode,
      scale: 0.48 + rng() * 0.34,
      bias: (rng() - 0.5) * 0.8,
      weave: 0.08 + rng() * 0.30,
      phase: rng() * Math.PI * 2,
      waves: 2 + Math.floor(rng() * 3),
      apex: 0.78 + rng() * 0.34,
      smooth: 3 + Math.floor(rng() * 5),
      offsets: null,
      kappa: null,
    };
  }
  return {
    mode,
    scale: 0.32 + rng() * 0.38,
    bias: (rng() - 0.5) * 1.3,
    weave: 0.14 + rng() * 0.46,
    phase: rng() * Math.PI * 2,
    waves: 2 + Math.floor(rng() * 4),
    apex: 0.62 + rng() * 0.42,
    smooth: 3 + Math.floor(rng() * 6),
    offsets: null,
    kappa: null,
  };
}

/**
 * Prepare a driver's line for one circuit. The line adds a corner-cut term based on
 * the real curvature, so every driver turns in at a different point and cuts the apex
 * by a different amount. A short smooth keeps the car's path gentle.
 */
export function prepareAiLine(line: AiLine, track: Track): AiLine {
  const { N, L, halfW } = track;
  const raw = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const corner = clamp(track.kappa[i] * 30, -1, 1);
    raw[i] = track.racingD[i] * line.scale + corner * line.apex * halfW[i];
  }
  const r = Math.max(1, Math.round(line.smooth));
  let src = raw;
  for (let pass = 0; pass < 2; pass++) {
    const dst = new Float64Array(N);
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[(k + N) % N];
    for (let i = 0; i < N; i++) {
      dst[i] = sum / (r * 2 + 1);
      sum += src[(i + r + 1) % N] - src[(i - r + N) % N];
    }
    src = dst;
  }
  const offsets = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const s = i * track.ds;
    const wave = line.weave * Math.sin((Math.PI * 2 * line.waves * s) / L + line.phase);
    offsets[i] = clamp(src[i] + line.bias + wave, -halfW[i] * 0.72, halfW[i] * 0.72);
  }
  // Curvature of this prepared path. The driver can use the grip that the real
  // corner-cut line allows, not just the centreline curvature.
  const px = new Float64Array(N);
  const py = new Float64Array(N);
  const heading = new Float64Array(N);
  const segLen = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    px[i] = track.x[i] + track.nx[i] * offsets[i];
    py[i] = track.y[i] + track.ny[i] * offsets[i];
  }
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const b = (i - 1 + N) % N;
    segLen[i] = Math.hypot(px[j] - px[i], py[j] - py[i]);
    heading[i] = Math.atan2(py[j] - py[b], px[j] - px[b]);
  }
  let kappa = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const len = Math.max(0.5, (segLen[i] + segLen[j]) * 0.5);
    kappa[i] = wrapAngle(heading[j] - heading[i]) / len;
  }
  // Light two-node smooth removes single-node noise from the geometry.
  for (let pass = 0; pass < 2; pass++) {
    const dst = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      dst[i] = (kappa[(i - 2 + N) % N] + kappa[(i - 1 + N) % N] + kappa[i] + kappa[(i + 1) % N] + kappa[(i + 2) % N]) / 5;
    }
    kappa = dst;
  }
  return { ...line, offsets, kappa };
}

/** Lateral offset (m) of a driver's own line at distance s along the lap. */
export function aiLineOffsetAt(line: AiLine, track: Track, s: number): number {
  if (line.offsets && line.offsets.length === track.N) {
    const u = mod(s, track.L) / track.ds;
    const i0 = Math.floor(u) % track.N;
    const i1 = (i0 + 1) % track.N;
    const t = u - Math.floor(u);
    const d = line.offsets[i0] + (line.offsets[i1] - line.offsets[i0]) * t;
    const maxD = track.halfWidthAt(s) * 0.72;
    return clamp(d, -maxD, maxD);
  }
  const base = track.racingOffsetAt(s) * line.scale;
  const wave = line.weave * Math.sin((Math.PI * 2 * line.waves * s) / track.L + line.phase);
  const maxD = track.halfWidthAt(s) * 0.72;
  const corner = clamp(track.kappa[Math.floor(mod(s, track.L) / track.ds) % track.N] * 30, -1, 1);
  return clamp(base + line.bias + wave + corner * line.apex * track.halfWidthAt(s), -maxD, maxD);
}

/**
 * Fastest speed at which the car can hold this corner with its current grip.
 * This uses the same lateral-grip equation as the car physics.
 */
export function cornerSpeedAt(track: Track, s: number, gripMult: number, lineKappa: Float64Array | null = null): number {
  const i = Math.floor(mod(s, track.L) / track.ds) % track.N;
  // Use the real corner curvature, not the heavily smoothed track shape. Look one node
  // each side too, so a sharp corner between two plan points is never missed. When a
  // prepared driver line is given, use the curvature of that line instead.
  const source = lineKappa && lineKappa.length === track.N ? lineKappa : track.kappa;
  let kappa = 0;
  for (let w = -1; w <= 1; w++) {
    kappa = Math.max(kappa, Math.abs(source[(i + w + track.N) % track.N]));
  }
  // A small reserve for the steering response and for small line changes.
  kappa *= 1.04;
  const denom = kappa - CAR_LAT_B * gripMult;
  if (denom <= 1e-6) return ENGINE_TOP_SPEED;
  return Math.min(ENGINE_TOP_SPEED, Math.sqrt((CAR_LAT_A * gripMult) / denom));
}
