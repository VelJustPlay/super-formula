import type { Track } from './track';
import type { TrackDef, TrackTheme } from '../data/tracks';
import { TRACKS } from '../data/tracks';
import { TEAMS } from '../data/teams';
import { clamp, darken, hexToRgba, lighten } from '../core/format';
import { seededRng } from '../core/rng';

export interface Palette {
  theme: TrackTheme;
  night: boolean;
  neon: string[];
  ground: string;
  groundAlt: string;
  groundDeep: string;
  fieldColors: string[];
  asphalt: string;
  asphaltLight: string;
  asphaltWet: string;
  runoff: string;
  runoffEdge: string;
  barrier: string;
  barrierAlt: string;
  line: string;
  curbA: string;
  curbB: string;
  water: string;
  waterDeep: string;
  shore: string;
  sand: string;
  dust: string;
  tree: [string, string, string];
  palm: [string, string];
  building: [string, string, string, string];
  roof: string;
  windowLit: string;
  windowDark: string;
  grandstand: [string, string];
  seatAccent: string[];
  fence: string;
}

const BASE: Record<TrackTheme, Palette> = {
  park: {
    theme: 'park', night: false, neon: [],
    ground: '#184a31', groundAlt: '#1d5538', groundDeep: '#123b27',
    fieldColors: ['#1c5236', '#225c3d', '#18472f', '#236040'],
    asphalt: '#2b2d33', asphaltLight: '#353840', asphaltWet: '#1f252d',
    runoff: '#72777f', runoffEdge: '#5c6168', barrier: '#eef1f4', barrierAlt: '#d6dbe1',
    line: '#f4f5f7', curbA: '#e21d2e', curbB: '#f5f5f5',
    water: '#1e7092', waterDeep: '#15536f', shore: '#bba878', sand: '#c9b380', dust: '#9a8758',
    tree: ['#0d3522', '#195633', '#287746'], palm: ['#1f6a3f', '#2f8a52'],
    building: ['#dcd5c6', '#cbc2b1', '#e7e1d6', '#b9b3a8'], roof: '#8d8a83',
    windowLit: '#ffe4a0', windowDark: '#3c4856', grandstand: ['#ccd1d8', '#8d949e'],
    seatAccent: ['#00D2BE', '#E8002D', '#FF8000', '#2C5BD6', '#F5F5F5', '#FFD400', '#0093CC'],
    fence: '#cfd6de',
  },
  forest: {
    theme: 'forest', night: false, neon: [],
    ground: '#12382b', groundAlt: '#184534', groundDeep: '#0d2c21',
    fieldColors: ['#174233', '#1d4c39', '#133a2c', '#204f3d'],
    asphalt: '#292c32', asphaltLight: '#33373e', asphaltWet: '#1d232b',
    runoff: '#6d737b', runoffEdge: '#575d65', barrier: '#eef1f4', barrierAlt: '#d5dae0',
    line: '#f4f5f7', curbA: '#e21d2e', curbB: '#f5f5f5',
    water: '#1b5f7d', waterDeep: '#12465f', shore: '#8f9a83', sand: '#b3a47c', dust: '#867b5d',
    tree: ['#08291c', '#124430', '#1d603f'], palm: ['#1d5c3b', '#2c7b4e'],
    building: ['#c8c5ba', '#b8b4a8', '#d6d2c7', '#a9a79e'], roof: '#74756f',
    windowLit: '#ffe2a0', windowDark: '#35424d', grandstand: ['#c4c9d0', '#838a94'],
    seatAccent: ['#00D2BE', '#E8002D', '#FF8000', '#FFD400', '#F5F5F5', '#CEDC00'],
    fence: '#c6ced7',
  },
  mountain: {
    theme: 'mountain', night: false, neon: [],
    ground: '#23543a', groundAlt: '#2b6042', groundDeep: '#1a432e',
    fieldColors: ['#2a6143', '#225239', '#356b49', '#1d4a33'],
    asphalt: '#2b2d33', asphaltLight: '#353940', asphaltWet: '#1f252d',
    runoff: '#737981', runoffEdge: '#5c626a', barrier: '#f0f2f5', barrierAlt: '#d7dce2',
    line: '#f4f5f7', curbA: '#e21d2e', curbB: '#f5f5f5',
    water: '#1f6584', waterDeep: '#154b65', shore: '#a9a08a', sand: '#b8a883', dust: '#948567',
    tree: ['#0c3a23', '#185a34', '#2a7a45'], palm: ['#1f6a3f', '#2f8a52'],
    building: ['#d8d0c0', '#c5bca9', '#e6dfd2', '#b3aa98'], roof: '#7f7c74',
    windowLit: '#ffe5a5', windowDark: '#3c4752', grandstand: ['#cbd0d7', '#8a919b'],
    seatAccent: ['#E10600', '#FFFFFF', '#FFD400', '#00D2BE', '#2C5BD6', '#FF8000'],
    fence: '#d2d8df',
  },
  airfield: {
    theme: 'airfield', night: false, neon: [],
    ground: '#35603c', groundAlt: '#3f6c43', groundDeep: '#294e31',
    fieldColors: ['#4a7a48', '#6a8c44', '#8f9a47', '#3d6e43', '#a49a50', '#567f47'],
    asphalt: '#2b2e34', asphaltLight: '#373b43', asphaltWet: '#20262e',
    runoff: '#7b8088', runoffEdge: '#62676f', barrier: '#f1f3f5', barrierAlt: '#d9dee3',
    line: '#f4f5f7', curbA: '#e21d2e', curbB: '#f5f5f5',
    water: '#1e6f90', waterDeep: '#15536f', shore: '#bca978', sand: '#cbb581', dust: '#9b8758',
    tree: ['#154427', '#236238', '#347e49'], palm: ['#1f6a3f', '#2f8a52'],
    building: ['#b9b6ad', '#9a9993', '#cfccc2', '#888b8d'], roof: '#6c7075',
    windowLit: '#ffe2a0', windowDark: '#3a4650', grandstand: ['#d2d6dc', '#9299a2'],
    seatAccent: ['#E10600', '#FFFFFF', '#2C5BD6', '#FFD400', '#00D2BE', '#FF8000'],
    fence: '#d6dce2',
  },
  desert: {
    theme: 'desert', night: false, neon: [],
    ground: '#a98a5e', groundAlt: '#b59467', groundDeep: '#8d7048',
    fieldColors: ['#b69668', '#a58458', '#c2a172', '#967850'],
    asphalt: '#2d2f34', asphaltLight: '#383b41', asphaltWet: '#20252c',
    runoff: '#8d7c66', runoffEdge: '#746553', barrier: '#f0f2f5', barrierAlt: '#d7dce2',
    line: '#f6f6f5', curbA: '#e21d2e', curbB: '#f5f5f5',
    water: '#1a6f8c', waterDeep: '#11536c', shore: '#d2ba8a', sand: '#c9ad7c', dust: '#b79a6a',
    tree: ['#355a2b', '#4c7637', '#628f45'], palm: ['#2f6a3a', '#43854c'],
    building: ['#d9c7a8', '#c4ae8c', '#e7d7ba', '#b29c7c'], roof: '#9b8467',
    windowLit: '#ffe2a0', windowDark: '#473c33', grandstand: ['#dad7cf', '#9c968c'],
    seatAccent: ['#00D2BE', '#E8002D', '#FF8000', '#2C5BD6', '#FFD400', '#F5F5F5'],
    fence: '#e3d9c8',
  },
  dunes: {
    theme: 'dunes', night: false, neon: [],
    ground: '#7c8a5d', groundAlt: '#8a9767', groundDeep: '#63714a',
    fieldColors: ['#93a06f', '#7a8a5f', '#a9b17e', '#6e7e55'],
    asphalt: '#2b2e33', asphaltLight: '#353941', asphaltWet: '#1f252d',
    runoff: '#8d8a7c', runoffEdge: '#747265', barrier: '#f0f2f5', barrierAlt: '#d7dce2',
    line: '#f4f5f7', curbA: '#e21d2e', curbB: '#f5f5f5',
    water: '#1d7895', waterDeep: '#135b74', shore: '#d7c598', sand: '#d3c092', dust: '#b8a575',
    tree: ['#2b4f2d', '#406b37', '#588345'], palm: ['#2f6a3a', '#43854c'],
    building: ['#dcd5c7', '#c9c1b0', '#e9e3d8', '#b7b0a2'], roof: '#8a857b',
    windowLit: '#ffe2a0', windowDark: '#3d4851', grandstand: ['#d3d6d9', '#93989e'],
    seatAccent: ['#FF8000', '#FFFFFF', '#2C5BD6', '#E8002D', '#00D2BE', '#FFD400'],
    fence: '#d8dde2',
  },
  marina: {
    theme: 'marina', night: false, neon: [],
    ground: '#2a4b4a', groundAlt: '#305655', groundDeep: '#1f3a3b',
    fieldColors: ['#2e5251', '#365e5b', '#254443', '#3a615d'],
    asphalt: '#2c2f36', asphaltLight: '#383c45', asphaltWet: '#1f252e',
    runoff: '#6b7078', runoffEdge: '#565b63', barrier: '#f1f3f5', barrierAlt: '#d8dde3',
    line: '#f4f5f7', curbA: '#e21d2e', curbB: '#f5f5f5',
    water: '#11739b', waterDeep: '#0a4d6b', shore: '#cdbb92', sand: '#d2c197', dust: '#a39475',
    tree: ['#164a33', '#236b45', '#33885a'], palm: ['#1f6b40', '#33925a'],
    building: ['#e6e0d3', '#d3caba', '#f0ebe2', '#c0b9ad'], roof: '#8d8a86',
    windowLit: '#ffe2a0', windowDark: '#374654', grandstand: ['#d6dbe1', '#959da7'],
    seatAccent: ['#00D2BE', '#E8002D', '#FF8000', '#FFD400', '#0093CC', '#F5F5F5', '#FF87BC'],
    fence: '#d9dfe5',
  },
  street: {
    theme: 'street', night: false, neon: [],
    ground: '#343840', groundAlt: '#3c414a', groundDeep: '#262a31',
    fieldColors: ['#3a3f48', '#32363e', '#424751', '#2c3037'],
    asphalt: '#30333a', asphaltLight: '#3c4048', asphaltWet: '#232830',
    runoff: '#555a63', runoffEdge: '#43474f', barrier: '#e9edf1', barrierAlt: '#cfd5dc',
    line: '#f7f8fa', curbA: '#e21d2e', curbB: '#f5f5f5',
    water: '#14769a', waterDeep: '#0b516d', shore: '#c9b891', sand: '#cbb992', dust: '#9b8e76',
    tree: ['#154029', '#23603b', '#31794a'], palm: ['#1f6b40', '#33925a'],
    building: ['#6b717c', '#5a606b', '#7c838f', '#4c525c'], roof: '#424750',
    windowLit: '#ffe4a6', windowDark: '#2a3039', grandstand: ['#c9ced6', '#8a919b'],
    seatAccent: ['#00D2BE', '#E8002D', '#FF8000', '#2C5BD6', '#FFD400', '#0093CC', '#CEDC00'],
    fence: '#d8dde3',
  },
  urban: {
    theme: 'urban', night: false, neon: [],
    ground: '#3a5841', groundAlt: '#42624a', groundDeep: '#2e4735',
    fieldColors: ['#46684d', '#3a5942', '#527557', '#7d7965', '#606b5b'],
    asphalt: '#2c2f35', asphaltLight: '#383c44', asphaltWet: '#20252d',
    runoff: '#757a82', runoffEdge: '#5e636b', barrier: '#f0f2f5', barrierAlt: '#d7dce2',
    line: '#f4f5f7', curbA: '#e21d2e', curbB: '#f5f5f5',
    water: '#1e7092', waterDeep: '#15536f', shore: '#c0b38f', sand: '#c8b78e', dust: '#9b8c70',
    tree: ['#14422a', '#23623c', '#347e4c'], palm: ['#1f6a3f', '#2f8a52'],
    building: ['#d8d3c8', '#c5beb0', '#e7e2d8', '#aea99f'], roof: '#85847f',
    windowLit: '#ffe4a0', windowDark: '#3a4652', grandstand: ['#d0d5dc', '#9097a1'],
    seatAccent: ['#E10600', '#FFD400', '#2C5BD6', '#00D2BE', '#FFFFFF', '#CEDC00'],
    fence: '#d4dae1',
  },
};

