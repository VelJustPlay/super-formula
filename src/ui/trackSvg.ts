import { buildTrack } from '../game/track';
import type { CustomTrack } from '../game/customTracks';

export interface TrackPath {
  path: string;
  startX: number;
  startY: number;
  aspect: number;
}

const cache = new Map<string, TrackPath>();

/** Normalised SVG path of the circuit centreline, fitted into a 200×120 viewBox. */
export function trackPath(trackId: string, width = 200, height = 120, pad = 10, customTracks?: CustomTrack[]): TrackPath {
  const stamp = customTracks?.find((t) => t.id === trackId)?.updatedAt ?? 0;
  const key = `${trackId}-${stamp}-${width}-${height}-${pad}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const T = buildTrack(trackId, customTracks);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < T.N; i += 2) {
    if (T.x[i] < minX) minX = T.x[i];
    if (T.x[i] > maxX) maxX = T.x[i];
    if (T.y[i] < minY) minY = T.y[i];
    if (T.y[i] > maxY) maxY = T.y[i];
  }
  const rawW = maxX - minX || 1;
  const rawH = maxY - minY || 1;
  const scale = Math.min((width - 2 * pad) / rawW, (height - 2 * pad) / rawH);
  const ox = (width - rawW * scale) / 2 - minX * scale;
  const oy = (height - rawH * scale) / 2 - minY * scale;
  let d = '';
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < T.N; i += 2) {
    const x = T.x[i] * scale + ox;
    const y = T.y[i] * scale + oy;
    if (i === 0) { d += `M${x.toFixed(1)} ${y.toFixed(1)}`; sx = x; sy = y; }
    else d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += 'Z';
  const result: TrackPath = { path: d, startX: sx, startY: sy, aspect: rawW / rawH };
  cache.set(key, result);
  return result;
}

export function trackSvg(trackId: string, extraClass = '', animated = false, customTracks?: CustomTrack[]): string {
  const p = trackPath(trackId, 200, 120, 10, customTracks);
  const motion = animated
    ? `<circle class="track-comet" r="2.6"><animateMotion dur="6.5s" repeatCount="indefinite" path="${p.path}"/></circle>`
    : '';
  return `<svg class="track-map-svg ${extraClass}" viewBox="0 0 200 120" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <path class="track-shadow" d="${p.path}"/>
    <path class="track-glow" d="${p.path}"/>
    <path class="track-line" d="${p.path}"/>
    <circle class="track-start-dot" cx="${p.startX.toFixed(1)}" cy="${p.startY.toFixed(1)}" r="2.6"/>
    ${motion}
  </svg>`;
}
