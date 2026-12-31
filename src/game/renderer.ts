import type { RaceEngine, CarState } from './engine';
import type { Track } from './track';
import type { CarDrawSpec } from './carArt';
import { drawCar } from './carArt';
import {
  buildScenery,
  type DecorItem,
  type FieldPatch,
  type Scenery,
} from './scenery';
import { TEAMS } from '../data/teams';
import { TYRES } from './tyres';
import { clamp, darken, hexToRgba, mod, wrapAngle, lighten } from '../core/format';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  grow: number;
  color: string;
  alpha: number;
  kind: 'spark' | 'puff' | 'boost';
  drag: number;
}

interface PitBox {
  x: number;
  y: number;
  rot: number;
  color: string;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

const DECOR_LAYER: Record<DecorItem['kind'], number> = {
  yacht: 0, building: 1, paddock: 2, grandstand: 3, tent: 4, rock: 5, hay: 5, tree: 6, palm: 6, bush: 7, light: 8,
};

function makePath(points: [number, number][]): Path2D {
  const p = new Path2D();
  if (!points.length) return p;
  p.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) p.lineTo(points[i][0], points[i][1]);
  return p;
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly eng: RaceEngine;
  private readonly track: Track;
  private readonly scene: Scenery;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private destroyed = false;
  private ro: ResizeObserver | null = null;
  private time = 0;
  private cam = { x: 0, y: 0, rot: 0, zoom: 7, init: false };
  private particles: Particle[] = [];
  private rain: RainDrop[] = [];
  private prevSpeeds = new WeakMap<CarState, number>();
  private lastGear: { aero: Path2D; barrierL: Path2D; barrierR: Path2D; pit: Path2D; pitEdgeL: Path2D; pitEdgeR: Path2D; pitCentre: Path2D; pitWall: Path2D; pitBack: Path2D; zones: { left: Path2D; right: Path2D }[] };
  private pitBoxes: PitBox[] = [];
  private grassPattern: CanvasPattern | null = null;
  private roadPaths: { full: Path2D; band: Path2D } | null = null;
  private runoffAsphalt: Path2D[] = [];
  private runoffGravel: Path2D[] = [];
  /** One marshal post every ~200 m, on the outside of the barrier. */
  private marshalPosts: { s: number; idx: number; side: 1 | -1; x: number; y: number; angle: number }[] = [];

  constructor(canvas: HTMLCanvasElement, track: Track, engine: RaceEngine) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.track = track;
    this.eng = engine;
    this.scene = buildScenery(track, track.def);
    this.scene.decor.sort((a, b) => DECOR_LAYER[a.kind] - DECOR_LAYER[b.kind]);

    // Pre-build paths.
    const T = this.track;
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
    const barrierL = barrierPath(1);
    const barrierR = barrierPath(-1);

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
    for (const side of [-1, 1] as const) {
      this.runoffAsphalt.push(runoffPath(side, 0, T.N));
      const flags = side === 1 ? T.gravelR : T.gravelL;
      // Find contiguous gravel runs (including one that wraps over the start line).
      let firstAsphalt = 0;
      while (firstAsphalt < T.N && flags[firstAsphalt]) firstAsphalt++;
      if (firstAsphalt === T.N) {
        this.runoffGravel.push(runoffPath(side, 0, T.N));
      } else {
        let k = 1;
        while (k <= T.N) {
          const i = (firstAsphalt + k) % T.N;
          if (flags[i]) {
            const runStart = i;
            let len = 0;
            while (len < T.N && flags[(runStart + len) % T.N]) len++;
            const padStart = (runStart - 3 + T.N) % T.N;
            this.runoffGravel.push(runoffPath(side, padStart, len + 6));
            k += len;
          } else {
            k++;
          }
        }
      }
    }

    // Marshal posts around the lap, outside the barrier. Alternating sides keep every sector covered.
    {
      const spacing = clamp(T.L / 12, 150, 250);
      const count = Math.max(6, Math.min(24, Math.round(T.L / spacing)));
      for (let k = 0; k < count; k++) {
        const s = ((k + 0.5) / count) * T.L;
        const idx = Math.floor(s / T.ds) % T.N;
        let side: 1 | -1 = k % 2 === 0 ? -1 : 1;
        if (T.pitZoneAt(s, side)) side = side === 1 ? -1 : 1;
        const off = side * (T.boundaryAt(idx, side) + 2.1);
        this.marshalPosts.push({
          s, idx, side,
          x: T.x[idx] + T.nx[idx] * off,
          y: T.y[idx] + T.ny[idx] * off,
          angle: T.angle[idx],
        });
      }
    }