function nightPalette(base: Palette, neon: string[]): Palette {
  const p: Palette = {
    ...base,
    night: true,
    neon,
    ground: darken(base.ground, 0.5),
    groundAlt: darken(base.groundAlt, 0.5),
    groundDeep: darken(base.groundDeep, 0.55),
    fieldColors: base.fieldColors.map((c) => darken(c, 0.52)),
    asphalt: darken(base.asphalt, 0.18),
    asphaltLight: darken(base.asphaltLight, 0.12),
    asphaltWet: darken(base.asphaltWet, 0.1),
    runoff: darken(base.runoff, 0.48),
    runoffEdge: darken(base.runoffEdge, 0.5),
    barrier: '#cdd5df',
    barrierAlt: '#aab4c0',
    water: darken(base.water, 0.42),
    waterDeep: darken(base.waterDeep, 0.45),
    shore: darken(base.shore, 0.45),
    sand: darken(base.sand, 0.5),
    dust: darken(base.dust, 0.5),
    tree: [darken(base.tree[0], 0.4), darken(base.tree[1], 0.42), darken(base.tree[2], 0.4)],
    palm: [darken(base.palm[0], 0.4), darken(base.palm[1], 0.42)],
    building: base.building.map((c) => darken(c, 0.56)) as Palette['building'],
    roof: darken(base.roof, 0.5),
    windowLit: '#ffe7ad',
    windowDark: darken(base.ground, 0.3),
    grandstand: [darken(base.grandstand[0], 0.5), darken(base.grandstand[1], 0.55)],
    fence: '#aeb9c6',
  };
  return p;
}

