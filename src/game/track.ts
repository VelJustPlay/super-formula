import geo from '../data/circuits.geo.json';
import { getTrack, type TrackDef } from '../data/tracks';
import { resolveTrackDef, type CustomTrack } from './customTracks';
import { clamp, mod, smoothstep, wrapAngle } from '../core/format';

export interface AeroZone {
  index: number;
  startS: number;
  endS: number;
  len: number;
  startIdx: number;
  endIdx: number;
  detectS: number;
}

export interface PitSample {
  u: number;
  s: number;
  x: number;
  y: number;
  angle: number;
}

export interface GridSlot {
  x: number;
  y: number;
  angle: number;
  s: number;
  d: number;
  dist: number;
}

export interface CurbQuad {
  pts: [number, number, number, number, number, number, number, number];
  color: 'a' | 'b';
}

export interface NearestInfo {
  idx: number;
  d: number;
  along: number;
  s: number;
  distSq: number;
}

interface GeoFile {
  tracks: Record<string, { coords: number[][] }>;
}

const GEO = (geo as unknown as GeoFile).tracks;
const SPEED_TOP = 112;
const LAT_A = 28.5;
const LAT_B = 0.0026;

/** Real pit-lane side for each circuit, relative to the driving direction: 1 = right, -1 = left. */
const PIT_SIDES: Record<string, 1 | -1> = {
  australia: 1,
  china: 1,
  japan: 1,
  bahrain: 1,
  saudi: -1,
  miami: 1,
  canada: -1,
  monaco: 1,
  barcelona: 1,
  austria: 1,
  britain: 1,
  belgium: 1,
  hungary: 1,
  netherlands: 1,
  italy: 1,
  madrid: 1,
  azerbaijan: -1,
  singapore: 1,
  austin: -1,
  mexico: 1,
  brazil: -1,
  lasvegas: -1,
  qatar: 1,
  abudhabi: 1,
};

export class Track {
  readonly def: TrackDef;
  readonly L: number;
  readonly ds: number;
  readonly N: number;
  readonly halfWidth: number;
  readonly runoff: number;
  /** Largest distance from the centre line to the barrier anywhere on the lap. */
  limit: number;
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly tx: Float64Array;
  readonly ty: Float64Array;
  readonly nx: Float64Array;
  readonly ny: Float64Array;
  readonly angle: Float64Array;
  readonly kappa: Float64Array;
  readonly kappaSmooth: Float64Array;
  /** Half width of the asphalt at each node (m). Some corners are wider than the straights. */
  readonly halfW: Float64Array;
  /** Run-off width beyond the road edge on the left (negative d) and right (positive d) at each node. */
  readonly runoffL: Float64Array;
  readonly runoffR: Float64Array;
  /** 1 where the run-off is a gravel trap, 0 where it is asphalt. */
  readonly gravelL: Uint8Array;
  readonly gravelR: Uint8Array;
  /** Distance from the centre line to the barrier on each side at each node. */
  readonly boundaryL: Float64Array;
  readonly boundaryR: Float64Array;
  readonly racingD: Float64Array;
  readonly speedBase: Float64Array;
  readonly zones: AeroZone[] = [];
  readonly zoneMask: Uint8Array;
  /** 1 where track limits are judged: corner entries and exits with kerbs, not straights. */
  readonly limitZone: Uint8Array;
  readonly edgeLeft: [number, number][];
  readonly edgeRight: [number, number][];
  readonly centerLine: [number, number][];
  readonly racingLine: [number, number][];
  readonly curbs: CurbQuad[] = [];
  readonly grid: GridSlot[] = [];
  readonly sectorS: [number, number] = [0, 0];
  bounds!: { minX: number; maxX: number; minY: number; maxY: number; width: number; height: number };
  /** Editor-frame position of the world origin: the centre of the bounding box that was removed. */
  readonly originX: number;
  readonly originY: number;
  readonly pitSide: 1 | -1;
  readonly pitEntryS: number;
  readonly pitExitS: number;
  readonly pitBoxS: number;
  readonly pitLaneOffset: number;
  readonly pitWallOffset: number;
  readonly pitLength: number;
  readonly pitBoxU: number;
  /** Distance that the pit lane needs to move fully to the side at the entry and at the exit. */
  readonly pitShiftIn: number;
  readonly pitShiftOut: number;
  /** Length of the main straight (the straight with the start/finish line), before and after the line. */
  readonly mainBack: number;
  readonly mainFwd: number;
  readonly pitPath: PitSample[] = [];
  /** Half width of the pit lane surface (m). */
  readonly pitLaneHalf = 3.45;
  /** Pit lane edges. They meet on the track edge at the entry and again at the exit. */
  readonly pitInner: [number, number][] = [];
  readonly pitOuter: [number, number][] = [];
  /** Centre marks of the pit lane, on the full-width part only. */
  readonly pitCentre: [number, number][] = [];
  /** Pit wall on the track side of the lane, and the wall behind the garages. */
  readonly pitWall: [number, number][] = [];
  readonly pitBack: [number, number][] = [];

