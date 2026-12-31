import { customTrackDef, type CustomTrack } from '../game/customTracks';
import type { TrackDef } from '../data/tracks';
import { Track } from '../game/track';
import { getPalette, type Palette } from '../game/scenery';

/**
 * Live circuit preview for the Map Builder. It builds the same Track object that the
 * race uses and paints it the same way as the game: run-off, gravel traps, kerbs,
 * barriers, the pit lane, aero zones, grid slots, sector lines and the start/finish line.
 */

export interface CircuitPreviewInput {
  name?: string;
  coords: [number, number][];
  halfWidth: number;
  runoff: number;
  runoffStyle: CustomTrack['runoffStyle'];
  laps?: number;
  theme: CustomTrack['theme'];
}

/** One entry per drawable layer, built once for a given circuit. */
export interface CircuitPaint {
  runoffAsphalt: Path2D[];
  runoffGravel: Path2D[];
  barrierL: Path2D;
  barrierR: Path2D;
  roadFull: Path2D;
  roadBand: Path2D;
  edgeLeft: Path2D;
  edgeRight: Path2D;
  pit: Path2D;
  pitEdgeL: Path2D;
  pitEdgeR: Path2D;
  pitCentre: Path2D;
  pitWall: Path2D;
  pitBack: Path2D;
  zones: { left: Path2D; right: Path2D }[];
  kerbA: Path2D;
  kerbB: Path2D;
}

function makePath(points: [number, number][]): Path2D {
  const p = new Path2D();
  if (!points.length) return p;
  p.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) p.lineTo(points[i][0], points[i][1]);
  return p;
}

export function previewKey(input: CircuitPreviewInput): string {
  let key = `${input.theme}|${input.halfWidth}|${input.runoff}|${input.runoffStyle}|${input.coords.length}`;
  for (const [x, y] of input.coords) key += `|${x},${y}`;
  return key;
}

/** Build a full Track from editor data. The circuit must be closed and valid. */
export function buildPreviewTrack(input: CircuitPreviewInput): Track {
  const def: TrackDef = customTrackDef({
    id: 'custom-preview',
    name: input.name || 'Preview',
    coords: input.coords.map(([x, y]) => [x, y] as [number, number]),
    halfWidth: input.halfWidth,
    runoff: input.runoff,
    runoffStyle: input.runoffStyle,
    laps: input.laps ?? 12,
    theme: input.theme,
    createdAt: 0,
    updatedAt: 1,
  });
  return new Track(def);
}

