import { TRACKS, TRACK_MAP, type TrackDef, type TrackTheme } from '../data/tracks';

/**
 * Private player maps. They live only in this browser's saved data and are never uploaded.
 * Map coordinates are metres in a local editor frame (x: 0..1000, y: 0..640).
 */
export interface CustomTrack {
  id: string;
  name: string;
  coords: [number, number][];
  halfWidth: number;
  runoff: number;
  runoffStyle: 'asphalt' | 'gravel' | 'mixed';
  laps: number;
  theme: TrackTheme;
  createdAt: number;
  updatedAt: number;
}

export const CUSTOM_TRACK_PREFIX = 'custom-';
export const MAP_EDITOR_WIDTH = 1000;
export const MAP_EDITOR_HEIGHT = 640;
export const MAP_MIN_LENGTH = 1400;
export const MAP_MAX_LENGTH = 20000;
export const MAP_MIN_POINTS = 4;

export const RUNOFF_STYLES: { id: CustomTrack['runoffStyle']; label: string; desc: string }[] = [
  { id: 'mixed', label: 'Mixed', desc: 'Asphalt inside corners and gravel traps outside, like a permanent circuit.' },
  { id: 'gravel', label: 'Gravel', desc: 'Gravel traps around the outside of the corners.' },
  { id: 'asphalt', label: 'Asphalt', desc: 'Painted asphalt run-off and close barriers, like a street circuit.' },
];

export const MAP_THEMES: { id: TrackTheme; label: string }[] = [
  { id: 'park', label: 'Parkland' },
  { id: 'forest', label: 'Forest' },
  { id: 'desert', label: 'Desert' },
  { id: 'marina', label: 'Marina' },
  { id: 'airfield', label: 'Airfield' },
  { id: 'mountain', label: 'Mountain' },
  { id: 'urban', label: 'Urban' },
];

export function isCustomTrackId(id: string): boolean {
  return id.startsWith(CUSTOM_TRACK_PREFIX);
}

/** Round coordinates into a clean, finite list. */
export function cleanMapPoints(points: unknown): [number, number][] {
  if (!Array.isArray(points)) return [];
  const out: [number, number][] = [];
  for (const p of points) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const x = Number(p[0]);
    const y = Number(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push([Math.round(x), Math.round(y)]);
  }
  return out;
}

export function polygonLength(coords: [number, number][]): number {
  let len = 0;
  for (let i = 0; i < coords.length; i++) {
    const a = coords[i];
    const b = coords[(i + 1) % coords.length];
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return len;
}

/**
 * Turn a map around so it is driven the other way. The first point (the start line
 * or the flag of an open kit) stays where it is.
 */
export function reverseMapPoints(coords: [number, number][]): [number, number][] {
  if (coords.length < 3) return coords.map(([x, y]) => [x, y] as [number, number]);
  const out: [number, number][] = [[coords[0][0], coords[0][1]]];
  for (let i = coords.length - 1; i >= 1; i--) out.push([coords[i][0], coords[i][1]]);
  return out;
}

/** Flip a map left to right about the centre of its own outline. Points stay in the drawing area. */
export function mirrorMapPoints(coords: [number, number][]): [number, number][] {
  if (!coords.length) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  for (const [x] of coords) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  const sum = minX + maxX;
  return coords.map(([x, y]) => [sum - x, y] as [number, number]);
}

function segmentsCross(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean {
  const orient = (p: [number, number], q: [number, number], r: [number, number]): number =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return (o1 > 0) !== (o2 > 0) && (o3 > 0) !== (o4 > 0);
}

/**
 * Call `visit` for every pair of non-neighbouring edges that could touch. Edges are put in a
 * coarse grid first, so big maps with hundreds of points stay fast to check.
 */
function eachNearbyEdgePair(
  coords: [number, number][],
  pad: number,
  cellSize: number,
  visit: (i: number, j: number) => boolean | void,
): boolean {
  const n = coords.length;
  const cell = Math.max(1, cellSize);
  const grid = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const a = coords[i];
    const b = coords[(i + 1) % n];
    const x0 = Math.floor((Math.min(a[0], b[0]) - pad) / cell);
    const x1 = Math.floor((Math.max(a[0], b[0]) + pad) / cell);
    const y0 = Math.floor((Math.min(a[1], b[1]) - pad) / cell);
    const y1 = Math.floor((Math.max(a[1], b[1]) + pad) / cell);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = `${cx},${cy}`;
        const list = grid.get(key);
        if (list) list.push(i);
        else grid.set(key, [i]);
      }
    }
  }
  const seen = new Set<number>();
  for (const list of grid.values()) {
    for (let p = 0; p < list.length; p++) {
      for (let q = p + 1; q < list.length; q++) {
        let i = list[p];
        let j = list[q];
        if (j < i) { const t = i; i = j; j = t; }
        if (j - i <= 1 || (i === 0 && j === n - 1)) continue;
        const key = i * n + j;
        if (seen.has(key)) continue;
        seen.add(key);
        if (visit(i, j) === true) return true;
      }
    }
  }
  return false;
}