  constructor(def: TrackDef) {
    this.def = def;
    this.halfWidth = def.halfWidth;
    this.runoff = def.runoff;

    const built = this.buildCenterline(def);
    this.originX = built.originX;
    this.originY = built.originY;
    this.L = built.length;
    this.N = built.x.length;
    this.ds = this.L / this.N;
    this.x = built.x;
    this.y = built.y;
    this.tx = new Float64Array(this.N);
    this.ty = new Float64Array(this.N);
    this.nx = new Float64Array(this.N);
    this.ny = new Float64Array(this.N);
    this.angle = new Float64Array(this.N);
    this.kappa = new Float64Array(this.N);
    this.kappaSmooth = new Float64Array(this.N);
    this.racingD = new Float64Array(this.N);
    this.speedBase = new Float64Array(this.N);
    this.zoneMask = new Uint8Array(this.N);
    this.limitZone = new Uint8Array(this.N);
    this.halfW = new Float64Array(this.N);
    this.halfW.fill(this.halfWidth);
    this.runoffL = new Float64Array(this.N);
    this.runoffR = new Float64Array(this.N);
    this.gravelL = new Uint8Array(this.N);
    this.gravelR = new Uint8Array(this.N);
    this.boundaryL = new Float64Array(this.N);
    this.boundaryR = new Float64Array(this.N);

    this.computeFrames();
    this.computeCurvature();
    // The main straight is the straight that holds the start/finish line. The pit lane lives here.
    const main = this.scanMainStraight();
    this.mainBack = main.back;
    this.mainFwd = main.fwd;
    this.limit = this.halfWidth + this.runoff;
    this.computeRunoffs();
    this.computeCornerWidth();
    this.computeBoundaryLimits();
    this.computeRacingLine();
    this.computeZones();
    this.computeSpeedProfile();
    this.computeBounds();

    // Pit lane along the main straight, like a real circuit: it leaves the outer edge of the
    // track near the start of the main straight, runs past the pit boxes at the start line,
    // and merges back before the first corner. Keep it compact, so a stop does not take
    // a very long time, but leave enough room for a smooth entry and exit.
    const entryBefore = clamp(Math.min(this.mainBack - 22, 190), 105, 190);
    const exitAfter = clamp(Math.min(this.mainFwd - 16, 115), 22, 115);
    this.pitShiftIn = clamp(entryBefore - 90, 35, 70);
    this.pitShiftOut = clamp(exitAfter - 8, 18, 55);
    this.pitEntryS = mod(this.L - entryBefore, this.L);
    this.pitExitS = exitAfter;
    this.pitBoxS = mod(this.L - 42, this.L);
    this.pitLaneOffset = this.halfWidth + 5.2;
    this.pitWallOffset = this.halfWidth + 0.8;
    this.pitLength = this.L - this.pitEntryS + this.pitExitS;
    this.pitBoxU = (this.L - 42) - this.pitEntryS;
    this.pitSide = PIT_SIDES[def.id] ?? this.choosePitSide();
    this.buildPitPath();

    this.centerLine = this.makeCenterLine(0);
    this.edgeLeft = this.makeCenterLine((i) => -(this.halfW[i] - 0.28));
    this.edgeRight = this.makeCenterLine((i) => this.halfW[i] - 0.28);
    this.racingLine = this.makeOffsetLine((i) => this.racingD[i]);
    this.buildCurbs();
    this.buildGrid();
    this.sectorS = [this.L / 3, (this.L * 2) / 3];
  }

  private buildCenterline(def: TrackDef): { x: Float64Array; y: Float64Array; length: number; originX: number; originY: number } {
    const entry = GEO[def.id];
    const custom = !!def.customGeometry && def.customGeometry.length >= 4;
    const source: number[][] = custom ? def.customGeometry! : (entry?.coords ?? []);
    if (source.length < 4) {
      // Extremely defensive fallback: an oval.
      const N = 800;
      const x = new Float64Array(N);
      const y = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        x[i] = Math.cos(a) * 500;
        y[i] = Math.sin(a) * 300;
      }
      return { x, y, length: def.length, originX: 0, originY: 0 };
    }

    let pts: [number, number][];
    if (custom) {
      // Private map coordinates are already metres in the editor frame.
      pts = source.map(([x, y]) => [x, y] as [number, number]);
    } else {
      let lon0 = 0;
      let lat0 = 0;
      for (const [lon, lat] of source) {
        lon0 += lon;
        lat0 += lat;
      }
      lon0 /= source.length;
      lat0 /= source.length;
      const cosLat = Math.cos((lat0 * Math.PI) / 180);
      pts = source.map(([lon, lat]) => [
        (lon - lon0) * 111320 * cosLat,
        -(lat - lat0) * 110540,
      ]);
    }

    // Remove duplicate closing point, then smooth with Chaikin (two passes).
    if (pts.length > 3 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 0.05) {
      pts.pop();
    }
    for (let pass = 0; pass < 2; pass++) {
      const out: [number, number][] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      pts = out;
    }