export function createCircuitPaint(T: Track): CircuitPaint {
  // Barrier walls around the lap. The wall on the pit side is open across the pit lane.
  const barrierPath = (side: 1 | -1): Path2D => {
    const p = new Path2D();
    let open = false;
    let firstX = 0;
    let firstY = 0;
    for (let i = 0; i < T.N; i += 2) {
      if (T.pitZoneAt(i * T.ds, side)) { open = false; continue; }
      const off = side * (T.boundaryAt(i, side) + 0.4);
      const x = T.x[i] + T.nx[i] * off;
      const y = T.y[i] + T.ny[i] * off;
      if (!open) {
        p.moveTo(x, y);
        if (firstX === 0 && firstY === 0) { firstX = x; firstY = y; }
        open = true;
      } else {
        p.lineTo(x, y);
      }
    }
    if (open) p.lineTo(firstX, firstY);
    return p;
  };

  // Run-off ribbons: one for every side of the track, cut into gravel traps and asphalt.
  const runoffPath = (side: 1 | -1, start: number, count: number): Path2D => {
    const p = new Path2D();
    const idxs: number[] = [];
    const step = Math.max(1, Math.round(T.N / 360));
    for (let k = 0; k <= count; k += step) idxs.push((start + k) % T.N);
    idxs.forEach((i, k) => {
      const off = side * T.boundaryAt(i, side);
      const px = T.x[i] + T.nx[i] * off;
      const py = T.y[i] + T.ny[i] * off;
      if (k === 0) p.moveTo(px, py);
      else p.lineTo(px, py);
    });
    for (let k = idxs.length - 1; k >= 0; k--) {
      const i = idxs[k];
      const off = side * (T.halfW[i] + 0.9);
      p.lineTo(T.x[i] + T.nx[i] * off, T.y[i] + T.ny[i] * off);
    }
    p.closePath();
    return p;
  };

  const runoffAsphalt: Path2D[] = [];
  const runoffGravel: Path2D[] = [];
  for (const side of [-1, 1] as const) {
    const asphalt = runoffPath(side, 0, T.N);
    runoffAsphalt.push(asphalt);
    const flags = side === 1 ? T.gravelR : T.gravelL;
    let firstAsphalt = 0;
    while (firstAsphalt < T.N && flags[firstAsphalt]) firstAsphalt++;
    if (firstAsphalt === T.N) {
      runoffGravel.push(asphalt);
    } else {
      let k = 1;
      while (k <= T.N) {
        const i = (firstAsphalt + k) % T.N;
        if (flags[i]) {
          const runStart = i;
          let len = 0;
          while (len < T.N && flags[(runStart + len) % T.N]) len++;
          const padStart = (runStart - 3 + T.N) % T.N;
          runoffGravel.push(runoffPath(side, padStart, len + 6));
          k += len;
        } else {
          k++;
        }
      }
    }
  }

  // Asphalt ribbon, so wide corners stay wider than the straights.
  const ribbon = (scale: number): Path2D => {
    const p = new Path2D();
    const idxs: number[] = [];
    for (let i = 0; i < T.N; i += 2) idxs.push(i);
    idxs.push(0);
    idxs.forEach((i, k) => {
      const o = T.halfW[i] * scale;
      const px = T.x[i] + T.nx[i] * o;
      const py = T.y[i] + T.ny[i] * o;
      if (k === 0) p.moveTo(px, py);
      else p.lineTo(px, py);
    });
    for (let k = idxs.length - 1; k >= 0; k--) {
      const i = idxs[k];
      const o = -T.halfW[i] * scale;
      p.lineTo(T.x[i] + T.nx[i] * o, T.y[i] + T.ny[i] * o);
    }
    p.closePath();
    return p;
  };

  // Pit lane surface: a ribbon from the inner edge to the outer edge. The two edges meet
  // at a point on the track edge at the entry and at the exit, so the lane merges smoothly.
  const pit = new Path2D();
  if (T.pitOuter.length >= 2 && T.pitInner.length === T.pitOuter.length) {
    pit.moveTo(T.pitOuter[0][0], T.pitOuter[0][1]);
    for (let i = 1; i < T.pitOuter.length; i++) pit.lineTo(T.pitOuter[i][0], T.pitOuter[i][1]);
    for (let i = T.pitInner.length - 1; i >= 0; i--) pit.lineTo(T.pitInner[i][0], T.pitInner[i][1]);
    pit.closePath();
  }

  // Aero zone stripes.
  const zones: { left: Path2D; right: Path2D }[] = [];
  for (const z of T.zones) {
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    let i = z.startIdx;
    let guard = 0;
    while (guard++ < T.N + 2) {
      left.push([T.x[i] + T.nx[i] * (T.halfW[i] - 0.62), T.y[i] + T.ny[i] * (T.halfW[i] - 0.62)]);
      right.push([T.x[i] - T.nx[i] * (T.halfW[i] - 0.62), T.y[i] - T.ny[i] * (T.halfW[i] - 0.62)]);
      if (i === z.endIdx) break;
      i = (i + 1) % T.N;
    }
    zones.push({ left: makePath(left), right: makePath(right) });
  }

  // Kerbs, joined into one path per colour so big maps stay fast.
  const kerbA = new Path2D();
  const kerbB = new Path2D();
  for (const q of T.curbs) {
    const p = q.color === 'a' ? kerbA : kerbB;
    p.moveTo(q.pts[0], q.pts[1]);
    p.lineTo(q.pts[2], q.pts[3]);
    p.lineTo(q.pts[4], q.pts[5]);
    p.lineTo(q.pts[6], q.pts[7]);
    p.closePath();
  }

  return {
    runoffAsphalt,
    runoffGravel,
    barrierL: barrierPath(1),
    barrierR: barrierPath(-1),
    roadFull: ribbon(1),
    roadBand: ribbon(0.52),
    edgeLeft: makePath(T.edgeLeft),
    edgeRight: makePath(T.edgeRight),
    pit,
    pitEdgeL: makePath(T.pitInner),
    pitEdgeR: makePath(T.pitOuter),
    pitCentre: makePath(T.pitCentre),
    pitWall: makePath(T.pitWall),
    pitBack: makePath(T.pitBack),
    zones,
    kerbA,
    kerbB,
  };
}