function scanCross(coords: [number, number][], onHit: (i: number, j: number) => boolean | void): boolean {
  const n = coords.length;
  if (n < 4) return false;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = coords[i];
    const b = coords[(i + 1) % n];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const cell = Math.max(12, total / n * 2);
  return eachNearbyEdgePair(coords, 0, cell, (i, j) =>
    segmentsCross(coords[i], coords[(i + 1) % n], coords[j], coords[(j + 1) % n]) ? onHit(i, j) : undefined,
  );
}

/** True when two non-neighbouring edges of the map cross each other. */
export function mapSelfIntersects(coords: [number, number][]): boolean {
  return scanCross(coords, () => true);
}

/** Closest points on two line segments: distance and the position (0..1) on each. */
function closestOnSegments(
  a: [number, number], b: [number, number], c: [number, number], d: [number, number],
): { dist: number; s: number; t: number } {
  const ux = b[0] - a[0], uy = b[1] - a[1];
  const vx = d[0] - c[0], vy = d[1] - c[1];
  const wx = a[0] - c[0], wy = a[1] - c[1];
  const A = ux * ux + uy * uy;
  const B = ux * vx + uy * vy;
  const C = vx * vx + vy * vy;
  const D = ux * wx + uy * wy;
  const E = vx * wx + vy * wy;
  const det = A * C - B * B;
  let s = det > 1e-9 ? Math.max(0, Math.min(1, (B * E - C * D) / det)) : 0;
  let t = (B * s + E) / (C || 1);
  if (t < 0) {
    t = 0;
    s = Math.max(0, Math.min(1, -D / (A || 1)));
  } else if (t > 1) {
    t = 1;
    s = Math.max(0, Math.min(1, (B - D) / (A || 1)));
  }
  const px = a[0] + ux * s, py = a[1] + uy * s;
  const qx = c[0] + vx * t, qy = c[1] + vy * t;
  return { dist: Math.hypot(px - qx, py - qy), s, t };
}

/**
 * True when two different parts of the lap are too close in space. Close points that are
 * also close along the lap are just one continuous piece of road (a smooth curve), so they
 * are not flagged. This lets a curve use short point spacing without false errors.
 */
function scanTooClose(
  coords: [number, number][],
  clearance: number,
  onHit: (i: number, j: number) => boolean | void,
): boolean {
  const n = coords.length;
  if (n < 6) return false;
  const len: number[] = [];
  const cum: number[] = [0];
  for (let i = 0; i < n; i++) {
    const a = coords[i];
    const b = coords[(i + 1) % n];
    len.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
    cum.push(cum[i] + len[i]);
  }
  const total = cum[n];
  return eachNearbyEdgePair(coords, clearance, clearance, (i, j) => {
    const a = coords[i];
    const b = coords[(i + 1) % n];
    const c = coords[j];
    const d = coords[(j + 1) % n];
    const near = closestOnSegments(a, b, c, d);
    if (near.dist >= clearance) return;
    const posI = cum[i] + near.s * len[i];
    const posJ = cum[j] + near.t * len[j];
    const along = posJ - posI;
    const lapGap = Math.min(along, total - along);
    // The two close points are neighbours along the road: this is one smooth curve.
    if (lapGap < clearance) return;
    return onHit(i, j);
  });
}