    const rawCum: number[] = [0];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      rawCum.push(rawCum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const rawLen = rawCum[rawCum.length - 1];
    // Real circuits keep their official length. A private map uses the real length of the
    // smoothed line, so lap times and the speed profile match the track that is drawn.
    const length = custom ? Math.max(400, rawLen) : def.length;
    const scale = custom ? 1 : length / rawLen;
    pts = pts.map((p) => [p[0] * scale, p[1] * scale]);
    // Cumulative lengths must be scaled with the points, or the resampling
    // runs past the last point and folds the track at the start line.
    const cum = rawCum.map((v) => v * scale);

    const N = Math.max(260, Math.min(5000, Math.round(length / 3)));
    const step = length / N;
    const x = new Float64Array(N);
    const y = new Float64Array(N);
    let j = 0;
    for (let n = 0; n < N; n++) {
      const target = n * step;
      while (j < pts.length - 1 && cum[j + 1] < target) j++;
      const a = pts[j];
      const b = pts[(j + 1) % pts.length];
      const segLen = cum[j + 1] - cum[j];
      const t = segLen > 1e-9 ? (target - cum[j]) / segLen : 0;
      x[n] = a[0] + (b[0] - a[0]) * t;
      y[n] = a[1] + (b[1] - a[1]) * t;
    }

    // Centre on the bounding box so world coordinates are compact and cache-friendly.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < N; i++) {
      minX = Math.min(minX, x[i]); maxX = Math.max(maxX, x[i]);
      minY = Math.min(minY, y[i]); maxY = Math.max(maxY, y[i]);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    for (let i = 0; i < N; i++) {
      x[i] -= cx;
      y[i] -= cy;
    }
    return { x, y, length, originX: cx, originY: cy };
  }