export function getPalette(theme: TrackTheme, def?: TrackDef): Palette {
  let p = BASE[theme];
  const id = def?.id ?? '';
  if (theme === 'marina' && id === 'monaco') {
    p = {
      ...p,
      ground: '#416b57', groundAlt: '#4a7861', water: '#1b8bb2', waterDeep: '#116b8c', shore: '#d6c59f',
      building: ['#efe4d0', '#e2d4bd', '#f5ecdc', '#d3c6b4'], roof: '#b07a5e',
    };
  }
  if (theme === 'desert' && id === 'austin') {
    p = {
      ...p,
      ground: '#7d8a57', groundAlt: '#8b9762', fieldColors: ['#8e9b65', '#7b8957', '#a3aa76', '#b79d68'],
    };
  }
  if (theme === 'street' && id === 'baku') {
    p = {
      ...p,
      ground: '#4e5a63', groundAlt: '#5a6771', fieldColors: ['#c4bba8', '#9da4a9', '#d1c6b0', '#7a838b'],
      building: ['#d8c8aa', '#c7b595', '#e6d7bc', '#b7a587'], roof: '#94836b',
      runoff: '#5a6068', water: '#16789c',
    };
  }
  if (def?.night) {
    let neon: string[] = ['#ff3d9a', '#39d5ff', '#ffd23f', '#7cff6b'];
    if (id === 'singapore') neon = ['#ff4fa3', '#39e6ff', '#ffd166', '#9cff8a', '#ff7a45'];
    if (id === 'lasvegas') neon = ['#ff2d95', '#37e6ff', '#ffcf3d', '#c26bff', '#ff6a2b'];
    if (id === 'abudhabi') neon = ['#37d6ff', '#ffd55a', '#ffffff', '#ff5d8f'];
    if (id === 'bahrain' || id === 'qatar') neon = ['#ff4b55', '#ffd166', '#ffffff', '#38d0ff'];
    if (id === 'saudi') neon = ['#2fe6c8', '#7bd6ff', '#ffffff', '#ffd166'];
    p = nightPalette(p, neon);
  }
  return p;
}