export function mapSectionsTooClose(coords: [number, number][], clearance: number): boolean {
  return scanTooClose(coords, clearance, () => true);
}

export interface MapFaults {
  /** Edge start indexes that cross another edge. */
  cross: number[];
  /** Edge start indexes that come too close to another part of the lap. */
  close: number[];
}

/**
 * Find the parts of a broken map: the edges that cross each other and the edges
 * that are too close together. The editor uses this to paint the faults in red.
 */
export function mapFaults(coords: [number, number][], clearance: number): MapFaults {
  const cross = new Set<number>();
  const close = new Set<number>();
  scanCross(coords, (i, j) => { cross.add(i); cross.add(j); });
  scanTooClose(coords, clearance, (i, j) => { close.add(i); close.add(j); });
  const sorted = (set: Set<number>): number[] => [...set].sort((a, b) => a - b);
  return { cross: sorted(cross), close: sorted(close) };
}

export interface MapCheck {
  ok: boolean;
  error: string;
  length: number;
  corners: number;
}

/** Check a map before it is saved. Gives a clear reason when it cannot be driven. */
export function validateMap(coords: [number, number][], halfWidth: number): MapCheck {
  const len = Math.round(polygonLength(coords) * 0.96);
  const corners = countCorners(coords);
  if (coords.length < MAP_MIN_POINTS) return { ok: false, error: `Add at least ${MAP_MIN_POINTS} points to make a closed circuit.`, length: 0, corners: 0 };
  for (const [x, y] of coords) {
    if (x < 30 || x > MAP_EDITOR_WIDTH - 30 || y < 30 || y > MAP_EDITOR_HEIGHT - 30) {
      return { ok: false, error: 'Move every point inside the drawing area.', length: 0, corners: 0 };
    }
  }
  if (len < MAP_MIN_LENGTH) return { ok: false, error: `The circuit is too short (${len} m). Make it at least ${MAP_MIN_LENGTH} m long.`, length: len, corners };
  if (len > MAP_MAX_LENGTH) return { ok: false, error: `The circuit is too long (${len} m). Keep it under ${MAP_MAX_LENGTH} m.`, length: len, corners };
  if (mapSelfIntersects(coords)) return { ok: false, error: 'The track crosses itself. Move a point so the circuit does not cross.', length: len, corners };
  if (mapSectionsTooClose(coords, halfWidth * 2 + 22)) {
    return { ok: false, error: 'Two parts of the track are too close together. Leave room for the run-off and barriers.', length: len, corners };
  }
  return { ok: true, error: '', length: len, corners };
}

/** Count clear direction changes in the map outline (editor points and the smoothed corners they make). */
export function countCorners(coords: [number, number][]): number {
  const n = coords.length;
  if (n < 3) return 0;
  let corners = 0;
  for (let i = 0; i < n; i++) {
    const a = coords[(i - 1 + n) % n];
    const b = coords[i];
    const c = coords[(i + 1) % n];
    const v1x = b[0] - a[0], v1y = b[1] - a[1];
    const v2x = c[0] - b[0], v2y = c[1] - b[1];
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1 || l2 < 1) continue;
    const angle = Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2))));
    if (angle > 0.32) corners += 1;
  }
  return corners * 2;
}