  private computeFrames(): void {
    const { N, x, y } = this;
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N;
      const b = (i + 1) % N;
      const dx = x[b] - x[a];
      const dy = y[b] - y[a];
      const len = Math.hypot(dx, dy) || 1;
      const tx = dx / len;
      const ty = dy / len;
      this.tx[i] = tx;
      this.ty[i] = ty;
      // Right-hand normal in screen/world coordinates (x right, y down).
      this.nx[i] = -ty;
      this.ny[i] = tx;
      this.angle[i] = Math.atan2(ty, tx);
    }
  }

  private computeCurvature(): void {
    const { N, angle, ds } = this;
    for (let i = 0; i < N; i++) {
      const a = angle[(i - 1 + N) % N];
      const b = angle[(i + 1) % N];
      this.kappa[i] = wrapAngle(b - a) / (2 * ds);
    }
    // Smooth curvature: cyclic box blur, three passes, radius 7 nodes (~21 m).
    let src = Float64Array.from(this.kappa);
    const radius = 8;
    for (let pass = 0; pass < 3; pass++) {
      const dst = new Float64Array(N);
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += src[(k + N) % N];
      for (let i = 0; i < N; i++) {
        dst[i] = sum / (radius * 2 + 1);
        sum += src[(i + radius + 1) % N] - src[(i - radius + N) % N];
      }
      src = dst;
    }
    this.kappaSmooth.set(src);
  }

  /**
   * Some corners are wider than the straights, like real circuits. Tight corners get extra
   * room on both sides; the extra width blends in and out gently. The start/finish straight
   * and the pit lane keep the base width.
   */
  /**
   * Find the straight that holds the start/finish line. Start with a strict curvature test
   * and loosen it until the straight is at least 300 m long (Monaco has a gentle bend on its
   * start straight).
   */
  private scanMainStraight(): { back: number; fwd: number } {
    const { N, kappaSmooth, ds, L } = this;
    const k = (i: number) => Math.abs(kappaSmooth[((i % N) + N) % N]);
    const scan = (th: number) => {
      let back = 0;
      let fwd = 0;
      while (back < L / 2 && k(-Math.round(back / ds) - 1) < th && k(-Math.round(back / ds)) < th) back += ds;
      while (fwd < L / 2 && k(Math.round((fwd + ds) / ds)) < th && k(Math.round(fwd / ds)) < th) fwd += ds;
      return { back, fwd };
    };
    let res = scan(0.0032);
    for (const th of [0.0032, 0.0045, 0.006, 0.008, 0.012, 0.016, 0.02, 0.03]) {
      res = scan(th);
      if (res.back + res.fwd >= 300) break;
    }
    return res;
  }

  /**
   * Real circuits do not have the same run-off everywhere. The outside of a corner has
   * more room for a gravel trap or asphalt apron; the inside is tight, and a street
   * circuit has asphalt and walls close to the road. Build one run-off width and
   * surface type for each side of every node.
   */
  private computeRunoffs(): void {
    const { N, kappaSmooth } = this;
    const base = Math.max(1.8, this.runoff);
    const style: 'asphalt' | 'gravel' | 'mixed' = this.def.runoffStyle
      ?? (this.def.theme === 'street' || this.def.theme === 'urban' || this.def.theme === 'marina' ? 'asphalt' : 'mixed');
    const rawR = new Float64Array(N);
    const rawL = new Float64Array(N);
    const gR = new Uint8Array(N);
    const gL = new Uint8Array(N);
    const win = Math.max(3, Math.round(42 / this.ds));
    for (let i = 0; i < N; i++) {
      // Find the strongest corner near this point (entry, apex and exit zones).
      let cMax = 0;
      for (let w = -win; w <= win; w++) {
        const k = kappaSmooth[(i + w + N) % N];
        const a = Math.abs(k);
        // Near the node counts more than far away along the straight.
        const weight = 1 - Math.abs(w) / (win + 1) * 0.55;
        if (a * weight > cMax) { cMax = a * weight; }
      }
      const corner = clamp((cMax - 0.0035) / 0.011, 0, 1);
      const local = Math.abs(kappaSmooth[i]);
      const insideSign = Math.sign(kappaSmooth[i]);
      for (const side of [-1, 1] as const) {
        const isInside = insideSign !== 0 && side === insideSign && local > 0.0045;
        let width: number;
        let gravel = false;
        if (style === 'asphalt') {
          width = base * (1 + corner * 0.14);
        } else if (isInside) {
          // Inside of a corner: a short asphalt apron, never a gravel trap.
          width = base * (0.55 + 0.18 * corner);
        } else {
          // Outside of a corner and the braking zone: the most run-off space.
          width = base * (0.9 + 0.58 * corner);
          gravel = corner > 0.22 && (style === 'gravel' || style === 'mixed');
          if (gravel) width += base * 0.24 * corner;
        }
        width = clamp(width, 1.8, 9.5);
        if (side === 1) { rawR[i] = width; gR[i] = gravel ? 1 : 0; }
        else { rawL[i] = width; gL[i] = gravel ? 1 : 0; }
      }
    }
    // Smooth the run-off edges so the barriers flow from corner to straight.
    const smoothSide = (src: Float64Array): Float64Array => {
      let cur = src;
      const r = Math.max(2, Math.round(18 / this.ds));
      for (let pass = 0; pass < 2; pass++) {
        const dst = new Float64Array(N);
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += cur[(k + N) % N];
        for (let i = 0; i < N; i++) {
          dst[i] = sum / (r * 2 + 1);
          sum += cur[(i + r + 1) % N] - cur[(i - r + N) % N];
        }
        cur = dst;
      }
      return cur;
    };
    const sR = smoothSide(rawR);
    const sL = smoothSide(rawL);
    let maxRunoff = 1.8;
    for (let i = 0; i < N; i++) {
      this.runoffR[i] = clamp(sR[i], 1.8, 9.5);
      this.runoffL[i] = clamp(sL[i], 1.8, 9.5);
      this.gravelR[i] = gR[i];
      this.gravelL[i] = gL[i];
      maxRunoff = Math.max(maxRunoff, this.runoffR[i], this.runoffL[i]);
    }
    this.limit = this.halfWidth + maxRunoff;
  }

  private computeBoundaryLimits(): void {
    let maxLimit = this.halfWidth + 1.8;
    for (let i = 0; i < this.N; i++) {
      this.boundaryR[i] = this.halfW[i] + this.runoffR[i];
      this.boundaryL[i] = this.halfW[i] + this.runoffL[i];
      maxLimit = Math.max(maxLimit, this.boundaryR[i], this.boundaryL[i]);
    }
    this.limit = maxLimit;
  }

  /** Distance from the centre line to the barrier on one side of a node (side: 1 = right, -1 = left). */
  boundaryAt(idx: number, side: 1 | -1): number {
    const i = ((idx % this.N) + this.N) % this.N;
    return side === 1 ? this.boundaryR[i] : this.boundaryL[i];
  }

  /** Distance from the centre line to the barrier at distance s along the lap. */
  limitAtS(s: number, side: 1 | -1): number {
    const i = Math.floor(mod(s, this.L) / this.ds) % this.N;
    return this.boundaryAt(i, side);
  }

  /** Run-off width beyond the road edge at one node. */
  runoffAt(idx: number, side: 1 | -1): number {
    const i = ((idx % this.N) + this.N) % this.N;
    return side === 1 ? this.runoffR[i] : this.runoffL[i];
  }

  private computeCornerWidth(): void {
    const { N, halfWidth, kappaSmooth, L } = this;
    const raw = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const k = Math.abs(kappaSmooth[i]);
      // Tight corners (radius under about 160 m) get the most; straights get nothing.
      raw[i] = clamp((k - 0.0062) / 0.011, 0, 1);
      const s = i * this.ds;
      // Keep the pit lane and the start grid at the base width.
      if (s > L - this.mainBack - 30 || s < this.mainFwd + 30) raw[i] = 0;
    }
    // Smooth the extra width over about 40 m each way so the road edges flow.
    const r = 13;
    let src = raw;
    for (let pass = 0; pass < 3; pass++) {
      const dst = new Float64Array(N);
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += src[(k + N) % N];
      for (let i = 0; i < N; i++) {
        dst[i] = sum / (r * 2 + 1);
        sum += src[(i + r + 1) % N] - src[(i - r + N) % N];
      }
      src = dst;
    }
    // Leave room for the kerb (0.95 m) and the barrier inside the run-off.
    const room = this.limit - 1.6 - halfWidth;
    const maxExtra = clamp(Math.min(halfWidth * 0.14, room), 0.15, 1.15);
    for (let i = 0; i < N; i++) this.halfW[i] = halfWidth + maxExtra * clamp(src[i] * 1.3, 0, 1);
  }

  /** Half width of the road at distance s along the lap. */
  halfWidthAt(s: number): number {
    const i = Math.floor(mod(s, this.L) / this.ds) % this.N;
    return this.halfW[i];
  }

  private computeRacingLine(): void {
    const { N, kappaSmooth } = this;
    let off = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      // Inside of a right-hand corner is a positive offset.
      const t = clamp(kappaSmooth[i] * 34, -0.64, 0.64);
      off[i] = t * this.halfW[i];
    }
    const radius = 26;
    for (let pass = 0; pass < 5; pass++) {
      const dst = new Float64Array(N);
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += off[(k + N) % N];
      for (let i = 0; i < N; i++) {
        dst[i] = sum / (radius * 2 + 1);
        sum += off[(i + radius + 1) % N] - off[(i - radius + N) % N];
      }
      off = dst;
    }
    for (let i = 0; i < N; i++) {
      const maxOff = this.halfW[i] * 0.68;
      this.racingD[i] = clamp(off[i], -maxOff, maxOff);
    }
  }

  private computeZones(): void {
    const { N, kappaSmooth, ds, L, angle } = this;
    const threshold = 0.0029; // radius > ~345 m counts as straight
    const straight = new Uint8Array(N);
    let straightCount = 0;
    for (let i = 0; i < N; i++) {
      if (Math.abs(kappaSmooth[i]) < threshold) {
        straight[i] = 1;
        straightCount++;
      }
    }
    if (straightCount < N * 0.08) {
      // Very twisty circuit: still create one zone, on the straightest quarter.
      let best = 0;
      let bestK = Infinity;
      for (let i = 0; i < N; i++) {
        let k = 0;
        for (let w = -20; w <= 20; w++) k += Math.abs(kappaSmooth[(i + w + N) % N]);
        if (k < bestK) { bestK = k; best = i; }
      }
      const startIdx = (best - 20 + N) % N;
      const endIdx = (best + 20) % N;
      this.zones.push({ index: 0, startS: startIdx * ds, endS: ((endIdx + 1) * ds) % L, len: 123, startIdx, endIdx, detectS: mod(startIdx * ds - 90, L) });
    } else {
      // Start scanning at a non-straight node so wraps across s=0 are handled.
      let anchor = 0;
      for (let i = 0; i < N; i++) {
        if (!straight[i]) { anchor = i; break; }
      }
      interface Seg { start: number; end: number; len: number; }
      const segs: Seg[] = [];
      let cur: { start: number; end: number } | null = null;
      let gap = 0;
      for (let k = 0; k < N; k++) {
        const i = (anchor + k) % N;
        if (straight[i]) {
          if (!cur) cur = { start: i, end: i };
          else cur.end = i;
          gap = 0;
        } else if (cur) {
          gap++;
          if (gap > 4) {
            segs.push({ ...cur, len: ((cur.end - cur.start + N) % N + 1) * ds });
            cur = null;
            gap = 0;
          }
        }
      }
      if (cur) segs.push({ ...cur, len: ((cur.end - cur.start + N) % N + 1) * ds });
      segs.sort((a, b) => b.len - a.len);
      const wanted = this.def.id === 'monaco' ? 1 : 2;
      const picked: Seg[] = [];
      for (const s of segs) {
        if (s.len < 185) continue;
        // Trim a small margin off each end so activation starts on the straight.
        const trim = Math.min(3, Math.floor(s.len / ds / 8));
        const startIdx = (s.start + trim) % N;
        const endIdx = (s.end - trim + N) % N;
        const len = ((endIdx - startIdx + N) % N + 1) * ds;
        if (len < 150) continue;
        picked.push({ start: startIdx, end: endIdx, len });
        if (picked.length >= wanted) break;
      }
      void angle;
      picked.sort((a, b) => a.start - b.start);
      picked.forEach((s, index) => {
        const startS = s.start * ds;
        const endS = mod((s.end + 1) * ds, L);
        this.zones.push({ index, startS, endS, len: s.len, startIdx: s.start, endIdx: s.end, detectS: mod(startS - 95, L) });
      });
    }
    // Mark nodes in zones for O(1) lookup.
    for (const z of this.zones) {
      let i = z.startIdx;
      let guard = 0;
      while (guard++ < N) {
        this.zoneMask[i] = 1;
        if (i === z.endIdx) break;
        i = (i + 1) % N;
      }
    }
  }

  private accelBase(v: number, inZone: boolean): number {
    const engine = 19 * (inZone ? 1.06 : 1) * (1 - v / SPEED_TOP);
    const drag = 0.25 + (inZone ? 0.000065 : 0.00013) * v * v;
    return engine - drag;
  }

  private computeSpeedProfile(): void {
    const { N, ds, kappaSmooth } = this;
    const v = new Float64Array(N);
    const brakeDecel = 35;
    for (let i = 0; i < N; i++) {
      const absK = Math.abs(kappaSmooth[i]);
      const R = clamp(1 / Math.max(absK, 1e-4), 15, 4000);
      const denom = 1 - LAT_B * R;
      let lim = SPEED_TOP;
      if (denom > 0.12) lim = Math.min(SPEED_TOP, Math.sqrt((LAT_A * R) / denom));
      v[i] = lim;
    }
    for (let iter = 0; iter < 5; iter++) {
      // Backward braking pass (two laps worth to settle wrap-around).
      for (let k = N * 2 - 1; k >= 0; k--) {
        const i = k % N;
        const next = (i + 1) % N;
        const allowed = Math.sqrt(v[next] * v[next] + 2 * brakeDecel * ds);
        if (v[i] > allowed) v[i] = allowed;
      }
      // Forward acceleration pass.
      for (let k = 0; k < N * 2; k++) {
        const i = k % N;
        const next = (i + 1) % N;
        const a = Math.max(0.04, this.accelBase(v[i], this.zoneMask[i] === 1));
        const allowed = Math.sqrt(v[i] * v[i] + 2 * a * ds);
        if (v[next] > allowed) v[next] = allowed;
      }
    }
    this.speedBase.set(v);
  }

  private computeBounds(): void {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < this.N; i++) {
      minX = Math.min(minX, this.x[i]); maxX = Math.max(maxX, this.x[i]);
      minY = Math.min(minY, this.y[i]); maxY = Math.max(maxY, this.y[i]);
    }
    const pad = this.limit + 16;
    this.bounds = { minX: minX - pad, maxX: maxX + pad, minY: minY - pad, maxY: maxY + pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 };
  }

  /** Lateral offset of the pit lane centre at distance u along the pit lane (signed, pit side). */
  pitLaneOffsetAtU(u: number): number {
    return this.pitOffsetForP(this.pitEntryS + clamp(u, 0, this.pitLength));
  }

  /**
   * Pit lane centre offset. The lane branches off the outer edge of the track at the entry
   * and merges back into the track edge at the exit, like a real pit lane.
   */
  private pitOffsetForP(p: number): number {
    const shiftIn = this.pitShiftIn;
    const shiftOut = this.pitShiftOut;
    const endP = this.L + this.pitExitS;
    const edgeD = this.halfWidth;
    let k: number;
    if (p <= this.pitEntryS + shiftIn) {
      k = smoothstep((p - this.pitEntryS) / shiftIn);
    } else if (p >= endP - shiftOut) {
      k = smoothstep((endP - p) / shiftOut);
    } else {
      k = 1;
    }
    return this.pitSide * (edgeD + (this.pitLaneOffset - edgeD) * k);
  }

  /** How open the pit lane is at distance p along the lap: 0 at the tips, 1 on the full-width part. */
  private pitWidthForP(p: number): number {
    const kIn = smoothstep((p - this.pitEntryS) / this.pitShiftIn);
    const kOut = smoothstep((this.L + this.pitExitS - p) / this.pitShiftOut);
    return Math.min(kIn, kOut);
  }

  /** True when this point of the lap and side of the track is taken by the pit lane complex. */
  pitZoneAt(s: number, side: 1 | -1): boolean {
    if (side !== this.pitSide) return false;
    const x = mod(s, this.L);
    return x >= this.pitEntryS || x <= this.pitExitS;
  }

  private choosePitSide(): 1 | -1 {
    const test = (side: 1 | -1): number => {
      const local = Math.max(110, this.pitShiftIn, this.pitShiftOut);
      const endP = this.L + this.pitExitS;
      let minClear = Infinity;
      for (let k = 0; k <= 36; k++) {
        const p = this.pitEntryS + (this.pitLength * k) / 36;
        const s = mod(p, this.L);
        let offK: number;
        const edgeD = this.halfWidth;
        if (p <= this.pitEntryS + this.pitShiftIn) { offK = smoothstep((p - this.pitEntryS) / this.pitShiftIn); }
        else if (p >= endP - this.pitShiftOut) { offK = smoothstep((endP - p) / this.pitShiftOut); }
        else offK = 1;
        const d = side * (edgeD + (this.pitLaneOffset - edgeD) * offK);
        const pos = this.posAt(s, d);
        // Compare against track nodes not on the main straight section.
        const idx = Math.floor(s / this.ds) % this.N;
        const skip = Math.ceil((this.L - this.pitEntryS + this.pitExitS + local) / this.ds);
        for (let i = 0; i < this.N; i += 2) {
          let diff = Math.abs(i - idx);
          diff = Math.min(diff, this.N - diff);
          if (diff < skip) continue;
          const dist = Math.hypot(pos.x - this.x[i], pos.y - this.y[i]);
          if (dist < minClear) minClear = dist;
        }
      }
      return minClear;
    };
    const right = test(1);
    const left = test(-1);
    return right >= left ? 1 : -1;
  }

  private buildPitPath(): void {
    const step = 2;
    const total = this.pitLength;
    const count = Math.max(8, Math.round(total / step));
    for (let i = 0; i <= count; i++) {
      const u = (total * i) / count;
      const sample = this.pitSampleAtU(u);
      this.pitPath.push(sample);
      // Lane edges: the lane opens from a point on the track edge at the entry and closes
      // back to a point on the track edge at the exit, so both ends merge smoothly.
      const p = this.pitEntryS + u;
      const s = mod(p, this.L);
      const dC = this.pitOffsetForP(p);
      const open = this.pitWidthForP(p);
      const half = this.pitLaneHalf * open;
      const inner = this.posAt(s, dC - this.pitSide * half);
      const outer = this.posAt(s, dC + this.pitSide * half);
      this.pitInner.push([inner.x, inner.y]);
      this.pitOuter.push([outer.x, outer.y]);
      if (open >= 0.999) this.pitCentre.push([sample.x, sample.y]);
    }
    // Walls along the full-width part of the lane only: the pit wall on the track side
    // and the back wall behind the garages.
    const startP = this.pitEntryS + this.pitShiftIn;
    const endP = this.L + this.pitExitS - this.pitShiftOut;
    const span = endP - startP;
    const wallCount = Math.max(2, Math.round(span / 2));
    for (let i = 0; i <= wallCount; i++) {
      const p = startP + (span * i) / wallCount;
      const s = mod(p, this.L);
      const dC = this.pitOffsetForP(p);
      const half = this.pitLaneHalf * this.pitWidthForP(p);
      const wall = this.posAt(s, this.pitSide * this.pitWallOffset);
      const back = this.posAt(s, dC + this.pitSide * (half + 0.6));
      this.pitWall.push([wall.x, wall.y]);
      this.pitBack.push([back.x, back.y]);
    }
  }

  private pitSampleAtU(u: number): PitSample {
    const p = this.pitEntryS + clamp(u, 0, this.pitLength);
    const s = mod(p, this.L);
    const d = this.pitOffsetForP(p);
    const pos = this.posAt(s, d);
    const eps = 2.5;
    const p2 = p + eps;
    const s2 = mod(p2, this.L);
    const pos2 = this.posAt(s2, this.pitOffsetForP(p2));
    const epsBack = p - 2.5 < this.pitEntryS ? 0 : 2.5;
    const posBack = epsBack > 0 ? this.posAt(mod(p - epsBack, this.L), this.pitOffsetForP(p - epsBack)) : pos;
    const dx = pos2.x - posBack.x;
    const dy = pos2.y - posBack.y;
    const angle = Math.atan2(dy, dx);
    return { u, s, x: pos.x, y: pos.y, angle };
  }

  pitPosAtU(u: number): PitSample {
    const count = this.pitPath.length - 1;
    const f = clamp(u / this.pitLength, 0, 1) * count;
    const i0 = Math.floor(f);
    const i1 = Math.min(count, i0 + 1);
    const t = f - i0;
    const a = this.pitPath[i0];
    const b = this.pitPath[i1];
    return {
      u,
      s: mod(this.pitEntryS + u, this.L),
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      angle: a.angle + wrapAngle(b.angle - a.angle) * t,
    };
  }

  private makeCenterLine(offset: number | ((i: number) => number)): [number, number][] {
    const at = typeof offset === 'function' ? offset : () => offset;
    const line: [number, number][] = [];
    for (let i = 0; i < this.N; i += 2) {
      const o = at(i);
      line.push([this.x[i] + this.nx[i] * o, this.y[i] + this.ny[i] * o]);
    }
    line.push(line[0]);
    return line;
  }

  private makeOffsetLine(offsetAt: (i: number) => number): [number, number][] {
    const line: [number, number][] = [];
    const step = 3;
    for (let i = 0; i < this.N; i += step) {
      const d = offsetAt(i);
      line.push([this.x[i] + this.nx[i] * d, this.y[i] + this.ny[i] * d]);
    }
    line.push(line[0]);
    return line;
  }

  private buildCurbs(): void {
    const { N, kappaSmooth, ds } = this;
    const corner = new Uint8Array(N);
    for (let i = 0; i < N; i++) corner[i] = Math.abs(kappaSmooth[i]) > 0.0065 ? 1 : 0;
    // Dilate corner zones by 5 nodes.
    const zone = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (!corner[i]) continue;
      for (let k = -5; k <= 5; k++) zone[(i + k + N) % N] = 1;
    }
    const quadFor = (i: number, side: -1 | 1): CurbQuad => {
      const j = (i + 1) % N;
      // Kerbs follow the local road width, so they stay on the edge of wide corners.
      const oiI = (this.halfW[i] + 0.08) * side;
      const oiJ = (this.halfW[j] + 0.08) * side;
      const ooI = (this.halfW[i] + 0.95) * side;
      const ooJ = (this.halfW[j] + 0.95) * side;
      void ds;
      return {
        pts: [
          this.x[i] + this.nx[i] * oiI, this.y[i] + this.ny[i] * oiI,
          this.x[j] + this.nx[j] * oiJ, this.y[j] + this.ny[j] * oiJ,
          this.x[j] + this.nx[j] * ooJ, this.y[j] + this.ny[j] * ooJ,
          this.x[i] + this.nx[i] * ooI, this.y[i] + this.ny[i] * ooI,
        ],
        color: Math.floor(i / 2) % 2 === 0 ? 'a' : 'b',
      };
    };
    for (let i = 0; i < N; i++) {
      if (!zone[i] && !zone[(i + 1) % N]) continue;
      if (!zone[i] && zone[(i + 1) % N]) continue;
      this.curbs.push(quadFor(i, 1), quadFor(i, -1));
    }
    // Track limits are judged from corner entry to the exit kerb (like real life), not on straights.
    const limit = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (!corner[i]) continue;
      for (let k = -8; k <= 22; k++) limit[(i + k + N) % N] = 1;
    }
    // No track limits on the main straight (start grid and pit lane).
    const backIdx = Math.ceil(this.mainBack / this.ds);
    const fwdIdx = Math.ceil(this.mainFwd / this.ds);
    for (let k = 0; k <= backIdx; k++) limit[(this.N - k) % this.N] = 0;
    for (let k = 0; k <= fwdIdx; k++) limit[k % this.N] = 0;
    this.limitZone.set(limit);
  }

  /** True when track limits are judged at this point of the lap (corner entry and exit kerb). */
  isLimitZone(s: number): boolean {
    const i = Math.floor(mod(s, this.L) / this.ds) % this.N;
    return this.limitZone[i] === 1;
  }

  private buildGrid(): void {
    for (let i = 0; i < 24; i++) {
      const row = Math.floor(i / 2);
      // F1 grid: cars alternate left/right every slot (P1 left, P2 right, P3 left ...).
      // Each row is 18 m apart and the two cars in a row are staggered by 8.5 m, so
      // every car has clear air and the pack is not one tight block at the start.
      const left = i % 2 === 0;
      const dist = -(24 + row * 18 + (left ? 0 : 8.5));
      const s = mod(dist, this.L);
      const d = (left ? -1 : 1) * this.halfWidth * 0.36;
      const pos = this.posAt(s, d);
      this.grid.push({ x: pos.x, y: pos.y, angle: pos.angle, s, d, dist });
    }
  }

  /** Find the closest centreline node and signed lateral offset. */
  nearest(px: number, py: number, hint = -1): NearestInfo {
    const { N, x, y } = this;
    let best = -1;
    let bestD2 = Infinity;
    if (hint >= 0 && hint < N) {
      for (let k = -34; k <= 34; k++) {
        const i = (hint + k + N) % N;
        const dx = px - x[i];
        const dy = py - y[i];
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) { bestD2 = d2; best = i; }
      }
    } else {
      for (let i = 0; i < N; i++) {
        const dx = px - x[i];
        const dy = py - y[i];
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) { bestD2 = d2; best = i; }
      }
    }
    const dx = px - x[best];
    const dy = py - y[best];
    const along = dx * this.tx[best] + dy * this.ty[best];
    const d = dx * this.nx[best] + dy * this.ny[best];
    const s = mod(best * this.ds + along, this.L);
    return { idx: best, d, along, s, distSq: bestD2 };
  }

  posAt(s: number, d = 0): { x: number; y: number; angle: number } {
    const u = mod(s, this.L) / this.ds;
    const i0 = Math.floor(u) % this.N;
    const i1 = (i0 + 1) % this.N;
    const t = u - Math.floor(u);
    const cx = this.x[i0] + (this.x[i1] - this.x[i0]) * t;
    const cy = this.y[i0] + (this.y[i1] - this.y[i0]) * t;
    const nx = this.nx[i0] + (this.nx[i1] - this.nx[i0]) * t;
    const ny = this.ny[i0] + (this.ny[i1] - this.ny[i0]) * t;
    const ang = this.angle[i0] + wrapAngle(this.angle[i1] - this.angle[i0]) * t;
    return { x: cx + nx * d, y: cy + ny * d, angle: ang };
  }

  sampleAtS(s: number, out: { tx: number; ty: number; nx: number; ny: number; angle: number; kappa: number }): void {
    const u = mod(s, this.L) / this.ds;
    const i0 = Math.floor(u) % this.N;
    const i1 = (i0 + 1) % this.N;
    const t = u - Math.floor(u);
    out.tx = this.tx[i0] + (this.tx[i1] - this.tx[i0]) * t;
    out.ty = this.ty[i0] + (this.ty[i1] - this.ty[i0]) * t;
    out.nx = this.nx[i0] + (this.nx[i1] - this.nx[i0]) * t;
    out.ny = this.ny[i0] + (this.ny[i1] - this.ny[i0]) * t;
    out.angle = this.angle[i0] + wrapAngle(this.angle[i1] - this.angle[i0]) * t;
    out.kappa = this.kappaSmooth[i0] + (this.kappaSmooth[i1] - this.kappaSmooth[i0]) * t;
  }

  speedAt(s: number): number {
    const u = mod(s, this.L) / this.ds;
    const i0 = Math.floor(u) % this.N;
    const i1 = (i0 + 1) % this.N;
    const t = u - Math.floor(u);
    return this.speedBase[i0] + (this.speedBase[i1] - this.speedBase[i0]) * t;
  }

  racingOffsetAt(s: number): number {
    const u = mod(s, this.L) / this.ds;
    const i0 = Math.floor(u) % this.N;
    const i1 = (i0 + 1) % this.N;
    const t = u - Math.floor(u);
    return this.racingD[i0] + (this.racingD[i1] - this.racingD[i0]) * t;
  }

  zoneAtS(s: number): AeroZone | null {
    const u = mod(s, this.L) / this.ds;
    const i = Math.round(u) % this.N;
    if (!this.zoneMask[i]) return null;
    for (const z of this.zones) {
      if (z.startIdx <= z.endIdx) {
        if (i >= z.startIdx && i <= z.endIdx) return z;
      } else if (i >= z.startIdx || i <= z.endIdx) return z;
    }
    return null;
  }

  /** True when a forward-moving car at prevS crossed pointS on its way to newS. */
  crossed(prevS: number, newS: number, pointS: number): boolean {
    const travel = mod(newS - prevS, this.L);
    const toPoint = mod(pointS - prevS, this.L);
    return toPoint > 1e-6 && toPoint <= travel + 1e-6 && travel < this.L * 0.5;
  }

  /** Distance from a point to the track centreline (brute force; used for scenery placement). */
  distanceToCenterline(px: number, py: number): number {
    let best = Infinity;
    for (let i = 0; i < this.N; i += 2) {
      const dx = px - this.x[i];
      const dy = py - this.y[i];
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  /** Predicted base lap time at pace factors, used for simulated sessions and tests. */
  predictLapTime(paceFactor: number): number {
    let t = 0;
    const factor = Math.max(0.5, paceFactor);
    for (let i = 0; i < this.N; i++) {
      t += this.ds / (this.speedBase[i] * factor);
    }
    return t;
  }
}

const trackCache = new Map<string, Track>();

/**
 * Build a circuit. Pass the player's private maps to resolve a Map Builder track id.
 * Private maps are cached by their update time, so an edited map is rebuilt at once.
 */
export function buildTrack(id: string, customTracks?: CustomTrack[] | null): Track {
  const def = resolveTrackDef(id, customTracks) ?? getTrack(id);
  const key = def.isCustom ? `${def.id}:${def.customUpdatedAt ?? 0}` : def.id;
  let t = trackCache.get(key);
  if (!t) {
    t = new Track(def);
    trackCache.set(key, t);
  }
  return t;
}

export function clearTrackCache(): void {
  trackCache.clear();
}