    // Pit lane surface: a ribbon whose edges meet on the track edge at both ends.
    const pit = new Path2D();
    if (T.pitOuter.length >= 2 && T.pitInner.length === T.pitOuter.length) {
      pit.moveTo(T.pitOuter[0][0], T.pitOuter[0][1]);
      for (let i = 1; i < T.pitOuter.length; i++) pit.lineTo(T.pitOuter[i][0], T.pitOuter[i][1]);
      for (let i = T.pitInner.length - 1; i >= 0; i--) pit.lineTo(T.pitInner[i][0], T.pitInner[i][1]);
      pit.closePath();
    }
    const zonePaths: { left: Path2D; right: Path2D }[] = [];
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
      zonePaths.push({ left: makePath(left), right: makePath(right) });
    }
    const aero = new Path2D();
    aero.addPath(makePath(T.centerLine));
    this.lastGear = {
      aero,
      barrierL,
      barrierR,
      pit,
      pitEdgeL: makePath(T.pitInner),
      pitEdgeR: makePath(T.pitOuter),
      pitCentre: makePath(T.pitCentre),
      pitWall: makePath(T.pitWall),
      pitBack: makePath(T.pitBack),
      zones: zonePaths,
    };

    // Pit garage boxes along the far side of the pit lane, two per team.
    const span = 70;
    for (let k = 0; k < TEAMS.length * 2; k++) {
      const u = clamp(T.pitBoxU - span / 2 + (k + 0.5) * (span / (TEAMS.length * 2)), 0, T.pitLength);
      const s = T.pitPosAtU(u);
      const nx = -Math.sin(s.angle);
      const ny = Math.cos(s.angle);
      const side = T.pitSide;
      this.pitBoxes.push({
        x: s.x + nx * side * 4.25,
        y: s.y + ny * side * 4.25,
        rot: s.angle,
        color: TEAMS[Math.floor(k / 2)].color,
      });
    }

    this.resize();
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
    }
    this.initRain();
  }

  destroy(): void {
    this.destroyed = true;
    this.ro?.disconnect();
    this.ro = null;
  }

  onCameraChanged(): void {
    this.cam.init = false;
  }

  private resize(): void {
    if (this.destroyed) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || this.canvas.clientWidth || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || this.canvas.clientHeight || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w !== this.w || h !== this.h || dpr !== this.dpr) {
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.initRain();
    }
  }

  private initRain(): void {
    const count = Math.round(clamp((this.w * this.h) / 8200, 50, 190));
    this.rain = [];
    for (let i = 0; i < count; i++) {
      this.rain.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        len: 12 + Math.random() * 22,
        speed: 650 + Math.random() * 650,
        alpha: 0.12 + Math.random() * 0.25,
      });
    }
  }

  // ─────────────────────────────── Frame ───────────────────────────────

  render(rawDt: number): void {
    if (this.destroyed) return;
    if (this.canvas.width === 0 || this.canvas.height === 0) return;
    // Detect CSS resizes even if ResizeObserver missed a beat.
    const rect = this.canvas.getBoundingClientRect();
    if (Math.round(rect.width) !== this.w || Math.round(rect.height) !== this.h) this.resize();

    const eng = this.eng;
    const dt = eng.paused ? 0 : Math.min(rawDt, 0.05);
    this.time += dt;
    const ctx = this.ctx;
    const pal = this.scene.palette;
    const wet = eng.wetness > 0.5;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = pal.ground;
    ctx.fillRect(0, 0, this.w, this.h);

    this.updateCamera(dt);
    if (!eng.paused) {
      this.drainEngineFx();
      this.spawnContinuousFx(dt);
      this.updateParticles(dt);
    }

    const shake = eng.paused ? 0 : eng.shake;
    const sx = (Math.random() * 2 - 1) * shake * 7;
    const sy = (Math.random() * 2 - 1) * shake * 7;

    ctx.save();
    ctx.translate(this.w / 2 + sx, this.h / 2 + sy);
    ctx.rotate(this.cam.rot);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);

    const viewR = this.viewRadius();
    this.drawFields(viewR);
    this.drawWater(viewR);
    this.drawDecorLayer(viewR);
    this.drawTrack(pal, wet);
    this.drawMarshals(viewR);
    this.drawPitBoxes(viewR);
    this.drawPitMarks(viewR);
    this.drawYellowFlags(viewR);
    this.drawBlueFlags(viewR);
    this.drawCars(viewR, pal.night, wet);
    this.drawGantry();
    this.drawParticles();
    this.drawFloodlights(viewR, pal.night);
    ctx.restore();

    // Screen-space post effects.
    if (wet) this.drawRain(dt);
    if (eng.phase === 'racing' && !eng.paused) this.drawSpeedLines();
    this.drawVignette(pal.night, wet);
  }

  private viewRadius(): number {
    return Math.hypot(this.w, this.h) / 2 / this.cam.zoom + 20;
  }

  private updateCamera(dt: number): void {
    const eng = this.eng;
    const p = eng.player;
    // Safety: never move the camera to a bad car position. Keep the last good view.
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.angle)) return;
    if (!Number.isFinite(this.cam.x) || !Number.isFinite(this.cam.y) || !Number.isFinite(this.cam.rot) || !Number.isFinite(this.cam.zoom)) {
      this.cam.init = false;
    }
    // Narrow screens (phones) get a closer view, so the car is easy to see.
    const base = clamp(Math.min(this.w, this.h) / 94, 5.6, 8.8);
    const chase = eng.cameraMode === 'chase';
    let targetZoom = chase ? base : base * 0.9;
    if (eng.phase === 'prestart') targetZoom *= 0.8;
    else if (eng.phase === 'lights') targetZoom *= 0.9;
    if (!chase) targetZoom = base * 0.92;
    let tx = p.x;
    let ty = p.y;
    if (chase) {
      const ahead = 6.5 + p.v * 0.085;
      tx += Math.cos(p.angle) * ahead;
      ty += Math.sin(p.angle) * ahead;
    }
    const targetRot = chase ? -Math.PI / 2 - p.angle : 0;
    if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(targetRot) || !Number.isFinite(targetZoom)) return;
    if (!this.cam.init) {
      this.cam.x = tx; this.cam.y = ty; this.cam.rot = targetRot; this.cam.zoom = targetZoom; this.cam.init = true;
      return;
    }
    // If the car jumps a long way at once (restart, reset, a glitch), snap back to it at once.
    if (Math.hypot(tx - this.cam.x, ty - this.cam.y) > 140) {
      this.cam.x = tx; this.cam.y = ty; this.cam.rot = targetRot; this.cam.zoom = targetZoom;
      return;
    }
    const posK = 1 - Math.exp(-dt * 11);
    this.cam.x += (tx - this.cam.x) * posK;
    this.cam.y += (ty - this.cam.y) * posK;
    const rotK = 1 - Math.exp(-dt * (chase ? 7 : 12));
    this.cam.rot += wrapAngle(targetRot - this.cam.rot) * rotK;
    const zoomK = 1 - Math.exp(-dt * 3.2);
    this.cam.zoom += (targetZoom - this.cam.zoom) * zoomK;
  }

  private visible(x: number, y: number, margin = 0): boolean {
    return Math.hypot(x - this.cam.x, y - this.cam.y) < this.viewRadius() + margin;
  }

  // ─────────────────────────────── Scenery ───────────────────────────────

  private groundTexture(): CanvasPattern | null {
    if (this.grassPattern) return this.grassPattern;
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    const g = c.getContext('2d');
    if (!g) return null;
    for (let i = 0; i < 520; i++) {
      const x = Math.random() * 160;
      const y = Math.random() * 160;
      const light = Math.random() > 0.54;
      g.strokeStyle = light
        ? `rgba(255,255,255,${(0.03 + Math.random() * 0.045).toFixed(3)})`
        : `rgba(0,0,0,${(0.045 + Math.random() * 0.06).toFixed(3)})`;
      g.lineWidth = 0.8 + Math.random() * 1.1;
      const len = 2 + Math.random() * 5;
      const ang = -1.15 + (Math.random() - 0.5) * 0.8;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      g.stroke();
    }
    const pat = this.ctx.createPattern(c, 'repeat');
    if (pat && typeof DOMMatrix !== 'undefined') {
      try { pat.setTransform(new DOMMatrix().scale(0.26)); } catch { /* older browsers */ }
    }
    this.grassPattern = pat;
    return pat;
  }

  private drawFields(viewR: number): void {
    const ctx = this.ctx;
    const R = viewR + 90;
    // Mown turf bands under everything else.
    ctx.save();
    ctx.translate(this.cam.x, this.cam.y);
    ctx.rotate(-0.42);
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    for (let y = -R; y < R; y += 34) ctx.fillRect(-R, y, R * 2, 15);
    ctx.restore();
    // Organic grass / sand / gravel flecks.
    const pat = this.groundTexture();
    if (pat) {
      ctx.save();
      ctx.fillStyle = pat;
      ctx.fillRect(this.cam.x - R, this.cam.y - R, R * 2, R * 2);
      ctx.restore();
    }
    for (const p of this.scene.fields) {
      if (Math.hypot(p.x - this.cam.x, p.y - this.cam.y) > viewR + Math.max(p.w, p.h) * 0.65) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = p.alpha;
      if (p.shape === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(0, 0, p.w / 2, p.h / 2, 0, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      } else if (p.shape === 'runway') {
        this.drawFieldRect(p, true);
      } else {
        this.drawFieldRect(p, p.stripes);
      }
      ctx.restore();
    }
  }

  private drawFieldRect(p: FieldPatch, stripes: boolean): void {
    const ctx = this.ctx;
    const x = -p.w / 2;
    const y = -p.h / 2;
    ctx.beginPath();
    ctx.roundRect(x, y, p.w, p.h, p.shape === 'runway' ? 1.5 : 18);
    ctx.fillStyle = p.color;
    ctx.fill();
    if (stripes) {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = p.shape === 'runway' ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.07)';
      ctx.lineWidth = p.shape === 'runway' ? 0.55 : Math.max(3, p.h / 28);
      ctx.setLineDash(p.shape === 'runway' ? [10, 12] : []);
      if (p.shape === 'runway') {
        ctx.beginPath();
        ctx.moveTo(x + 12, 0);
        ctx.lineTo(x + p.w - 12, 0);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 1.2;
        for (let k = 0; k < 5; k++) {
          ctx.beginPath();
          ctx.moveTo(x + 6 + k * 2.2, -p.h / 2 + 3);
          ctx.lineTo(x + 6 + k * 2.2, p.h / 2 - 3);
          ctx.moveTo(x + p.w - 6 - k * 2.2, -p.h / 2 + 3);
          ctx.lineTo(x + p.w - 6 - k * 2.2, p.h / 2 - 3);
          ctx.stroke();
        }
      } else {
        for (let sy = y + 12; sy < y + p.h; sy += 26) {
          ctx.beginPath();
          ctx.moveTo(x, sy);
          ctx.lineTo(x + p.w, sy);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  private drawWater(viewR: number): void {
    const ctx = this.ctx;
    const pal = this.scene.palette;
    for (const w of this.scene.water) {
      if (Math.hypot(w.x - this.cam.x, w.y - this.cam.y) > viewR + Math.max(w.rx, w.ry) + 20) continue;
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(w.rot);
      // Shore
      ctx.beginPath();
      ctx.ellipse(0, 0, w.rx + 9, w.ry + 9, 0, 0, Math.PI * 2);
      ctx.fillStyle = pal.shore;
      ctx.fill();
      // Deep water
      ctx.beginPath();
      ctx.ellipse(0, 0, w.rx, w.ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = pal.waterDeep;
      ctx.fill();
      // Shallows
      ctx.beginPath();
      ctx.ellipse(-w.rx * 0.03, -w.ry * 0.04, w.rx * 0.9, w.ry * 0.86, 0, 0, Math.PI * 2);
      ctx.fillStyle = pal.water;
      ctx.fill();
      // Specular highlight
      ctx.beginPath();
      ctx.ellipse(-w.rx * 0.28, -w.ry * 0.28, w.rx * 0.42, w.ry * 0.3, -0.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fill();
      // Animated ripples
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      for (let k = 0; k < 4; k++) {
        const phase = this.time * 0.35 + k * 1.7;
        const cx = Math.cos(phase) * w.rx * 0.42;
        const cy = Math.sin(phase * 0.8 + k) * w.ry * 0.4;
        const rw = 10 + ((phase * 3 + k * 7) % 18);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rw, rw * 0.34, 0, 0.15, Math.PI - 0.4);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawDecorLayer(viewR: number): void {
    for (const item of this.scene.decor) {
      const margin = item.kind === 'building' || item.kind === 'grandstand' || item.kind === 'paddock' ? item.size + 12 : item.size + 6;
      if (Math.hypot(item.x - this.cam.x, item.y - this.cam.y) > viewR + margin) continue;
      switch (item.kind) {
        case 'building': this.drawBuilding(item); break;
        case 'grandstand': this.drawGrandstand(item); break;
        case 'paddock': this.drawPaddock(item); break;
        case 'tree': this.drawTree(item); break;
        case 'palm': this.drawPalm(item); break;
        case 'bush': this.drawBush(item); break;
        case 'rock': this.drawRock(item); break;
        case 'tent': this.drawTent(item); break;
        case 'hay': this.drawHay(item); break;
        case 'yacht': this.drawYacht(item); break;
        default: break;
      }
    }
  }

  private drawBuilding(item: DecorItem): void {
    const ctx = this.ctx;
    const pal = this.scene.palette;
    const { w, h } = item;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rot);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 4, -h / 2 + 5, w, h, 1.4);
    ctx.fill();
    // body
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 1.4);
    ctx.fill();
    // roof inset
    ctx.fillStyle = item.color2;
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 2.2, -h / 2 + 2.2, w - 4.4, h - 4.4, 0.8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, (h - 6) * 0.34);
    // Rooftop units
    const v = item.variant;
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    if (v % 2 === 0) {
      ctx.fillRect(-w * 0.22, -h * 0.15, w * 0.19, h * 0.14);
      ctx.fillRect(w * 0.05, h * 0.05, w * 0.15, h * 0.16);
    } else {
      ctx.fillRect(-w * 0.3, h * 0.04, w * 0.28, h * 0.12);
      ctx.fillRect(w * 0.12, -h * 0.22, w * 0.13, h * 0.2);
    }
    // Window bands on the long edges.
    const cols = Math.max(3, Math.floor(w / 4.2));
    const litProb = pal.night ? 0.68 : 0.06;
    const winH = 1.35;
    for (let i = 0; i < cols; i++) {
      const wx = -w / 2 + 1.3 + i * ((w - 2.6) / cols);
      for (const wy of [-h / 2 + 0.75, h / 2 - 0.75 - winH]) {
        const lit = ((item.seed + i * 7 + (wy > 0 ? 3 : 0)) % 100) / 100 < litProb;
        ctx.fillStyle = lit ? pal.windowLit : pal.windowDark;
        ctx.fillRect(wx, wy, (w - 2.6) / cols - 0.9, winH);
      }
    }
    // Night neon outlines.
    if (pal.night && item.accent) {
      ctx.strokeStyle = hexToRgba(item.accent, 0.82);
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 0.4, -h / 2 + 0.4, w - 0.8, h - 0.8, 1.2);
      ctx.stroke();
      ctx.fillStyle = hexToRgba(item.accent, 0.28);
      ctx.fillRect(-w / 2 + 1.6, -h / 2 + 1.6, w - 3.2, 1.1);
    }
    ctx.restore();
  }

  private drawGrandstand(item: DecorItem): void {
    const ctx = this.ctx;
    const pal = this.scene.palette;
    const { w, h } = item;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rot);
    // Drop shadow and concrete concourse.
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 2.4, -h / 2 + 3, w, h, 1.5);
    ctx.fill();
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 1.2);
    ctx.fill();
    // Darker seating bowl with tier steps.
    const bowlX = -w / 2 + 0.9;
    const bowlY = -h / 2 + 0.9;
    const bowlW = w - 1.8;
    const bowlH = h - 1.8;
    ctx.fillStyle = darken(item.color2, 0.3);
    ctx.beginPath();
    ctx.roundRect(bowlX, bowlY, bowlW, bowlH, 0.6);
    ctx.fill();
    const rows = Math.max(5, Math.round(bowlH / 1.55));
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 0.15;
    for (let r = 1; r < rows; r++) {
      const ry = bowlY + (r / rows) * bowlH;
      ctx.beginPath();
      ctx.moveTo(bowlX, ry);
      ctx.lineTo(bowlX + bowlW, ry);
      ctx.stroke();
    }
    // Crowd: small seat-level dots with stair aisles.
    const cols = Math.max(8, Math.floor(bowlW / 1.3));
    const stepX = bowlW / cols;
    const stepY = bowlH / rows;
    const accents = pal.seatAccent;
    for (let r = 0; r < rows; r++) {
      const cy = bowlY + (r + 0.5) * stepY;
      for (let c = 0; c < cols; c++) {
        if (c % 7 === 0) continue;
        const hash = (item.seed + c * 13 + r * 29) % 19;
        if (hash < 2) continue;
        ctx.fillStyle = accents[(item.seed + c * 3 + r * 5) % accents.length];
        ctx.globalAlpha = hash < 5 ? 0.42 : 0.8;
        ctx.beginPath();
        ctx.arc(bowlX + (c + 0.5) * stepX, cy, 0.37, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // Roof canopy over the rear rows with ribs and fascia.
    const roofY = -h / 2 + 1.0;
    const roofH = h * 0.34;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-w / 2 + 2.2, roofY + 0.45, w - 4.4, roofH);
    ctx.fillStyle = lighten(pal.grandstand[0], 0.16);
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 1.6, roofY, w - 3.2, roofH, 0.45);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,38,50,0.22)';
    ctx.lineWidth = 0.14;
    const ribs = Math.max(4, Math.floor((w - 6) / 5.5));
    for (let i = 0; i <= ribs; i++) {
      const rx = -w / 2 + 2.2 + (i / ribs) * (w - 4.4);
      ctx.beginPath();
      ctx.moveTo(rx, roofY + 0.25);
      ctx.lineTo(rx, roofY + roofH - 0.25);
      ctx.stroke();
    }
    ctx.fillStyle = item.accent;
    ctx.fillRect(-w / 2 + 1.6, roofY + roofH - 0.62, w - 3.2, 0.42);
    ctx.fillRect(-w / 2 + 1.6, roofY + 0.18, w - 3.2, 0.26);
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 0.25, -h / 2, 0.7, h, 0.3);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(w / 2 - 0.95, -h / 2, 0.7, h, 0.3);
    ctx.fill();
    ctx.restore();
  }

  private drawPaddock(item: DecorItem): void {
    const ctx = this.ctx;
    const pal = this.scene.palette;
    const { w, h } = item;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rot);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 4, -h / 2 + 5, w, h, 1.6);
    ctx.fill();
    ctx.fillStyle = pal.building[1];
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 1.4);
    ctx.fill();
    // Roof sections
    ctx.fillStyle = item.color2;
    for (let i = 0; i < 5; i++) {
      const sw = (w - 4) / 5;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 2 + i * sw + 0.4, -h / 2 + 2.2, sw - 0.8, h - 4.4, 0.6);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, 1.4);
    // Rooftop solar / AC strips
    ctx.fillStyle = 'rgba(20,40,65,0.45)';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(-w / 2 + 7 + i * ((w - 14) / 4), -h * 0.1, (w - 18) / 5.5, h * 0.22);
    }
    // Team colour garage stripe on both edges
    const boxW = (w - 6) / (TEAMS.length * 2);
    for (let i = 0; i < TEAMS.length * 2; i++) {
      ctx.fillStyle = TEAMS[Math.floor(i / 2)].color;
      ctx.fillRect(-w / 2 + 3 + i * boxW, h / 2 - 1.2, boxW - 0.4, 1.2);
      ctx.fillRect(-w / 2 + 3 + i * boxW, -h / 2, boxW - 0.4, 1.2);
    }
    if (pal.night) {
      ctx.strokeStyle = hexToRgba(item.accent, 0.7);
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1);
    }
    ctx.restore();
  }

  private drawTree(item: DecorItem): void {
    const ctx = this.ctx;
    const s = item.size;
    ctx.save();
    ctx.translate(item.x, item.y);
    if (item.variant === 1) {
      // Conifer: star-shaped canopy from above.
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.arc(s * 0.32, s * 0.42, s * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(item.rot);
      ctx.fillStyle = item.color;
      ctx.beginPath();
      const spikes = 9;
      for (let i = 0; i < spikes * 2; i++) {
        const a = (i / (spikes * 2)) * Math.PI * 2;
        const r = i % 2 === 0 ? s * 1.06 : s * 0.62;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = item.color2;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const a = (i / (spikes * 2)) * Math.PI * 2 + 0.25;
        const r = i % 2 === 0 ? s * 0.68 : s * 0.38;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.17, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.arc(s * 0.42, s * 0.5, s * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(-s * 0.22, s * 0.12, s * 0.7, 0, Math.PI * 2);
      ctx.arc(s * 0.26, s * 0.18, s * 0.62, 0, Math.PI * 2);
      ctx.arc(s * 0.05, -s * 0.24, s * 0.66, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = item.color2;
      ctx.beginPath();
      ctx.arc(-s * 0.05, -s * 0.22, s * 0.42, 0, Math.PI * 2);
      ctx.arc(-s * 0.26, 0, s * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPalm(item: DecorItem): void {
    const ctx = this.ctx;
    const s = item.size;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.fillStyle = 'rgba(0,0,0,0.27)';
    ctx.beginPath();
    ctx.ellipse(s * 0.38, s * 0.45, s * 0.75, s * 0.5, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(item.rot);
    const leaves = 8;
    for (let i = 0; i < leaves; i++) {
      ctx.save();
      ctx.rotate((i / leaves) * Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? item.color : item.color2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * 0.45, -s * 0.38, s * 1.02, 0.06 * s);
      ctx.quadraticCurveTo(s * 0.45, s * 0.26, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#7a5b36';
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.arc(-s * 0.05, -s * 0.05, s * 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBush(item: DecorItem): void {
    const ctx = this.ctx;
    const s = item.size;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.arc(s * 0.3, s * 0.35, s * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(-s * 0.4, 0, s * 0.62, 0, Math.PI * 2);
    ctx.arc(s * 0.38, s * 0.06, s * 0.58, 0, Math.PI * 2);
    ctx.arc(0, -s * 0.28, s * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = item.color2;
    ctx.beginPath();
    ctx.arc(0, -s * 0.2, s * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawRock(item: DecorItem): void {
    const ctx = this.ctx;
    const s = item.size;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rot);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(s * 0.28, s * 0.36, s * 1.05, s * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.moveTo(s * 1.05, 0.1 * s);
    ctx.lineTo(s * 0.55, -s * 0.68);
    ctx.lineTo(-s * 0.22, -s * 0.86);
    ctx.lineTo(-s * 0.98, -s * 0.18);
    ctx.lineTo(-s * 0.8, s * 0.58);
    ctx.lineTo(s * 0.2, s * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = item.color2;
    ctx.globalAlpha = 0.62;
    ctx.beginPath();
    ctx.moveTo(s * 0.55, -s * 0.68);
    ctx.lineTo(-s * 0.22, -s * 0.86);
    ctx.lineTo(-s * 0.08, -s * 0.2);
    ctx.lineTo(s * 0.48, -s * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawTent(item: DecorItem): void {
    const ctx = this.ctx;
    const { w, h } = item;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rot);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.moveTo(2 + w * 0.5, 3);
    ctx.lineTo(w * 0.15 + 2, h * 0.5 + 3);
    ctx.lineTo(-w * 0.5 + 2, h * 0.5 + 3);
    ctx.lineTo(-w * 0.5 + 2, -h * 0.3 + 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.moveTo(w * 0.52, 0);
    ctx.lineTo(w * 0.1, h * 0.52);
    ctx.lineTo(-w * 0.52, h * 0.52);
    ctx.lineTo(-w * 0.52, -h * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = item.accent;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(w * 0.52, 0);
    ctx.lineTo(-w * 0.52, 0);
    ctx.moveTo(-w * 0.2, -h * 0.3);
    ctx.lineTo(-w * 0.2, h * 0.52);
    ctx.stroke();
    ctx.restore();
  }

  private drawHay(item: DecorItem): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rot);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(0.4, 0.5, 1.8, 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.roundRect(-1.5, -0.85, 3.0, 1.7, 0.5);
    ctx.fill();
    ctx.strokeStyle = item.color2;
    ctx.lineWidth = 0.18;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 0.9, -0.75);
      ctx.lineTo(i * 0.9, 0.75);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawYacht(item: DecorItem): void {
    const ctx = this.ctx;
    const { w, h } = item;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rot);
    // Wake trails
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 0.45;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w / 2 - 1, -h * 0.3);
    ctx.quadraticCurveTo(-w / 2 - 4.5, -h * 0.5, -w / 2 - 7.5, -h * 0.35);
    ctx.moveTo(-w / 2 - 1, h * 0.3);
    ctx.quadraticCurveTo(-w / 2 - 4.5, h * 0.5, -w / 2 - 7.5, h * 0.35);
    ctx.stroke();
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(0.5, 0.8, w * 0.54, h * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Hull
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.moveTo(w * 0.56, 0);
    ctx.quadraticCurveTo(w * 0.3, -h * 0.58, -w * 0.3, -h * 0.5);
    ctx.quadraticCurveTo(-w * 0.54, -h * 0.42, -w * 0.54, 0);
    ctx.quadraticCurveTo(-w * 0.54, h * 0.42, -w * 0.3, h * 0.5);
    ctx.quadraticCurveTo(w * 0.3, h * 0.58, w * 0.56, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,50,70,0.4)';
    ctx.lineWidth = 0.16;
    ctx.stroke();
    // Deck
    ctx.fillStyle = item.color2;
    ctx.beginPath();
    ctx.moveTo(w * 0.34, 0);
    ctx.quadraticCurveTo(w * 0.12, -h * 0.34, -w * 0.26, -h * 0.3);
    ctx.lineTo(-w * 0.34, 0);
    ctx.lineTo(-w * 0.26, h * 0.3);
    ctx.quadraticCurveTo(w * 0.12, h * 0.34, w * 0.34, 0);
    ctx.closePath();
    ctx.fill();
    // Cabin / windshield
    ctx.fillStyle = '#3b84b8';
    ctx.beginPath();
    ctx.roundRect(-w * 0.16, -h * 0.2, w * 0.2, h * 0.4, 0.25);
    ctx.fill();
    ctx.fillStyle = item.accent;
    ctx.beginPath();
    ctx.roundRect(-w * 0.24, -h * 0.15, w * 0.06, h * 0.3, 0.15);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(-w * 0.12, -h * 0.14, w * 0.04, h * 0.28);
    ctx.restore();
  }

  // ─────────────────────────────── Track ───────────────────────────────

  private drawTrack(pal: ReturnType<typeof buildScenery>['palette'], wet: boolean): void {
    const ctx = this.ctx;
    const T = this.track;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Run-off: asphalt apron everywhere, then gravel traps on the outside of corners.
    const asphaltRunoff = wet ? darken(pal.runoff, 0.3) : pal.runoff;
    ctx.fillStyle = asphaltRunoff;
    for (const p of this.runoffAsphalt) ctx.fill(p);
    const gravelColor = wet
      ? '#6c5f49'
      : T.def.theme === 'desert' || T.def.theme === 'dunes' ? '#c3a26d' : '#b99c6e';
    ctx.fillStyle = gravelColor;
    for (const p of this.runoffGravel) ctx.fill(p);
    // A soft edge line between asphalt and gravel so each trap reads clearly.
    ctx.strokeStyle = wet ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 0.16;
    for (const p of this.runoffGravel) ctx.stroke(p);
    // Barrier wall follows the real run-off width on each side of every corner.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = pal.barrierAlt;
    ctx.lineWidth = 1.35;
    ctx.stroke(this.lastGear.barrierL);
    ctx.stroke(this.lastGear.barrierR);
    ctx.strokeStyle = pal.barrier;
    ctx.lineWidth = 0.7;
    ctx.stroke(this.lastGear.barrierL);
    ctx.stroke(this.lastGear.barrierR);
    // Red/white alternating barrier marker on top of the wall.
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 0.22;
    ctx.strokeStyle = pal.curbA;
    ctx.globalAlpha = 0.8;
    ctx.stroke(this.lastGear.barrierL);
    ctx.stroke(this.lastGear.barrierR);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';

    // Advertising hoardings along the straights, behind the barrier.
    const boardCols = ['#eef2f7', '#e21d2e', '#1c6be0', '#f4c430'];
    const camR0 = this.viewRadius() + 16;
    for (let bi = 2; bi < T.N; bi += 2) {
      if (Math.abs(T.kappaSmooth[bi]) > 0.0042) continue;
      const bdx = T.x[bi] - this.cam.x;
      const bdy = T.y[bi] - this.cam.y;
      if (bdx * bdx + bdy * bdy > camR0 * camR0) continue;
      const col = boardCols[Math.floor(bi / 6) % boardCols.length];
      for (const side of [-1, 1] as const) {
        if (T.pitZoneAt(bi * T.ds, side)) continue;
        const off = side * (T.boundaryAt(bi, side) + 0.95);
        ctx.save();
        ctx.translate(T.x[bi] + T.nx[bi] * off, T.y[bi] + T.ny[bi] * off);
        ctx.rotate(T.angle[bi]);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(-2.0, -0.16, 4.0, 0.56);
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = col;
        ctx.fillRect(-1.95, -0.24, 3.9, 0.48);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    // Asphalt. The road is a ribbon, so wide corners can be wider than the straights.
    if (!this.roadPaths) {
      const ribbon = (scale: number): Path2D => {
        const p = new Path2D();
        const idxs: number[] = [];
        for (let i = 0; i < T.N; i += 2) idxs.push(i);
        // Close the loop so the last segment up to the start line is part of the road.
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
      this.roadPaths = { full: ribbon(1), band: ribbon(0.52) };
    }
    ctx.fillStyle = wet ? pal.asphaltWet : pal.asphalt;
    ctx.fill(this.roadPaths.full);
    // Rubbered-in racing surface band.
    ctx.fillStyle = wet ? 'rgba(255,255,255,0.035)' : pal.asphaltLight;
    ctx.globalAlpha = 0.36;
    ctx.fill(this.roadPaths.band);
    ctx.globalAlpha = 1;
    // Subtle edge shadow inside the track.
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1.3;
    ctx.stroke(makePath(T.edgeLeft));
    ctx.stroke(makePath(T.edgeRight));

    // Pit lane. Drawn after the track so it is never hidden by the run-off or the barrier.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = '#15181d';
    ctx.fill(this.lastGear.pit);
    ctx.strokeStyle = '#15181d';
    ctx.lineWidth = 0.55;
    ctx.stroke(this.lastGear.pit);
    ctx.fillStyle = wet ? '#383d45' : '#4b515b';
    ctx.fill(this.lastGear.pit);
    // White edges, and dashes on the full-width part only.
    ctx.strokeStyle = 'rgba(244,246,249,0.78)';
    ctx.lineWidth = 0.22;
    ctx.stroke(this.lastGear.pitEdgeL);
    ctx.stroke(this.lastGear.pitEdgeR);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 0.16;
    ctx.setLineDash([2.6, 3]);
    ctx.stroke(this.lastGear.pitCentre);
    ctx.setLineDash([]);
    // Pit wall on the track side, and the wall behind the garages.
    ctx.strokeStyle = pal.barrierAlt;
    ctx.lineWidth = 1.1;
    ctx.stroke(this.lastGear.pitWall);
    ctx.stroke(this.lastGear.pitBack);
    ctx.strokeStyle = pal.barrier;
    ctx.lineWidth = 0.56;
    ctx.stroke(this.lastGear.pitWall);
    ctx.stroke(this.lastGear.pitBack);
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 0.22;
    ctx.strokeStyle = pal.curbA;
    ctx.globalAlpha = 0.8;
    ctx.stroke(this.lastGear.pitWall);
    ctx.stroke(this.lastGear.pitBack);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';

    // Kerbs.
    const camR = this.viewRadius();
    for (const q of T.curbs) {
      if (Math.hypot(q.pts[0] - this.cam.x, q.pts[1] - this.cam.y) > camR + 8) continue;
      ctx.beginPath();
      ctx.moveTo(q.pts[0], q.pts[1]);
      ctx.lineTo(q.pts[2], q.pts[3]);
      ctx.lineTo(q.pts[4], q.pts[5]);
      ctx.lineTo(q.pts[6], q.pts[7]);
      ctx.closePath();
      ctx.fillStyle = q.color === 'a' ? pal.curbA : pal.curbB;
      ctx.fill();
    }

    // Active aero / Overtake zone markings.
    T.zones.forEach((z, idx) => {
      const zp = this.lastGear.zones[idx];
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(80,227,255,0.22)';
      ctx.lineWidth = 1.15;
      ctx.stroke(zp.left);
      ctx.stroke(zp.right);
      ctx.strokeStyle = '#55e5ff';
      ctx.lineWidth = 0.34;
      ctx.setLineDash([4.2, 3.4]);
      ctx.stroke(zp.left);
      ctx.stroke(zp.right);
      ctx.setLineDash([]);
      // Start chevrons.
      const chev = T.posAt(z.startS + 7, 0);
      ctx.save();
      ctx.translate(chev.x, chev.y);
      ctx.rotate(chev.angle);
      ctx.strokeStyle = 'rgba(110,232,255,0.78)';
      ctx.lineWidth = 0.42;
      ctx.lineCap = 'round';
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        ctx.moveTo(-2.6 + k * 2.2, -2.1);
        ctx.lineTo(-0.7 + k * 2.2, 0);
        ctx.lineTo(-2.6 + k * 2.2, 2.1);
        ctx.stroke();
      }
      ctx.restore();
      // Detection line.
      const det = T.posAt(z.detectS, 0);
      ctx.save();
      ctx.translate(det.x, det.y);
      ctx.rotate(det.angle);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 0.22;
      ctx.setLineDash([1.3, 1.2]);
      ctx.beginPath();
      ctx.moveTo(0, -T.halfWidthAt(z.detectS) + 0.4);
      ctx.lineTo(0, T.halfWidthAt(z.detectS) - 0.4);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    });

    // Start/finish chequered strip.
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
      // Solid timing line.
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
    if (this.eng.mode === 'race') {
      ctx.strokeStyle = 'rgba(245,247,250,0.52)';
      ctx.lineWidth = 0.17;
      ctx.lineCap = 'butt';
      for (let i = 0; i < T.grid.length; i++) {
        const g = T.grid[i];
        if (!g || !this.visible(g.x, g.y, 10)) continue;
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.rotate(g.angle);
        ctx.beginPath();
        ctx.moveTo(3.25, -1.15); ctx.lineTo(3.25, 1.15);
        ctx.moveTo(0.4, -1.2); ctx.lineTo(3.25, -1.15);
        ctx.moveTo(0.4, 1.2); ctx.lineTo(3.25, 1.15);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Sector timing lines.
    T.sectorS.forEach((s, idx) => {
      const hwS = T.halfWidthAt(s);
      const a = T.posAt(s, -hwS + 0.2);
      const b = T.posAt(s, hwS - 0.2);
      ctx.strokeStyle = 'rgba(255,214,80,0.82)';
      ctx.lineWidth = 0.26;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      const label = T.posAt(s, hwS + 1.4);
      ctx.save();
      ctx.translate(label.x, label.y);
      ctx.rotate(label.angle + Math.PI / 2);
      ctx.fillStyle = 'rgba(255,222,110,0.86)';
      ctx.font = '700 2px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`S${idx + 1}`, 0, 0.7);
      ctx.restore();
    });

    // White track-limit lines.
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 0.34;
    ctx.lineJoin = 'round';
    ctx.stroke(makePath(T.edgeLeft));
    ctx.stroke(makePath(T.edgeRight));

    // Racing line assist.
    if (this.eng.showRacingLine) {
      const rp = makePath(T.racingLine);
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(76,224,255,0.11)';
      ctx.lineWidth = 1.7;
      ctx.stroke(rp);
      ctx.strokeStyle = 'rgba(91,228,255,0.68)';
      ctx.lineWidth = 0.34;
      ctx.setLineDash([2.8, 5.2]);
      ctx.lineDashOffset = -this.time * 14;
      ctx.stroke(rp);
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }
  }

  private drawPitBoxes(viewR: number): void {
    const ctx = this.ctx;
    ctx.save();
    for (const b of this.pitBoxes) {
      if (Math.hypot(b.x - this.cam.x, b.y - this.cam.y) > viewR + 25) continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(-1.55, -0.6, 3.3, 1.3);
      ctx.fillStyle = b.color;
      ctx.fillRect(-1.48, -0.52, 3.1, 1.04);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(-1.48, -0.52, 3.1, 0.22);
      ctx.restore();
    }
    ctx.restore();
  }

  /** Pit entry line, PIT board and the stop box, so the entry and the box are easy to find. */
  private drawPitMarks(viewR: number): void {
    const T = this.track;
    const ctx = this.ctx;
    const side = T.pitSide;
    const L = T.L;
    const entry = T.pitPosAtU(0);
    const box = T.pitPosAtU(T.pitBoxU);
    const near = (x: number, y: number): boolean => Math.hypot(x - this.cam.x, y - this.cam.y) < viewR + 30;
    if (near(entry.x, entry.y)) {
      // White entry line across the pit lane where it reaches full width.
      const s = mod(T.pitEntryS + T.pitShiftIn, L);
      const a = T.posAt(s, side * (T.pitLaneOffset - T.pitLaneHalf + 0.15));
      const b = T.posAt(s, side * (T.pitLaneOffset + T.pitLaneHalf - 0.2));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      // Yellow PIT board just before the entry, on the pit side of the track.
      const bs = mod(s - 16, L);
      const bi = Math.floor(bs / T.ds) % T.N;
      const bp = T.posAt(bs, side * (T.halfW[bi] + 2.7));
      ctx.save();
      ctx.translate(bp.x, bp.y);
      ctx.rotate(T.angle[bi]);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(-2.4, -1.05, 4.8, 2.1);
      ctx.fillStyle = '#ffd21e';
      ctx.fillRect(-2.25, -0.9, 4.5, 1.8);
      ctx.fillStyle = '#101318';
      ctx.font = '800 1.2px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PIT', 0, 0.05);
      ctx.restore();
    }
    if (near(box.x, box.y)) {
      // White outline of the pit stop box on the lane.
      ctx.save();
      ctx.translate(box.x, box.y);
      ctx.rotate(box.angle);
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 0.24;
      ctx.strokeRect(-2.9, -1.75, 5.8, 3.5);
      ctx.restore();
    }
  }

  /**
   * Trackside marshals. Every circuit has marshal posts around the lap. Each post shows
   * a green flag normally, a waving yellow flag for an incident in its sector, a blue
   * flag for a lapped car, and a chequered flag when the session ends.
   */
  private drawMarshals(viewR: number): void {
    const eng = this.eng;
    const T = this.track;
    const ctx = this.ctx;
    const L = T.L;
    const now = this.time;
    const isQuali = eng.mode === 'quali';
    // Which lapped cars need a blue flag right now?
    const blueCars = isQuali ? [] : eng.cars.filter((c) => c.blueFlagActive && !c.ghost && !c.inPit && !c.retired);
    for (const post of this.marshalPosts) {
      if (Math.hypot(post.x - this.cam.x, post.y - this.cam.y) > viewR + 14) continue;
      // Pick the flag for this post.
      let flag: 'green' | 'yellow' | 'blue' | 'chequered' = 'green';
      if (eng.phase === 'finished') {
        flag = 'chequered';
      } else if (eng.yellowActive && eng.yellowS != null) {
        const sector = Math.floor(mod(post.s, L) / (L / 3));
        const distToIncident = Math.min(mod(post.s - eng.yellowS, L), mod(eng.yellowS - post.s, L));
        if (sector === eng.yellowSector || distToIncident < 190) flag = 'yellow';
      }
      if (flag === 'green' && blueCars.length) {
        for (const car of blueCars) {
          const behind = mod(mod(car.dist, L) - post.s, L);
          if (behind < 150) { flag = 'blue'; break; }
        }
      }
      const flagCol = flag === 'yellow' ? '#ffd21e' : flag === 'blue' ? '#2e8bff' : flag === 'green' ? '#2ee06a' : '#ffffff';
      const activeWave = flag !== 'green' && flag !== 'chequered';
      const flap = Math.sin(now * (activeWave ? 9 : 2.2) + post.s * 0.03) * (activeWave ? 0.4 : 0.12);
      ctx.save();
      ctx.translate(post.x, post.y);
      ctx.rotate(post.angle);
      // Post platform (sits just behind the barrier).
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.roundRect(-1.5, -1.05, 3.4, 2.6, 0.45);
      ctx.fill();
      ctx.fillStyle = '#e8edf3';
      ctx.beginPath();
      ctx.roundRect(-1.6, -1.25, 3.2, 2.5, 0.4);
      ctx.fill();
      ctx.fillStyle = '#ff7a1a';
      ctx.fillRect(-1.6, -1.25, 3.2, 0.36);
      ctx.fillStyle = '#1a2029';
      ctx.fillRect(-1.2, 0.9, 2.4, 0.22);
      // The marshal: fluorescent suit, shoulders, arms and a white helmet.
      ctx.fillStyle = '#ffb21f';
      ctx.beginPath();
      ctx.ellipse(-0.16, 0.05, 0.62, 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffb21f';
      ctx.lineWidth = 0.26;
      ctx.lineCap = 'round';
      // Arm toward the flag pole.
      ctx.beginPath();
      ctx.moveTo(0.18, -0.28);
      ctx.lineTo(0.72, -0.62);
      ctx.stroke();
      // Reflective stripes.
      ctx.strokeStyle = '#f4f7fb';
      ctx.lineWidth = 0.14;
      ctx.beginPath();
      ctx.moveTo(-0.52, -0.24);
      ctx.lineTo(-0.5, 0.34);
      ctx.stroke();
      // Helmet.
      ctx.fillStyle = '#f6f8fb';
      ctx.beginPath();
      ctx.arc(0.06, 0.05, 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1b2430';
      ctx.beginPath();
      ctx.arc(0.06, 0.05, 0.2, -0.9, 0.9);
      ctx.lineTo(0.12, 0.05);
      ctx.closePath();
      ctx.fill();
      // Flag pole and flag.
      ctx.strokeStyle = '#edf1f6';
      ctx.lineWidth = 0.13;
      ctx.beginPath();
      ctx.moveTo(0.72, -0.62);
      ctx.lineTo(1.02, -3.1);
      ctx.stroke();
      ctx.save();
      ctx.translate(1.02, -3.1);
      ctx.rotate(flap);
      ctx.fillStyle = flagCol;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(1.95, 0.18);
      ctx.lineTo(1.9, 1.28);
      ctx.lineTo(0, 1.05);
      ctx.closePath();
      ctx.fill();
      if (flag === 'chequered') {
        ctx.fillStyle = '#11151b';
        const cw = 0.32, ch = 0.26;
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 5; c++) {
            if ((r + c) % 2 === 0) continue;
            ctx.fillRect(0.06 + c * cw, 0.08 + r * ch, cw, ch);
          }
        }
      } else {
        ctx.fillStyle = flag === 'yellow' ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.22)';
        ctx.fillRect(0.12, 0.3, 1.65, 0.2);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 0.08;
      ctx.strokeRect(0, 0, 1.93, 1.15);
      ctx.restore();
      ctx.restore();
    }
    ctx.lineCap = 'butt';
  }

  /** Yellow flag marshal posts near the incident, waving. */
  private drawYellowFlags(viewR: number): void {
    const eng = this.eng;
    if (!eng.yellowActive || eng.yellowS == null) return;
    const T = this.track;
    const ctx = this.ctx;
    const L = T.L;
    const postS = [(((eng.yellowS - 120) % L) + L) % L, (eng.yellowS + 120) % L];
    const flap = Math.sin(this.time * 7.5) * 0.36;
    for (const s of postS) {
      const idx = Math.floor(s / T.ds) % T.N;
      for (const side of [-1, 1] as const) {
        const off = side * Math.max(T.halfW[idx] + 1.2, T.boundaryAt(idx, side) - 0.55);
        const x = T.x[idx] + T.nx[idx] * off;
        const y = T.y[idx] + T.ny[idx] * off;
        if (Math.hypot(x - this.cam.x, y - this.cam.y) > viewR + 10) continue;
        ctx.save();
        ctx.translate(x, y);
        // Pole.
        ctx.strokeStyle = '#e8ecf2';
        ctx.lineWidth = 0.24;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -4.6);
        ctx.stroke();
        // Waving yellow flag.
        ctx.fillStyle = '#ffd21e';
        ctx.beginPath();
        ctx.moveTo(0, -4.6);
        ctx.lineTo(3.0, -4.2 + flap);
        ctx.lineTo(2.7, -2.5 + flap * 0.6);
        ctx.lineTo(0, -2.7);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = 0.09;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  /** Blue flag marshal posts near a lapped car that must let a faster car through. */
  private drawBlueFlags(viewR: number): void {
    const eng = this.eng;
    if (eng.mode !== 'race') return;
    const T = this.track;
    const ctx = this.ctx;
    const L = T.L;
    const flap = Math.sin(this.time * 7.5) * 0.36;
    let drawn = 0;
    for (const car of eng.cars) {
      if (!car.blueFlagActive || car.inPit || car.retired || car.ghost) continue;
      if (Math.hypot(car.x - this.cam.x, car.y - this.cam.y) > viewR + 40) continue;
      // One post on each side of the track, 90 m before the lapped car.
      const s = mod(mod(car.dist, L) - 90, L);
      const idx = Math.floor(s / T.ds) % T.N;
      for (const side of [-1, 1] as const) {
        const off = side * Math.max(T.halfW[idx] + 1.2, T.boundaryAt(idx, side) - 0.55);
        const x = T.x[idx] + T.nx[idx] * off;
        const y = T.y[idx] + T.ny[idx] * off;
        if (Math.hypot(x - this.cam.x, y - this.cam.y) > viewR + 10) continue;
        ctx.save();
        ctx.translate(x, y);
        // Pole.
        ctx.strokeStyle = '#e8ecf2';
        ctx.lineWidth = 0.24;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -4.6);
        ctx.stroke();
        // Waving blue flag.
        ctx.fillStyle = '#2e8bff';
        ctx.beginPath();
        ctx.moveTo(0, -4.6);
        ctx.lineTo(3.0, -4.2 + flap);
        ctx.lineTo(2.7, -2.5 + flap * 0.6);
        ctx.lineTo(0, -2.7);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = 0.09;
        ctx.stroke();
        ctx.restore();
      }
      if (++drawn >= 2) break;
    }
  }

  private drawGantry(): void {
    const ctx = this.ctx;
    const T = this.track;
    const eng = this.eng;
    const pc = T.posAt(0.8, 0);
    if (Math.hypot(pc.x - this.cam.x, pc.y - this.cam.y) > this.viewRadius() + 26) return;
    const half = T.halfWidth + 1.3;
    ctx.save();
    ctx.translate(pc.x, pc.y);
    ctx.rotate(pc.angle);
    // Two posts at the track edge.
    for (const side of [-1, 1] as const) {
      ctx.fillStyle = '#c9d1db';
      ctx.fillRect(-0.5, side * half - 0.55, 1.0, 1.1);
      ctx.fillStyle = '#3a414b';
      ctx.fillRect(-0.28, side * half - 0.28, 0.56, 0.56);
    }
    // Light beam across the track.
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(-0.62, -half, 1.24, half * 2);
    ctx.fillStyle = '#1b2129';
    ctx.fillRect(-0.42, -half, 0.84, half * 2);
    // Five start lights. They show the same sequence as the start lights panel.
    const lightsOn = eng.phase === 'lights' ? eng.lightsOn : 0;
    const lightsOut = eng.phase === 'racing' && eng.raceTime < 2.2;
    for (let k = 0; k < 5; k++) {
      const ly = -half + 1.7 + k * ((half * 2 - 3.4) / 4);
      ctx.fillStyle = '#0a0d11';
      ctx.beginPath();
      ctx.arc(0, ly, 0.86, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lightsOut ? '#2ee6a6' : k < lightsOn ? '#ff2d3a' : '#3a1a1e';
      ctx.beginPath();
      ctx.arc(0, ly, 0.58, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ─────────────────────────────── Cars & FX ───────────────────────────────

  /** Pit crew working on a stationary car: four wheel gunners plus two jack men. */
  private drawPitCrew(car: CarState): void {
    if (!car.inPit || car.pitState !== 'stationary') return;
    const ctx = this.ctx;
    const prog = car.pitStopTotal > 0 ? clamp(1 - car.pitStopTimer / car.pitStopTotal, 0, 1) : 0;
    const oldTyre = '#23282f';
    const newTyre = TYRES[car.nextTyre].color;
    const suit = '#c7d0dd';
    const vest = '#ff9a1f';
    const helmet = '#f7f9fc';
    const teamBand = car.team.color;
    const gunner = (x: number, y: number, side: number): void => {
      ctx.save();
      ctx.translate(x, y);
      // Shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(0.12, 0.3, 0.48, 0.64, 0, 0, Math.PI * 2);
      ctx.fill();
      // Suit (legs and body).
      ctx.fillStyle = suit;
      ctx.beginPath();
      ctx.roundRect(-0.28, -0.36, 0.56, 0.86, 0.2);
      ctx.fill();
      // High-visibility vest with a team-colour band.
      ctx.fillStyle = vest;
      ctx.beginPath();
      ctx.roundRect(-0.25, -0.28, 0.5, 0.44, 0.12);
      ctx.fill();
      ctx.fillStyle = teamBand;
      ctx.beginPath();
      ctx.roundRect(-0.25, -0.06, 0.5, 0.11, 0.04);
      ctx.fill();
      // Helmet.
      ctx.fillStyle = helmet;
      ctx.beginPath();
      ctx.arc(0, -0.52, 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = teamBand;
      ctx.beginPath();
      ctx.arc(0, -0.52, 0.11, 0, Math.PI * 2);
      ctx.fill();
      // Wheel gun and tyre: the old tyre goes off, the new one goes on.
      const lift = Math.sin(prog * Math.PI) * 0.32;
      const working = prog > 0.06 && prog < 0.94;
      const tyreCol = prog < 0.5 ? oldTyre : newTyre;
      const wheelY = -side * (0.42 + (working ? lift : 0));
      if (working) {
        ctx.fillStyle = '#0c1016';
        ctx.beginPath();
        ctx.arc(side * 0.2, wheelY, 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = tyreCol;
        ctx.beginPath();
        ctx.arc(side * 0.2, wheelY, 0.21, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    const jackMan = (x: number, dir: number): void => {
      ctx.save();
      ctx.translate(x, 0);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(dir * -0.12, 0.28, 0.46, 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      // Jack bar pushed under the car.
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      ctx.roundRect(dir * -1.15, -0.08, 0.85, 0.16, 0.06);
      ctx.fill();
      // Suit.
      ctx.fillStyle = suit;
      ctx.beginPath();
      ctx.roundRect(-0.26, -0.34, 0.52, 0.8, 0.2);
      ctx.fill();
      // Vest.
      ctx.fillStyle = vest;
      ctx.beginPath();
      ctx.roundRect(-0.23, -0.26, 0.46, 0.4, 0.12);
      ctx.fill();
      // Helmet.
      ctx.fillStyle = helmet;
      ctx.beginPath();
      ctx.arc(0, -0.48, 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = teamBand;
      ctx.beginPath();
      ctx.arc(0, -0.48, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    gunner(1.62, -2.05, -1);
    gunner(1.62, 2.05, 1);
    gunner(-1.9, -2.05, -1);
    gunner(-1.9, 2.05, 1);
    jackMan(3.3, 1);
    jackMan(-3.5, -1);
  }

  private drawCars(viewR: number, night: boolean, wet: boolean): void {
    const ctx = this.ctx;
    const eng = this.eng;
    const p = eng.player;
    const T = this.track;

    const carSpec = (car: CarState): CarDrawSpec => {
      const ghost = car.ghost;
      let braking: boolean;
      if (car.isPlayer) braking = eng.smooth.brake > 0.15;
      else {
        const prev = this.prevSpeeds.get(car) ?? car.v;
        braking = !ghost && !car.finished && car.v > 8 && prev - car.v > 0.035;
      }
      let steer: number;
      if (car.isPlayer) steer = eng.smooth.steer;
      else steer = clamp(T.kappaSmooth[car.idxHint] * 8.5, -0.8, 0.8);
      return {
        livery: car.team.livery,
        helmet: car.driver.helmet,
        number: car.driver.number,
        steer,
        braking,
        aero: car.straightMode,
        boost: car.overtakeActive,
        ghost,
        damage: car.damage,
        compoundColor: TYRES[car.tyre].color,
        wet,
      };
    };

    // Non-player cars first (ghosts semi-transparent, then AI).
    for (const car of eng.cars) {
      if (car.isPlayer) continue;
      if (!this.visible(car.x, car.y, 18)) continue;
      if (night && !car.ghost) this.drawHeadlights(car.x, car.y, car.angle);
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.angle);
      if (car.ghost) ctx.globalAlpha = 0.42;
      drawCar(ctx, carSpec(car));
      if (!car.ghost) this.drawPitCrew(car);
      ctx.restore();
      if (car.onlineName) this.drawNameTag(car.x, car.y, car.onlineName, car.team.color);
    }

    // Track Time ghost of your best clean lap: faint car, with a small label above it.
    const ghostCar = eng.ghostCar;
    if (ghostCar && this.visible(ghostCar.x, ghostCar.y, 18)) {
      ctx.save();
      ctx.translate(ghostCar.x, ghostCar.y);
      ctx.rotate(ghostCar.angle);
      ctx.globalAlpha = 0.3;
      drawCar(ctx, carSpec(ghostCar));
      ctx.restore();
      if (ghostCar.onlineName) {
        ctx.save();
        ctx.globalAlpha = 0.7;
        this.drawNameTag(ghostCar.x, ghostCar.y, ghostCar.onlineName, '#9fb4cc');
        ctx.restore();
      }
    }

    // Player marker (ground ring + chevron).
    if (this.visible(p.x, p.y, 12)) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.6);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.strokeStyle = hexToRgba(p.team.color, 0.62 + 0.2 * pulse);
      ctx.lineWidth = 0.13;
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.35 + 0.22 * pulse, 2.05 + 0.12 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = hexToRgba(p.team.color, 0.25);
      ctx.lineWidth = 0.46;
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.5 + 0.22 * pulse, 2.2 + 0.12 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Forward chevron.
      ctx.fillStyle = p.team.color;
      ctx.beginPath();
      ctx.moveTo(4.15 + 0.14 * pulse, 0);
      ctx.lineTo(3.45, -0.42);
      ctx.lineTo(3.68, 0);
      ctx.lineTo(3.45, 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (night) this.drawHeadlights(p.x, p.y, p.angle);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      drawCar(ctx, carSpec(p));
      this.drawPitCrew(p);
      ctx.restore();
    }

    for (const car of eng.cars) this.prevSpeeds.set(car, car.v);
    void viewR;
  }

  /** Username above an online rival's ghost car. */
  private drawNameTag(x: number, y: number, name: string, color: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '700 1.05px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = Math.max(2.4, ctx.measureText(name).width + 0.8);
    const ty = y - 3.65;
    ctx.fillStyle = 'rgba(6,10,16,0.82)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, ty - 0.72, w, 1.44, 0.4);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.1;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, x, ty + 0.05);
    ctx.restore();
  }

  private drawHeadlights(x: number, y: number, angle: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    // Flat light cone (no gradients).
    ctx.fillStyle = 'rgba(255,240,200,0.08)';
    ctx.beginPath();
    ctx.moveTo(2.4, -0.55);
    ctx.lineTo(25, -6.2);
    ctx.lineTo(25, 6.2);
    ctx.lineTo(2.4, 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawFloodlights(viewR: number, night: boolean): void {
    const ctx = this.ctx;
    const lights = this.scene.floodlights;
    for (const l of lights) {
      if (Math.hypot(l.x - this.cam.x, l.y - this.cam.y) > viewR + 70) continue;
      if (night) {
        ctx.save();
        // Flat floodlight pool (no gradients).
        ctx.fillStyle = 'rgba(255,232,176,0.07)';
        ctx.beginPath();
        ctx.arc(l.x, l.y, 48, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.rot);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(0.5, 0.6, 1.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = l.color2;
      ctx.beginPath();
      ctx.arc(0, 0, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = night ? '#fff4cf' : l.color;
      ctx.beginPath();
      ctx.roundRect(-0.9, -0.65, 1.8, 1.3, 0.35);
      ctx.fill();
      ctx.restore();
    }
  }

  // ─────────────────────────────── Particles ───────────────────────────────

  private drainEngineFx(): void {
    const queue = this.eng.fxQueue;
    while (queue.length) {
      const fx = queue.shift()!;
      if (fx.type === 'sparks') {
        const n = Math.round(7 + (fx.strength ?? 0.5) * 9);
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 5 + Math.random() * 17 * (fx.strength ?? 0.6);
          this.particles.push({
            x: fx.x, y: fx.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            life: 0.22 + Math.random() * 0.35, maxLife: 0.57, size: 0.07 + Math.random() * 0.07,
            grow: 0, color: Math.random() < 0.5 ? '#ffd36a' : '#ff8a2e', alpha: 0.95, kind: 'spark', drag: 2.4,
          });
        }
      } else if (fx.type === 'smoke') {
        this.spawnPuff(fx.x, fx.y, 1.4, 0.5, '#d4d6da', 0.35, 1.8);
      } else if (fx.type === 'dust') {
        this.spawnPuff(fx.x, fx.y, 1.6, 0.5, this.scene.palette.dust, 0.4, 2.2);
      }
    }
  }

  private spawnPuff(x: number, y: number, size: number, life: number, color: string, alpha: number, grow: number): void {
    if (this.particles.length > 520) return;
    this.particles.push({
      x, y, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3,
      life, maxLife: life, size, grow, color, alpha, kind: 'puff', drag: 1.2,
    });
  }

  private spawnContinuousFx(dt: number): void {
    const eng = this.eng;
    if (eng.phase !== 'racing') return;
    const p = eng.player;
    const wet = eng.wetness > 0.5;
    const cos = Math.cos(p.angle);
    const sin = Math.sin(p.angle);

    // Player off-track dust.
    if (!p.inPit && Math.abs(p.d) > this.track.halfWidthAt(p.dist) + 0.3 && p.v > 7 && Math.random() < dt * 34) {
      for (const side of [-0.85, 0.85]) {
        const bx = p.x - cos * 1.7 - sin * side;
        const by = p.y - sin * 1.7 + cos * side;
        this.spawnPuff(bx, by, 1.1, 0.65, this.scene.palette.dust, 0.5, 2.8);
      }
    }
    // Lock-up smoke.
    if (!p.inPit && eng.smooth.brake > 0.72 && p.v > 25 && p.v < 95 && Math.abs(p.d) < this.track.halfWidthAt(p.dist) - 0.4) {
      if (Math.random() < dt * 20) {
        for (const side of [-0.95, 0.95]) {
          const bx = p.x + cos * 1.45 - sin * side;
          const by = p.y + sin * 1.45 + cos * side;
          const puff = { x: bx, y: by, vx: -cos * 4 + (Math.random() - 0.5) * 2, vy: -sin * 4 + (Math.random() - 0.5) * 2, life: 0.55, maxLife: 0.55, size: 0.9, grow: 3.2, color: '#e4e5e8', alpha: 0.28, kind: 'puff' as const, drag: 1.4 };
          if (this.particles.length < 520) this.particles.push(puff);
        }
      }
    }
    // Overtake boost sparks.
    if (p.overtakeActive) {
      for (let i = 0; i < 2; i++) {
        const bx = p.x - cos * 2.95 - sin * (Math.random() - 0.5) * 0.5;
        const by = p.y - sin * 2.95 + cos * (Math.random() - 0.5) * 0.5;
        this.particles.push({
          x: bx, y: by, vx: -cos * (8 + Math.random() * 9) + (Math.random() - 0.5) * 3, vy: -sin * (8 + Math.random() * 9) + (Math.random() - 0.5) * 3,
          life: 0.22 + Math.random() * 0.16, maxLife: 0.38, size: 0.1 + Math.random() * 0.1, grow: 0,
          color: Math.random() < 0.5 ? '#62dcff' : '#d6f6ff', alpha: 0.85, kind: 'boost', drag: 1.5,
        });
      }
    }
    // Smoke from wounded cars: engine trouble and cars that are spinning or crashing.
    {
      const viewR = this.viewRadius();
      const now = eng.raceTime;
      for (const car of eng.cars) {
        if (car.ghost || car.inPit) continue;
        const spinning = car.spinUntil > now;
        if (!car.engineTrouble && !spinning) continue;
        if (Math.hypot(car.x - this.cam.x, car.y - this.cam.y) > viewR) continue;
        if (Math.random() > dt * (spinning ? 30 : 11)) continue;
        const c = Math.cos(car.angle);
        const s = Math.sin(car.angle);
        const bx = car.x - c * 2.2 + (Math.random() - 0.5) * 0.5;
        const by = car.y - s * 2.2 + (Math.random() - 0.5) * 0.5;
        this.spawnPuff(bx, by, spinning ? 1.3 : 1.0, spinning ? 0.75 : 1.5, spinning ? '#d9dade' : '#565a61', spinning ? 0.42 : 0.34, spinning ? 2.6 : 2.2);
      }
    }
    // Wet spray for nearby cars.
    if (wet) {
      const viewR = this.viewRadius();
      let budget = 26;
      for (const car of eng.cars) {
        if (car.inPit || car.ghost || car.v < 16 || budget <= 0) continue;
        if (Math.hypot(car.x - this.cam.x, car.y - this.cam.y) > viewR) continue;
        const chance = (car.v / 95) * dt * 55;
        if (Math.random() < chance) {
          budget--;
          const c = Math.cos(car.angle);
          const s = Math.sin(car.angle);
          for (const side of [-0.85, 0.85]) {
            const bx = car.x - c * 2.0 - s * side;
            const by = car.y - s * 2.0 + c * side;
            this.spawnPuff(bx, by, 0.75 + Math.random() * 0.4, 0.34 + Math.random() * 0.2, '#dcefff', 0.3, 3.2);
          }
        }
      }
    }
  }

  private updateParticles(dt: number): void {
    const out: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.grow * dt;
      if (out.length < 600) out.push(p);
    }
    this.particles = out;
  }

  private drawParticles(): void {
    const ctx = this.ctx;
    for (const p of this.particles) {
      if (!this.visible(p.x, p.y, p.size + 4)) continue;
      const k = clamp(p.life / p.maxLife, 0, 1);
      if (p.kind === 'puff') {
        ctx.fillStyle = hexToRgba(p.color, p.alpha * k);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = hexToRgba(p.color, p.alpha * (0.35 + 0.65 * k));
        ctx.lineWidth = p.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      }
    }
  }

  // ─────────────────────────────── Screen FX ───────────────────────────────

  private drawRain(dt: number): void {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    ctx.save();
    ctx.fillStyle = 'rgba(14,32,52,0.14)';
    ctx.fillRect(0, 0, w, h);
    ctx.lineCap = 'round';
    for (const drop of this.rain) {
      if (dt > 0) {
        drop.y += drop.speed * dt;
        drop.x -= drop.speed * 0.36 * dt;
        if (drop.y > h + 30) { drop.y = -30; drop.x = Math.random() * (w + 100); }
        if (drop.x < -30) drop.x = w + 20;
      }
      ctx.strokeStyle = `rgba(206,232,255,${drop.alpha})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - drop.len * 0.36, drop.y + drop.len);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSpeedLines(): void {
    const p = this.eng.player;
    if (p.v < 72 || this.eng.cameraMode !== 'chase') return;
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    const intensity = clamp((p.v - 72) / 26, 0, 1);
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${0.035 + intensity * 0.06})`;
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 18; i++) {
      const seed = i * 137.51;
      const side = i % 2 === 0 ? -1 : 1;
      const speed = 0.6 + (i % 5) * 0.13;
      const phase = mod(this.time * speed + (i * 0.173), 1);
      const y = h * (0.06 + ((seed * 7.13) % 0.88)) + (phase - 0.5) * 40;
      const len = (40 + (i % 4) * 26) * (0.5 + phase);
      const x = w / 2 + side * (w * (0.36 + phase * 0.16));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + side * len * 0.35, y + len * 0.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawVignette(night: boolean, wet: boolean): void {
    // Flat overlay instead of a vignette gradient.
    const ctx = this.ctx;
    ctx.fillStyle = night ? 'rgba(2,5,12,0.16)' : wet ? 'rgba(8,20,34,0.08)' : 'rgba(4,8,14,0.05)';
    ctx.fillRect(0, 0, this.w, this.h);
  }
}