/** Paint one circuit in the editor frame. `originX/originY` map world coordinates back to the map. */
export function drawCircuitPreview(
  ctx: CanvasRenderingContext2D,
  T: Track,
  pal: Palette,
  paint: CircuitPaint,
  originX: number,
  originY: number,
): void {
  ctx.save();
  ctx.translate(originX, originY);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Run-off: asphalt apron everywhere, then gravel traps on the outside of corners.
  ctx.fillStyle = pal.runoff;
  for (const p of paint.runoffAsphalt) ctx.fill(p);
  ctx.fillStyle = T.def.theme === 'desert' || T.def.theme === 'dunes' ? '#c3a26d' : '#b99c6e';
  for (const p of paint.runoffGravel) ctx.fill(p);
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 0.2;
  for (const p of paint.runoffGravel) ctx.stroke(p);

  // Barrier walls with the red and white marker on top.
  ctx.strokeStyle = pal.barrierAlt;
  ctx.lineWidth = 2.0;
  ctx.stroke(paint.barrierL);
  ctx.stroke(paint.barrierR);
  ctx.strokeStyle = pal.barrier;
  ctx.lineWidth = 1.05;
  ctx.stroke(paint.barrierL);
  ctx.stroke(paint.barrierR);
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 0.55;
  ctx.strokeStyle = pal.curbA;
  ctx.globalAlpha = 0.75;
  ctx.stroke(paint.barrierL);
  ctx.stroke(paint.barrierR);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // Asphalt, with the rubbered-in band down the middle.
  ctx.fillStyle = pal.asphalt;
  ctx.fill(paint.roadFull);
  ctx.fillStyle = pal.asphaltLight;
  ctx.globalAlpha = 0.36;
  ctx.fill(paint.roadBand);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 1.3;
  ctx.stroke(paint.edgeLeft);
  ctx.stroke(paint.edgeRight);
  // White edge lines.
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 0.42;
  ctx.stroke(paint.edgeLeft);
  ctx.stroke(paint.edgeRight);

  // Kerbs.
  ctx.fillStyle = pal.curbA;
  ctx.fill(paint.kerbA);
  ctx.fillStyle = pal.curbB;
  ctx.fill(paint.kerbB);

  // Pit lane.
  ctx.fillStyle = '#15181d';
  ctx.fill(paint.pit);
  ctx.strokeStyle = '#15181d';
  ctx.lineWidth = 0.7;
  ctx.stroke(paint.pit);
  ctx.fillStyle = '#4b515b';
  ctx.fill(paint.pit);
  // White edges, and dashes on the full-width part only.
  ctx.strokeStyle = 'rgba(244,246,249,0.82)';
  ctx.lineWidth = 0.26;
  ctx.stroke(paint.pitEdgeL);
  ctx.stroke(paint.pitEdgeR);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 0.22;
  ctx.setLineDash([2.6, 3]);
  ctx.stroke(paint.pitCentre);
  ctx.setLineDash([]);
  // Pit wall on the track side, and the wall behind the garages.
  ctx.strokeStyle = pal.barrierAlt;
  ctx.lineWidth = 1.4;
  ctx.stroke(paint.pitWall);
  ctx.stroke(paint.pitBack);
  ctx.strokeStyle = pal.barrier;
  ctx.lineWidth = 0.72;
  ctx.stroke(paint.pitWall);
  ctx.stroke(paint.pitBack);
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 0.3;
  ctx.strokeStyle = pal.curbA;
  ctx.globalAlpha = 0.8;
  ctx.stroke(paint.pitWall);
  ctx.stroke(paint.pitBack);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // Aero / overtake zone lines.
  ctx.lineCap = 'butt';
  paint.zones.forEach((zp) => {
    ctx.strokeStyle = 'rgba(80,227,255,0.22)';
    ctx.lineWidth = 1.15;
    ctx.stroke(zp.left);
    ctx.stroke(zp.right);
    ctx.strokeStyle = '#55e5ff';
    ctx.lineWidth = 0.4;
    ctx.setLineDash([4.2, 3.4]);
    ctx.stroke(zp.left);
    ctx.stroke(zp.right);
    ctx.setLineDash([]);
  });

  // Start/finish chequered strip and timing line.
  {
    const startHW = T.halfW[0];
    const cols = 12;
    const rows = 2;
    const cellW = (2 * startHW) / cols;
    const cellL = 0.72;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const s0 = -rows * cellL + r * cellL;
        const s1 = s0 + cellL;
        const d0 = -startHW + c * cellW;
        const d1 = d0 + cellW;
        const p0 = T.posAt(s0, d0);
        const p1 = T.posAt(s0, d1);
        const p2 = T.posAt(s1, d1);
        const p3 = T.posAt(s1, d0);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.closePath();
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f6f7f9' : '#0b0d10';
        ctx.fill();
      }
    }
    const a = T.posAt(0, -startHW);
    const b = T.posAt(0, startHW);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.36;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Grid slots.
  ctx.strokeStyle = 'rgba(245,247,250,0.7)';
  ctx.lineWidth = 0.34;
  ctx.lineCap = 'butt';
  for (const g of T.grid) {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle);
    ctx.beginPath();
    ctx.moveTo(-2.6, -1.25);
    ctx.lineTo(2.2, -1.25);
    ctx.lineTo(2.2, 1.25);
    ctx.lineTo(-2.6, 1.25);
    ctx.stroke();
    ctx.restore();
  }

  // Sector lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 0.5;
  ctx.setLineDash([1.6, 1.6]);
  for (const s of T.sectorS) {
    const hw = T.halfWidthAt(s);
    const a = T.posAt(s, -hw);
    const b = T.posAt(s, hw);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Direction arrows: show which way the grid drives.
  ctx.lineCap = 'round';
  for (const f of [0.22, 0.52, 0.82]) {
    const p = T.posAt(T.L * f, 0);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = 'rgba(8,14,20,0.6)';
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(5.4, 0);
    ctx.lineTo(-3.4, -3.8);
    ctx.lineTo(-3.4, 3.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** Small map image for gallery cards and templates, drawn from the theme palette. */
export function circuitSvg(track: Pick<CustomTrack, 'coords' | 'halfWidth' | 'runoff' | 'runoffStyle' | 'theme'>, width = 300, height = 170): string {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of track.coords) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const pal = getPalette(track.theme);
  const pad = 24;
  const w = Math.max(1, maxX - minX), h = Math.max(1, maxY - minY);
  const scale = Math.min((width - pad * 2) / w, (height - pad * 2) / h);
  const ox = (width - w * scale) / 2 - minX * scale;
  const oy = (height - h * scale) / 2 - minY * scale;
  const at = (x: number, y: number): [number, number] => [x * scale + ox, y * scale + oy];
  const pts = track.coords.map(([x, y]) => at(x, y).map((v) => v.toFixed(1)).join(',')).join(' ');
  const roadW = Math.max(5, track.halfWidth * 2 * scale);
  const runW = Math.max(roadW + 5, (track.halfWidth + track.runoff) * 2 * scale);
  const gravel = track.theme === 'desert' || track.theme === 'dunes' ? '#c3a26d' : '#b99c6e';
  const runCol = track.runoffStyle === 'asphalt' ? pal.runoff : gravel;
  const [sx, sy] = at(track.coords[0][0], track.coords[0][1]);
  const [nx, ny] = at(track.coords[1]?.[0] ?? track.coords[0][0], track.coords[1]?.[1] ?? track.coords[0][1]);
  const dir = Math.atan2(ny - sy, nx - sx) * (180 / Math.PI);
  let seed = 0;
  for (const [x, y] of track.coords) seed = (seed * 31 + Math.round(x) * 7 + Math.round(y)) % 1000003;
  const pid = `mbg-${Math.abs(seed)}`;
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs><pattern id="${pid}" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill="${pal.ground}"/><rect width="14" height="7" fill="${pal.groundAlt}" opacity="0.55"/></pattern></defs>
      <rect x="0" y="0" width="${width}" height="${height}" rx="12" fill="url(#${pid})"/>
      <polygon points="${pts}" fill="none" stroke="rgba(0,0,0,0.3)" stroke-width="${(runW + 3).toFixed(1)}" stroke-linejoin="round"/>
      <polygon points="${pts}" fill="none" stroke="${runCol}" stroke-width="${runW.toFixed(1)}" stroke-linejoin="round"/>
      <polygon points="${pts}" fill="none" stroke="${pal.curbA}" stroke-width="${(roadW + 3).toFixed(1)}" stroke-linejoin="round" stroke-dasharray="4 4"/>
      <polygon points="${pts}" fill="none" stroke="${pal.asphalt}" stroke-width="${roadW.toFixed(1)}" stroke-linejoin="round"/>
      <polygon points="${pts}" fill="none" stroke="${pal.asphaltLight}" stroke-width="${(roadW * 0.45).toFixed(1)}" stroke-linejoin="round" opacity="0.4"/>
      <polygon points="${pts}" fill="none" stroke="${pal.line}" stroke-width="1" stroke-linejoin="round" stroke-dasharray="5 5"/>
      <g transform="translate(${sx.toFixed(1)},${sy.toFixed(1)}) rotate(${dir.toFixed(1)})">
        <rect x="-2" y="${(-roadW / 2 - 2).toFixed(1)}" width="4" height="${(roadW + 4).toFixed(1)}" fill="#f6f7f9"/>
        <rect x="-2" y="${(-roadW / 2 - 2).toFixed(1)}" width="4" height="${(roadW + 4).toFixed(1)}" fill="#0b0d10" opacity="0.55" stroke-dasharray="3 3" stroke="#f6f7f9" stroke-width="2"/>
        <path d="M 9 0 L 2 ${(-3.6).toFixed(1)} L 2 ${(3.6).toFixed(1)} Z" fill="#ffffff" opacity="0.92"/>
      </g>
    </svg>`;
}