export type DecorKind = 'tree' | 'palm' | 'bush' | 'rock' | 'building' | 'grandstand' | 'paddock' | 'yacht' | 'tent' | 'hay' | 'light';

export interface DecorItem {
  kind: DecorKind;
  x: number;
  y: number;
  rot: number;
  w: number;
  h: number;
  size: number;
  variant: number;
  seed: number;
  color: string;
  color2: string;
  accent: string;
}

export interface WaterBlob {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
}

export interface FieldPatch {
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  color: string;
  alpha: number;
  shape: 'rect' | 'ellipse' | 'runway';
  stripes: boolean;
}

export interface Scenery {
  palette: Palette;
  fields: FieldPatch[];
  water: WaterBlob[];
  decor: DecorItem[];
  floodlights: DecorItem[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number; width: number; height: number };
}

const THEME_WATER: Record<TrackTheme, number> = {
  park: 2, forest: 1, mountain: 1, airfield: 0, desert: 0, dunes: 2, marina: 3, street: 0, urban: 1,
};

const THEME_TREES: Record<TrackTheme, number> = {
  park: 105, forest: 150, mountain: 95, airfield: 32, desert: 24, dunes: 60, marina: 58, street: 10, urban: 68,
};

const THEME_BUILDINGS: Record<TrackTheme, number> = {
  park: 8, forest: 2, mountain: 4, airfield: 6, desert: 3, dunes: 4, marina: 26, street: 76, urban: 42,
};

function pointInWater(water: WaterBlob[], x: number, y: number, margin = 0): boolean {
  for (const w of water) {
    const cos = Math.cos(-w.rot);
    const sin = Math.sin(-w.rot);
    const dx = x - w.x;
    const dy = y - w.y;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    if ((lx * lx) / ((w.rx + margin) * (w.rx + margin)) + (ly * ly) / ((w.ry + margin) * (w.ry + margin)) < 1) return true;
  }
  return false;
}