export function normalizeCustomTrack(input: Partial<CustomTrack>): CustomTrack | null {
  if (!input || typeof input.id !== 'string' || !isCustomTrackId(input.id)) return null;
  const coords = cleanMapPoints(input.coords);
  const halfWidth = Math.min(9.5, Math.max(4.8, Number.isFinite(input.halfWidth) ? Number(input.halfWidth) : 6.5));
  const runoff = Math.min(7.5, Math.max(1.4, Number.isFinite(input.runoff) ? Number(input.runoff) : 3.8));
  const name = (typeof input.name === 'string' ? input.name : '').replace(/\s+/g, ' ').trim().slice(0, 28) || 'My circuit';
  const laps = Math.min(80, Math.max(3, Math.round(Number(input.laps) || 12)));
  const theme: TrackTheme = MAP_THEMES.some((t) => t.id === input.theme) ? input.theme as TrackTheme : 'park';
  const runoffStyle: CustomTrack['runoffStyle'] = RUNOFF_STYLES.some((s) => s.id === input.runoffStyle) ? input.runoffStyle as CustomTrack['runoffStyle'] : 'mixed';
  const now = Date.now();
  return {
    id: input.id,
    name,
    coords,
    halfWidth,
    runoff,
    runoffStyle,
    laps,
    theme,
    createdAt: Number.isFinite(input.createdAt) ? Number(input.createdAt) : now,
    updatedAt: Number.isFinite(input.updatedAt) ? Number(input.updatedAt) : now,
  };
}

/** Build a full circuit definition from a private map. Track.getTrack points are stored in metres. */
export function customTrackDef(track: CustomTrack): TrackDef {
  const length = Math.round(polygonLength(track.coords) * 0.96);
  const corners = Math.max(4, countCorners(track.coords));
  return {
    id: track.id,
    round: 0,
    gpName: track.name,
    shortName: track.name.length > 18 ? `${track.name.slice(0, 17)}…` : track.name,
    circuitName: 'Private custom circuit',
    city: 'Your map',
    country: 'Private gallery',
    countryCode: 'MAP',
    flag: '🏁',
    length,
    laps: track.laps,
    corners,
    lapRecord: null,
    sprint: false,
    night: false,
    theme: track.theme,
    halfWidth: track.halfWidth,
    runoff: track.runoff,
    runoffStyle: track.runoffStyle,
    abrasion: 1.0,
    date: 'PRIVATE',
    blurb: 'A private circuit built in Map Builder. It is saved on this device only and nobody else can see it.',
    isCustom: true,
    customGeometry: track.coords.map(([x, y]) => [x, y] as [number, number]),
    customUpdatedAt: track.updatedAt,
  };
}

/** Resolve a track id against the real calendar and the player's private maps. */
export function resolveTrackDef(id: string, customTracks?: CustomTrack[] | null): TrackDef | null {
  const real = TRACK_MAP[id];
  if (real) return real;
  const custom = customTracks?.find((t) => t.id === id);
  return custom ? customTrackDef(custom) : null;
}

/** All tracks available for solo driving: the 24 real circuits, then the private maps. */
export function allTrackDefs(customTracks?: CustomTrack[] | null): TrackDef[] {
  return [...TRACKS, ...(customTracks ?? []).map(customTrackDef)];
}

export function customTrackOptions(customTracks?: CustomTrack[] | null): string {
  return (customTracks ?? []).map((t) => `<option value="${t.id}">${escapeOption(t.name)} — private map</option>`).join('');
}

