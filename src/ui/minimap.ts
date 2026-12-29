import type { CarSnapshot, SessionSnapshot } from '../game/types';
import { buildTrack, type Track } from '../game/track';
import { formatClock } from '../core/format';

interface Fit {
  scale: number;
  ox: number;
  oy: number;
  minX: number;
  minY: number;
}

const STATIC_BG = '#0a0e14';

/**
 * The live circuit map. The circuit (barriers, asphalt, pit lane, aero zones,
 * sector marks and direction arrows) is painted once to an offscreen canvas at
 * device resolution. Cars are drawn on top every animation frame with light
 * position smoothing and a pulsing player halo.
 */
export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private staticCanvas: HTMLCanvasElement | null = null;
  private staticKey = '';
  private track: Track | null = null;
  private fit: Fit = { scale: 1, ox: 0, oy: 0, minX: 0, minY: 0 };
  private snapshot: SessionSnapshot | null = null;
  private targets = new Map<string, { x: number; y: number }>();
  private positions = new Map<string, { x: number; y: number }>();
  private lastTime = 0;

  constructor(canvas: HTMLCanvasElement, private nameEl: HTMLElement | null, private lapEl: HTMLElement | null) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  setTrack(trackId: string): void {
    const track = buildTrack(trackId);
    this.track = track;
    this.targets.clear();
    this.positions.clear();
    this.snapshot = null;
    if (this.nameEl) this.nameEl.textContent = track.def.shortName.toUpperCase();
    // Compute static fit immediately for a 2.2:1 box; render() rebuilds for the real size.
    this.computeFit(360, 170);
    this.buildStatic(360, 170, 2);
    this.staticKey = `360x170@2`;
  }

  setSnapshot(snapshot: SessionSnapshot): void {
    this.snapshot = snapshot;
    for (const car of snapshot.cars) {
      this.targets.set(car.driverId, { x: car.x, y: car.y });
    }
    if (this.lapEl) {
      if (snapshot.mode === 'quali') {
        this.lapEl.textContent = `Q${(snapshot.sessionLabel.match(/Q(\d)/)?.[1] ?? '1')} · ${formatClock(Math.ceil(snapshot.remainingTime))}`;
      } else {
        this.lapEl.textContent = `LAP ${snapshot.currentLap}/${snapshot.totalLaps}`;
      }
    }
  }

  private computeFit(w: number, h: number): void {
    const T = this.track;
    if (!T) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < T.N; i += 3) {
      if (T.x[i] < minX) minX = T.x[i];
      if (T.x[i] > maxX) maxX = T.x[i];
      if (T.y[i] < minY) minY = T.y[i];
      if (T.y[i] > maxY) maxY = T.y[i];
    }
    const pad = Math.max(11, Math.min(w, h) * 0.095);
    const rawW = Math.max(1, maxX - minX);
    const rawH = Math.max(1, maxY - minY);
    const scale = Math.min((w - pad * 2) / rawW, (h - pad * 2) / rawH);
    this.fit = {
      scale,
      ox: (w - rawW * scale) / 2 - minX * scale,
      oy: (h - rawH * scale) / 2 - minY * scale,
      minX,
      minY,
    };
  }

  private mx(x: number): number { return x * this.fit.scale + this.fit.ox; }
  private my(y: number): number { return y * this.fit.scale + this.fit.oy; }

  private tracePolyline(ctx: CanvasRenderingContext2D, pts: [number, number][] | ArrayLike<number>[]): void {
    const list = pts as [number, number][];
    if (!list.length) return;
    ctx.beginPath();
    ctx.moveTo(this.mx(list[0][0]), this.my(list[0][1]));
    for (let i = 1; i < list.length; i++) ctx.lineTo(this.mx(list[i][0]), this.my(list[i][1]));
    ctx.closePath();
  }

  private buildStatic(w: number, h: number, dpr: number): void {
    const T = this.track;
    if (!T) return;
    this.computeFit(w, h);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * dpr));
    c.height = Math.max(1, Math.round(h * dpr));
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Background wash with a soft radial glow under the circuit.
    ctx.fillStyle = STATIC_BG;
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, Math.max(w, h) * 0.62);
    grad.addColorStop(0, 'rgba(70, 110, 170, 0.16)');
    grad.addColorStop(0.6, 'rgba(30, 55, 95, 0.06)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Faint technical grid.
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 1;
    const gs = 18;
    for (let x = gs; x < w; x += gs) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); ctx.stroke(); }
    for (let y = gs; y < h; y += gs) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke(); }
    ctx.restore();

    const roadW = Math.max(6.5, Math.min(w, h) * 0.044);
    const line = T.centerLine as [number, number][];

    // 1. Outer glow / shadow.
    this.tracePolyline(ctx, line);
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = roadW + 9;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(160,200,255,0.08)';
    ctx.lineWidth = roadW + 5.5;
    ctx.stroke();

    // 2. White barrier + kerb edge.
    this.tracePolyline(ctx, line);
    ctx.strokeStyle = '#e8edf5';
    ctx.lineWidth = roadW + 2.6;
    ctx.stroke();

    // 3. Asphalt.
    this.tracePolyline(ctx, line);
    ctx.strokeStyle = '#222831';
    ctx.lineWidth = roadW;
    ctx.stroke();
    this.tracePolyline(ctx, line);
    ctx.strokeStyle = '#2d3541';
    ctx.lineWidth = roadW * 0.56;
    ctx.stroke();

    // 4. Active-aero / overtake zones glow cyan.
    for (let zi = 0; zi < T.zones.length; zi++) {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < T.N; i += 2) {
        if (!T.zoneMask[i]) continue;
        const px = this.mx(T.x[i]);
        const py = this.my(T.y[i]);
        if (!started) { ctx.moveTo(px, py); started = true; }
        else ctx.lineTo(px, py);
      }
      if (started) {
        ctx.strokeStyle = 'rgba(78, 225, 255, 0.20)';
        ctx.lineWidth = roadW;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(78, 225, 255, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 5. Pit lane.
    if (T.pitPath.length > 1) {
      ctx.beginPath();
      for (let i = 0; i < T.pitPath.length; i++) {
        const p = T.pitPath[i];
        const px = this.mx(p.x);
        const py = this.my(p.y);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = Math.max(4, roadW * 0.42) + 2;
      ctx.stroke();
      ctx.strokeStyle = '#8d99ab';
      ctx.lineWidth = Math.max(2.4, roadW * 0.3);
      ctx.stroke();
      // Pit box marker.
      const box = T.pitPosAtU(T.pitBoxU);
      ctx.fillStyle = '#ffcf4a';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(this.mx(box.x), this.my(box.y), Math.max(2.2, roadW * 0.2), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 6. Subtle centre guide line.
    this.tracePolyline(ctx, line);
    ctx.strokeStyle = 'rgba(255,255,255,0.26)';
    ctx.lineWidth = 0.9;
    ctx.setLineDash([3, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    // 7. Direction chevrons at 25 / 50 / 75 percent of the lap.
    for (const frac of [0.25, 0.5, 0.75]) {
      const idx = Math.floor((frac * T.N)) % T.N;
      const px = this.mx(T.x[idx]);
      const py = this.my(T.y[idx]);
      const ang = Math.atan2(T.ty[idx], T.tx[idx]);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.beginPath();
      ctx.moveTo(3.6, 0);
      ctx.lineTo(-2.4, -2.8);
      ctx.lineTo(-1.0, 0);
      ctx.lineTo(-2.4, 2.8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 8. Sector boundaries.
    for (const s of T.sectorS) {
      const idx = Math.floor(s / T.ds) % T.N;
      const px = this.mx(T.x[idx]);
      const py = this.my(T.y[idx]);
      const nx = T.nx[idx];
      const ny = T.ny[idx];
      const half = roadW * 0.5 + 2;
      ctx.strokeStyle = '#ffcf4a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px - nx * half, py - ny * half);
      ctx.lineTo(px + nx * half, py + ny * half);
      ctx.stroke();
    }

    // 9. Start/finish line.
    {
      const px = this.mx(T.x[0]);
      const py = this.my(T.y[0]);
      const nx = T.nx[0];
      const ny = T.ny[0];
      const half = roadW * 0.5 + 1.5;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(px - nx * half, py - ny * half);
      ctx.lineTo(px + nx * half, py + ny * half);
      ctx.stroke();
      ctx.fillStyle = '#2ee6a6';
      ctx.beginPath();
      ctx.arc(px, py, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    this.staticCanvas = c;
  }

  render(nowMs: number): void {
    const T = this.track;
    const ctx = this.ctx;
    if (!T || !ctx) return;
    const rect = this.canvas.getBoundingClientRect();
    const cw = Math.round(rect.width);
    const ch = Math.round(rect.height);
    if (cw < 10 || ch < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const key = `${cw}x${ch}@${dpr}`;
    if (key !== this.staticKey) {
      this.canvas.width = Math.round(cw * dpr);
      this.canvas.height = Math.round(ch * dpr);
      this.buildStatic(cw, ch, dpr);
      this.staticKey = key;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (this.staticCanvas) ctx.drawImage(this.staticCanvas, 0, 0, cw, ch);

    const snap = this.snapshot;
    if (!snap) return;
    const dt = Math.min(0.06, Math.max(0.001, (nowMs - this.lastTime) / 1000));
    this.lastTime = nowMs;
    const k = 1 - Math.exp(-dt * 11);
    const baseR = Math.max(2.2, Math.min(cw, ch) * 0.023);
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.006);

    // Smooth all car positions toward the latest snapshot.
    for (const car of snap.cars) {
      const target = this.targets.get(car.driverId) ?? { x: car.x, y: car.y };
      const cur = this.positions.get(car.driverId);
      if (!cur) this.positions.set(car.driverId, { x: target.x, y: target.y });
      else {
        cur.x += (target.x - cur.x) * k;
        cur.y += (target.y - cur.y) * k;
      }
    }

    // AI cars first.
    for (const car of snap.cars) {
      if (car.isPlayer) continue;
      const pos = this.positions.get(car.driverId);
      if (!pos) continue;
      const px = this.mx(pos.x);
      const py = this.my(pos.y);
      const r = car.isGhost ? baseR * 0.8 : baseR;
      ctx.globalAlpha = car.status === 'dsq' ? 0.4 : car.isGhost ? 0.72 : 0.95;
      ctx.beginPath();
      ctx.arc(px, py, r + 1.1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(4,7,11,0.9)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = car.teamColor;
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Player on top with halo + heading arrow.
    const playerCar: CarSnapshot | undefined = snap.cars.find((c) => c.isPlayer);
    if (playerCar) {
      const pos = this.positions.get(playerCar.driverId) ?? { x: playerCar.x, y: playerCar.y };
      const px = this.mx(pos.x);
      const py = this.my(pos.y);
      const r = baseR + 1.9;
      ctx.beginPath();
      ctx.arc(px, py, r + 4.5 + pulse * 4.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${0.13 - pulse * 0.07})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, r + 2.4 + pulse * 1.2, 0, Math.PI * 2);
      ctx.strokeStyle = playerCar.teamColor;
      ctx.globalAlpha = 0.55 + pulse * 0.4;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Heading arrow.
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(playerCar.angle);
      ctx.beginPath();
      ctx.moveTo(r + 7.5, 0);
      ctx.lineTo(r + 1.2, -3.1);
      ctx.lineTo(r + 1.2, 3.1);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(px, py, r + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = playerCar.teamColor;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px - r * 0.25, py - r * 0.25, r * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fill();
    }
  }
}