/** Build all static scenery for a circuit. Deterministic for each track id. */
export function buildScenery(track: Track, def: TrackDef): Scenery {
  const palette = getPalette(def.theme, def);
  const rng = seededRng('scenery-' + def.id + '-v4');
  const b0 = track.bounds;
  const pad = 170;
  const bounds = {
    minX: b0.minX - pad, maxX: b0.maxX + pad, minY: b0.minY - pad, maxY: b0.maxY + pad,
    width: b0.width + pad * 2, height: b0.height + pad * 2,
  };
  const minSpan = Math.min(b0.width, b0.height);
  const limit = track.limit;

  // ── Ground patches ──
  const fields: FieldPatch[] = [];
  const fieldCount = def.theme === 'airfield' ? 12 : def.theme === 'street' ? 8 : 9;
  for (let i = 0; i < fieldCount; i++) {
    const w = (130 + rng() * 280) * (0.8 + minSpan / 1700);
    const h = (90 + rng() * 190) * (0.8 + minSpan / 1700);
    fields.push({
      x: bounds.minX + rng() * bounds.width,
      y: bounds.minY + rng() * bounds.height,
      w, h, rot: (rng() - 0.5) * 0.9,
      color: palette.fieldColors[Math.floor(rng() * palette.fieldColors.length)],
      alpha: 0.35 + rng() * 0.3, shape: 'rect', stripes: rng() < 0.55,
    });
  }
  if (def.theme === 'airfield') {
    // Old Silverstone runways.
    fields.push(
      { x: b0.minX + b0.width * 0.32, y: b0.minY + b0.height * 0.36, w: 760, h: 24, rot: -0.42, color: palette.runoff, alpha: 0.82, shape: 'runway', stripes: true },
      { x: b0.minX + b0.width * 0.68, y: b0.minY + b0.height * 0.66, w: 690, h: 22, rot: 0.62, color: palette.runoff, alpha: 0.78, shape: 'runway', stripes: true },
    );
  }
  if (def.theme === 'desert' || def.theme === 'dunes') {
    for (let i = 0; i < 7; i++) {
      fields.push({
        x: bounds.minX + rng() * bounds.width, y: bounds.minY + rng() * bounds.height,
        w: 180 + rng() * 260, h: 70 + rng() * 100, rot: rng() * Math.PI,
        color: def.theme === 'dunes' ? palette.sand : palette.groundAlt, alpha: 0.32 + rng() * 0.22, shape: 'ellipse', stripes: false,
      });
    }
  }
  if (def.theme === 'park' || def.theme === 'marina' || def.theme === 'urban') {
    for (let i = 0; i < 5; i++) {
      fields.push({
        x: bounds.minX + rng() * bounds.width, y: bounds.minY + rng() * bounds.height,
        w: 120 + rng() * 180, h: 60 + rng() * 90, rot: rng() * Math.PI,
        color: rng() < 0.5 ? palette.groundDeep : palette.groundAlt, alpha: 0.35 + rng() * 0.2, shape: 'ellipse', stripes: false,
      });
    }
  }

  // ── Water ──
  const water: WaterBlob[] = [];
  const wantWater = THEME_WATER[def.theme];
  const samples = 9;
  const candidateClear = (x: number, y: number, rx: number, ry: number, rot: number, margin: number): boolean => {
    for (let k = 0; k < samples; k++) {
      const a = (k / samples) * Math.PI * 2;
      const lx = Math.cos(a) * rx;
      const ly = Math.sin(a) * ry;
      const px = x + lx * Math.cos(rot) - ly * Math.sin(rot);
      const py = y + lx * Math.sin(rot) + ly * Math.cos(rot);
      if (track.distanceToCenterline(px, py) < limit + margin) return false;
    }
    if (track.distanceToCenterline(x, y) < limit + Math.min(rx, ry) * 0.55 + margin) return false;
    return true;
  };
  for (let attempt = 0; attempt < 90 && water.length < wantWater; attempt++) {
    const rx = 125 + rng() * 175;
    const ry = rx * (0.48 + rng() * 0.28);
    const rot = (rng() - 0.5) * 1.3;
    const x = bounds.minX + 0.08 * bounds.width + rng() * bounds.width * 0.84;
    const y = bounds.minY + 0.08 * bounds.height + rng() * bounds.height * 0.84;
    if (!candidateClear(x, y, rx, ry, rot, 26)) continue;
    if (track.distanceToCenterline(x, y) > limit + 330) continue;
    let overlaps = false;
    for (const w of water) {
      if (Math.hypot(w.x - x, w.y - y) < (Math.max(w.rx, w.ry) + Math.max(rx, ry)) * 0.82) { overlaps = true; break; }
    }
    if (overlaps) continue;
    water.push({ x, y, rx, ry, rot });
  }

  const decor: DecorItem[] = [];
  const floodlights: DecorItem[] = [];
  const seatColors = palette.seatAccent;

  // ── Yachts on the water ──
  for (const w of water) {
    const boats = 2 + Math.floor(rng() * 4);
    for (let i = 0; i < boats; i++) {
      const a = rng() * Math.PI * 2;
      const rr = 0.25 + rng() * 0.45;
      const lx = Math.cos(a) * w.rx * rr;
      const ly = Math.sin(a) * w.ry * rr;
      decor.push({
        kind: 'yacht',
        x: w.x + lx * Math.cos(w.rot) - ly * Math.sin(w.rot),
        y: w.y + lx * Math.sin(w.rot) + ly * Math.cos(w.rot),
        rot: w.rot + (rng() - 0.5) * 2.2, w: 9 + rng() * 6, h: 3 + rng() * 1.2, size: 7, variant: Math.floor(rng() * 3), seed: Math.floor(rng() * 1e6),
        color: '#f2f3f5', color2: '#c9d2da', accent: rng() < 0.4 ? '#3b7bc4' : '#b98a4d',
      });
    }
  }

  const clearance = (x: number, y: number, extra: number): number => track.distanceToCenterline(x, y) - (limit + extra);
  const nearReserved = (x: number, y: number, r: number): boolean => {
    for (const d of decor) {
      if (d.kind !== 'building' && d.kind !== 'grandstand' && d.kind !== 'paddock') continue;
      const rr = d.kind === 'building' ? Math.hypot(d.w, d.h) * 0.5 + r : Math.max(d.w, d.h) * 0.5 + r;
      if (Math.hypot(d.x - x, d.y - y) < rr * 0.86) return true;
    }
    return false;
  };
  const inBounds = (x: number, y: number, r: number): boolean => x > bounds.minX + r && x < bounds.maxX - r && y > bounds.minY + r && y < bounds.maxY - r;

  // ── Grandstands along straights ──
  const addGrandstand = (nodeIdx: number, side: 1 | -1, length: number, depth: number, accent?: string): boolean => {
    const i = ((nodeIdx % track.N) + track.N) % track.N;
    const offset = limit + 8.2 + depth / 2;
    const x = track.x[i] + track.nx[i] * side * offset;
    const y = track.y[i] + track.ny[i] * side * offset;
    if (!inBounds(x, y, 4)) return false;
    if (track.distanceToCenterline(x, y) < limit + depth / 2 + 3.2) return false;
    if (pointInWater(water, x, y, 4)) return false;
    decor.push({
      kind: 'grandstand', x, y, rot: track.angle[i], w: length, h: depth, size: Math.max(length, depth) * 0.55, variant: Math.floor(rng() * 4), seed: Math.floor(rng() * 1e6),
      color: palette.grandstand[0], color2: palette.grandstand[1], accent: accent ?? seatColors[Math.floor(rng() * seatColors.length)],
    });
    return true;
  };
  // Main grandstand opposite the pit lane, just after the start line.
  addGrandstand(12, (-track.pitSide) as 1 | -1, 58, 13, seatColors[0]);
  addGrandstand(34, (-track.pitSide) as 1 | -1, 34, 9, seatColors[1]);
  const standStart = Math.floor(rng() * 20);
  for (let i = standStart; i < track.N; i += 26) {
    if (decor.filter((d) => d.kind === 'grandstand').length >= 19) break;
    if (Math.abs(track.kappaSmooth[i]) > 0.0032) continue;
    const s = i * track.ds;
    // Don't place on top of the pit straight.
    const pitStart = track.pitEntryS - 90;
    const inPitZone = s > pitStart || s < 140;
    let side: 1 | -1 = inPitZone ? ((-track.pitSide) as 1 | -1) : (rng() < 0.5 ? 1 : -1);
    const aheadK = track.kappaSmooth[(i + 24) % track.N];
    if (!inPitZone && Math.abs(aheadK) > 0.004) side = (aheadK > 0 ? -1 : 1);
    const length = 28 + rng() * 16;
    if (!addGrandstand(i, side, length, 8.5 + rng() * 2.5)) {
      addGrandstand(i, (-side) as 1 | -1, length, 9);
    }
  }

  // ── Paddock / pit building ──
  {
    const sP = track.pitBoxS;
    const idx = Math.floor(((sP % track.L) / track.L) * track.N) % track.N;
    const side = track.pitSide;
    const offset = track.pitLaneOffset + 10.6;
    const x = track.x[idx] + track.nx[idx] * side * offset;
    const y = track.y[idx] + track.ny[idx] * side * offset;
    decor.push({
      kind: 'paddock', x, y, rot: track.angle[idx], w: 86, h: 16, size: 45, variant: 0, seed: 7,
      color: palette.building[0], color2: palette.roof, accent: palette.neon[0] ?? seatColors[0],
    });
  }

  // ── Floodlights for night races ──
  if (def.night) {
    for (let i = 8; i < track.N; i += 44) {
      const s = i * track.ds;
      const inPitZone = s > track.pitEntryS - 60 || s < 150;
      const side = inPitZone ? (-track.pitSide as 1 | -1) : (i % 88 === 8 ? 1 : -1);
      const offset = limit + 12.5;
      const x = track.x[i] + track.nx[i] * side * offset;
      const y = track.y[i] + track.ny[i] * side * offset;
      if (track.distanceToCenterline(x, y) < limit + 7) continue;
      if (pointInWater(water, x, y, 2)) continue;
      floodlights.push({
        kind: 'light', x, y, rot: track.angle[i], w: 2.2, h: 2.2, size: 12, variant: 0, seed: i,
        color: '#e9edf2', color2: '#9aa4af', accent: '#ffe9b8',
      });
    }
  }

  // ── Buildings ──
  const wantBuildings = THEME_BUILDINGS[def.theme];
  const buildings: DecorItem[] = [];
  const addBuilding = (x: number, y: number, w: number, h: number, rot: number, variant: number): boolean => {
    const halfDiag = Math.hypot(w, h) * 0.5;
    if (!inBounds(x, y, halfDiag * 0.7)) return false;
    const extra = def.theme === 'street' || def.theme === 'urban' ? 4.5 : 8;
    if (clearance(x, y, halfDiag + extra) < 0) return false;
    if (pointInWater(water, x, y, halfDiag * 0.6 + 6)) return false;
    if (nearReserved(x, y, halfDiag * 0.5)) return false;
    for (const o of buildings) {
      if (Math.hypot(o.x - x, o.y - y) < (o.size + halfDiag) * 0.72) return false;
    }
    const color = palette.building[Math.floor(rng() * palette.building.length)];
    const neon = palette.neon.length ? palette.neon[Math.floor(rng() * palette.neon.length)] : '';
    decor.push({
      kind: 'building', x, y, rot, w, h, size: halfDiag, variant, seed: Math.floor(rng() * 1e6),
      color, color2: palette.roof, accent: neon || color,
    });
    buildings.push(decor[decor.length - 1]);
    return true;
  };
  let attempts = 0;
  while (buildings.length < wantBuildings && attempts++ < 600) {
    const w = 16 + rng() * 26;
    const h = 13 + rng() * 22;
    const halfDiag = Math.hypot(w, h) * 0.5;
    const x = bounds.minX + halfDiag + rng() * (bounds.width - halfDiag * 2);
    const y = bounds.minY + halfDiag + rng() * (bounds.height - halfDiag * 2);
    let rot = 0;
    if (def.theme === 'street') rot = rng() < 0.5 ? 0 : Math.PI / 2;
    else if (def.theme === 'urban') rot = Math.floor(rng() * 4) * (Math.PI / 4);
    else rot = (rng() - 0.5) * 1.2;
    addBuilding(x, y, w, h, rot, Math.floor(rng() * 4));
  }

  // ── Trees, bushes, rocks, tents, hay ──
  const wantTrees = THEME_TREES[def.theme];
  const treeSpots: DecorItem[] = [];
  const addTreeLike = (kind: DecorKind, x: number, y: number, size: number, variant: number, color?: string): boolean => {
    if (!inBounds(x, y, size)) return false;
    if (clearance(x, y, size + 2.6) < 0) return false;
    if (pointInWater(water, x, y, size * 0.5 + 2)) return false;
    if (nearReserved(x, y, size + 2)) return false;
    const base = kind === 'palm' ? palette.palm : palette.tree;
    const c = color ?? base[variant % base.length];
    decor.push({ kind, x, y, rot: rng() * Math.PI * 2, w: size, h: size, size, variant: Math.floor(rng() * 3), seed: Math.floor(rng() * 1e6), color: c, color2: base[Math.min(base.length - 1, variant % base.length + 1)], accent: '' });
    treeSpots.push(decor[decor.length - 1]);
    return true;
  };
  const palmShare = def.theme === 'marina' ? 0.55 : def.theme === 'desert' ? 0.65 : def.theme === 'dunes' ? 0.2 : def.theme === 'street' ? 0.2 : 0.08;
  let treeAttempts = 0;
  let treesPlaced = 0;
  while (treesPlaced < wantTrees && treeAttempts++ < wantTrees * 12) {
    const r = 35 + rng() * 25;
    // Tree clusters: pick near an existing tree sometimes.
    let x: number, y: number;
    if (treeSpots.length && rng() < 0.52) {
      const center = treeSpots[Math.floor(rng() * treeSpots.length)];
      const a = rng() * Math.PI * 2;
      x = center.x + Math.cos(a) * r;
      y = center.y + Math.sin(a) * r;
    } else {
      x = bounds.minX + 10 + rng() * (bounds.width - 20);
      y = bounds.minY + 10 + rng() * (bounds.height - 20);
    }
    const isPalm = rng() < palmShare;
    const isBush = !isPalm && def.theme === 'street' && rng() < 0.55;
    const size = isBush ? 1.8 + rng() * 1.2 : isPalm ? 4.2 + rng() * 2.2 : (def.theme === 'forest' || def.theme === 'mountain' ? 4.2 + rng() * 3 : 3.6 + rng() * 2.4);
    if (isBush) {
      if (addTreeLike('bush', x, y, size, 0)) treesPlaced++;
    } else if (isPalm) {
      if (addTreeLike('palm', x, y, size, 0, palette.palm[Math.floor(rng() * 2)])) treesPlaced++;
    } else {
      if (addTreeLike('tree', x, y, size, Math.floor(rng() * 3), palette.tree[Math.floor(rng() * 3)])) treesPlaced++;
    }
  }
  // Extra theme decor.
  if (def.theme === 'airfield') {
    for (let i = 0; i < 26; i++) {
      const idx = Math.floor(rng() * track.N);
      if (Math.abs(track.kappaSmooth[idx]) > 0.006) continue;
      const side = rng() < 0.5 ? 1 : -1;
      const off = limit + 4.2;
      const x = track.x[idx] + track.nx[idx] * side * off;
      const y = track.y[idx] + track.ny[idx] * side * off;
      if (Math.hypot(x - track.x[idx], y - track.y[idx]) > 0) {
        decor.push({ kind: 'hay', x, y, rot: track.angle[idx], w: 2.2, h: 1.2, size: 1.2, variant: 0, seed: i, color: '#e6c76a', color2: '#b8943f', accent: '' });
      }
    }
  }
  if (def.theme === 'desert' || def.theme === 'dunes' || def.theme === 'mountain' || def.theme === 'marina') {
    const rocks = def.theme === 'mountain' ? 28 : 20;
    for (let i = 0; i < rocks; i++) {
      const x = bounds.minX + rng() * bounds.width;
      const y = bounds.minY + rng() * bounds.height;
      const size = 2 + rng() * 4;
      if (clearance(x, y, size + 3) < 0 || pointInWater(water, x, y, 3)) continue;
      decor.push({ kind: 'rock', x, y, rot: rng() * Math.PI, w: size, h: size * 0.7, size, variant: Math.floor(rng() * 3), seed: Math.floor(rng() * 1e6), color: palette.sand, color2: palette.dust, accent: '' });
    }
  }
  if (def.theme === 'desert' || def.theme === 'dunes') {
    const tents = def.theme === 'desert' ? 10 : 5;
    for (let i = 0; i < tents; i++) {
      const x = bounds.minX + rng() * bounds.width;
      const y = bounds.minY + rng() * bounds.height;
      if (clearance(x, y, 12) < 0 || pointInWater(water, x, y, 6)) continue;
      decor.push({ kind: 'tent', x, y, rot: rng() * Math.PI * 2, w: 8 + rng() * 5, h: 6 + rng() * 3, size: 8, variant: Math.floor(rng() * 3), seed: Math.floor(rng() * 1e6), color: '#f1e8d4', color2: '#c8b896', accent: rng() < 0.5 ? '#c8372d' : '#2f6a94' });
    }
  }

  return { palette, fields, water, decor, floodlights, bounds };
}

export function allTrackSceneryPreloadHint(): string[] {
  return TRACKS.map((t) => t.id);
}

void TEAMS;
void clamp;
void hexToRgba;
void lighten;