function escapeOption(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

/** Templates for Map Builder. Coordinates are inside the 1000×640 editor frame. */
export const MAP_TEMPLATES: { id: string; label: string; coords: [number, number][] }[] = [
  {
    id: 'club', label: 'Club loop',
    coords: [[180, 470], [180, 170], [380, 120], [620, 150], [830, 250], [840, 450], [620, 530], [380, 500]],
  },
  {
    id: 'oval', label: 'Speed oval',
    coords: [[190, 180], [500, 110], [810, 180], [860, 320], [810, 460], [500, 530], [190, 460], [140, 320]],
  },
  {
    id: 'street', label: 'Street fight',
    coords: [[140, 120], [520, 120], [520, 260], [860, 260], [860, 520], [600, 520], [600, 400], [280, 400], [280, 540], [140, 540]],
  },
  {
    id: 'stadium', label: 'Stadium section',
    coords: [[180, 140], [700, 140], [850, 230], [850, 410], [700, 500], [180, 500], [300, 420], [300, 350], [220, 320], [300, 290], [300, 220]],
  },
  {
    id: 'gp', label: 'Grand prix loop',
    coords: [[140, 500], [760, 500], [860, 440], [900, 330], [850, 240], [740, 200], [600, 220], [520, 300], [440, 380], [340, 360], [280, 270], [200, 220], [120, 280], [110, 400]],
  },
  {
    id: 'harbour', label: 'Harbour sprint',
    coords: [[140, 300], [800, 180], [890, 260], [880, 380], [790, 450], [640, 470], [560, 400], [460, 330], [360, 380], [300, 470], [190, 480], [120, 410]],
  },
];

/**
 * Preset track models for the building-game style editor. Each model is a short
 * piece of road starting at [0, 0] and heading along +x. y is the right-hand side
 * of that heading, so positive y turns right on the editor canvas. Model Kit
 * rotates each piece to the heading of the current track end, and the last two
 * points of every piece are on the same tangent line so the next piece joins it
 * without a kink.
 */
export interface TrackModel {
  id: string;
  label: string;
  desc: string;
  points: [number, number][];
}

/** Where a new Model Kit starts: one flag point, heading to the right (+x). */
export const MAP_MODEL_START: [number, number] = [280, 120];
/** The end must come this close (m) to the start to close the circuit by itself. */
export const MAP_AUTO_CLOSE_GAP = 210;
/** Minimum road length (m) before the editor auto-closes the loop. */
export const MAP_OPEN_CLOSE_MIN = 1150;
/** Rotation step for a model piece when it is turned with Q / E (45 degrees). */
export const MAP_MODEL_ROT = Math.PI / 4;

export const MAP_MODELS: TrackModel[] = [
  { id: 'straight', label: 'Straight', desc: '190 m straight for fast sections.', points: [[0, 0], [190, 0]] },
  { id: 'long-straight', label: 'Long straight', desc: '380 m straight for very fast sections.', points: [[0, 0], [380, 0]] },
  { id: 'short-straight', label: 'Short straight', desc: '90 m straight to link corners.', points: [[0, 0], [90, 0]] },
  {
    id: 'sweeper-r', label: 'Sweeper R', desc: 'Wide 90 degree right turn. Four of them make a round circuit.',
    points: [[0, 0], [62, 8], [120, 32], [170, 70], [208, 120], [232, 178], [239, 219], [240, 240], [240, 246]],
  },
  {
    id: 'sweeper-l', label: 'Sweeper L', desc: 'Wide 90 degree left turn. Four of them make a round circuit.',
    points: [[0, 0], [62, -8], [120, -32], [170, -70], [208, -120], [232, -178], [239, -219], [240, -240], [240, -246]],
  },
  {
    id: 'corner-r', label: 'Corner R', desc: 'Tight 90 degree right corner.',
    points: [[0, 0], [34, 8], [64, 26], [83, 56], [90, 90], [90, 98]],
  },
  {
    id: 'corner-l', label: 'Corner L', desc: 'Tight 90 degree left corner.',
    points: [[0, 0], [34, -8], [64, -26], [83, -56], [90, -90], [90, -98]],
  },
  {
    id: 'hairpin-r', label: 'Hairpin R', desc: '180 degree right hairpin for a slow stop-and-go corner.',
    points: [[0, 0], [24, 6], [42, 24], [48, 48], [42, 72], [24, 90], [8, 95], [0, 96], [-10, 96]],
  },
  {
    id: 'hairpin-l', label: 'Hairpin L', desc: '180 degree left hairpin for a slow stop-and-go corner.',
    points: [[0, 0], [24, -6], [42, -24], [48, -48], [42, -72], [24, -90], [8, -95], [0, -96], [-10, -96]],
  },
  {
    id: 'bend-r', label: 'Fast bend R', desc: 'Short 45 degree right bend for a flowing section.',
    points: [[0, 0], [36, 5], [70, 19], [99, 41], [113, 55]],
  },
  {
    id: 'bend-l', label: 'Fast bend L', desc: 'Short 45 degree left bend for a flowing section.',
    points: [[0, 0], [36, -5], [70, -19], [99, -41], [113, -55]],
  },
  {
    id: 'chicane', label: 'Chicane', desc: 'Quick right-left weave that ends straight again.',
    points: [[0, 0], [35, 0], [60, 16], [95, -16], [120, 0], [160, 0]],
  },
  {
    id: 'kink-r', label: 'Kink R', desc: 'Gentle 20 degree right kink. Keeps the track flowing.',
    points: [[0, 0], [21, 1], [42, 4], [62, 8], [82, 14], [120, 28]],
  },
  {
    id: 'kink-l', label: 'Kink L', desc: 'Gentle 20 degree left kink. Keeps the track flowing.',
    points: [[0, 0], [21, -1], [42, -4], [62, -8], [82, -14], [120, -28]],
  },
  {
    id: 'sweep180-r', label: '180 R', desc: 'Wide 180 degree right sweep for long outer loops.',
    points: [[0, 0], [46, 9], [85, 35], [111, 74], [120, 120], [111, 166], [85, 205], [46, 231], [0, 240], [-8, 240]],
  },
  {
    id: 'sweep180-l', label: '180 L', desc: 'Wide 180 degree left sweep for long outer loops.',
    points: [[0, 0], [46, -9], [85, -35], [111, -74], [120, -120], [111, -166], [85, -205], [46, -231], [0, -240], [-8, -240]],
  },
  {
    id: 'sbend-r', label: 'S-bend R', desc: 'Right then left S-bend that ends straight again.',
    points: [[0, 0], [35, 9], [61, 35], [70, 70], [79, 105], [105, 131], [140, 140], [160, 140]],
  },
  {
    id: 'sbend-l', label: 'S-bend L', desc: 'Left then right S-bend that ends straight again.',
    points: [[0, 0], [35, -9], [61, -35], [70, -70], [79, -105], [105, -131], [140, -140], [160, -140]],
  },
];

/** Direction of the end of an open path. A single point starts heading right (+x). */
export function modelHeading(coords: [number, number][]): number {
  if (coords.length < 2) return 0;
  const a = coords[coords.length - 2];
  const b = coords[coords.length - 1];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (Math.hypot(dx, dy) < 1e-6) return 0;
  return Math.atan2(dy, dx);
}

/** Length of an open path along its points (does not include a closing edge). */
export function openPathLength(coords: [number, number][]): number {
  let len = 0;
  for (let i = 1; i < coords.length; i++) {
    len += Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1]);
  }
  return len;
}

/**
 * Place a model at the end of an open path. The piece is turned to the heading of
 * the current end, then turned further by rotSteps x 45 degrees and/or mirrored.
 * Returns the placed piece in map coordinates, starting at the current end point.
 */
export function placeModelPoints(
  coords: [number, number][],
  modelId: string,
  rotSteps = 0,
  flip = false,
): [number, number][] {
  const model = MAP_MODELS.find((m) => m.id === modelId) ?? MAP_MODELS[0];
  const end = coords[coords.length - 1] ?? MAP_MODEL_START;
  const heading = modelHeading(coords) + rotSteps * MAP_MODEL_ROT;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return model.points.map(([x, y]) => {
    const ly = flip ? -y : y;
    return [Math.round(end[0] + x * cos - ly * sin), Math.round(end[1] + x * sin + ly * cos)];
  });
}
