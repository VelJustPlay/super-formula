import type { Team } from '../data/teams';

export interface CarDrawSpec {
  livery: Team['livery'];
  helmet: [string, string, string];
  number: number;
  /** -1..1 steering input (front wheels turn with it). */
  steer: number;
  braking: boolean;
  /** Active aero Straight Mode (rear wing open). */
  aero: boolean;
  /** Overtake Mode electrical boost. */
  boost: boolean;
  ghost: boolean;
  damage: number;
  compoundColor: string;
  wet: boolean;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
}

function fillRR(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string): void {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawWheel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, spec: CarDrawSpec, front: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  if (front) ctx.rotate(spec.steer * 0.4);
  // Tyre
  fillRR(ctx, -w / 2, -h / 2, w, h, 0.15, '#090a0c');
  fillRR(ctx, -w / 2 + 0.05, -h / 2 + 0.04, w - 0.1, h - 0.08, 0.12, '#14161a');
  // Tread blocks on the outer edge
  ctx.fillStyle = '#1f2228';
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(-w / 2 + 0.12 + i * (w - 0.24) / 2.6, -h / 2 + 0.03, 0.07, h - 0.06);
  }
  // Wheel rim + compound ring
  ctx.beginPath();
  ctx.arc(0, 0, 0.17, 0, Math.PI * 2);
  ctx.fillStyle = '#8f969e';
  ctx.fill();
  ctx.lineWidth = 0.055;
  ctx.strokeStyle = spec.compoundColor;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 0.065, 0, Math.PI * 2);
  ctx.fillStyle = '#1b1e22';
  ctx.fill();
  // Brake glow
  if (spec.braking && !spec.ghost) {
    // Flat brake glow (no gradients).
    ctx.fillStyle = 'rgba(255,110,30,0.55)';
    ctx.beginPath();
    ctx.arc(0, 0, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function sidepodPath(ctx: CanvasRenderingContext2D, s: 1 | -1): void {
  ctx.beginPath();
  ctx.moveTo(0.66, s * 0.3);
  ctx.quadraticCurveTo(0.82, s * 0.84, 0.38, s * 0.93);
  ctx.lineTo(-0.95, s * 0.9);
  ctx.quadraticCurveTo(-1.38, s * 0.82, -1.34, s * 0.46);
  ctx.lineTo(-0.82, s * 0.27);
  ctx.closePath();
}

function drawSidepodAccent(ctx: CanvasRenderingContext2D, livery: Team['livery'], s: 1 | -1): void {
  const { primary, secondary, accent, dark, pattern } = livery;
  ctx.save();
  sidepodPath(ctx, s);
  ctx.clip();
  switch (pattern) {
    case 'silver':
      ctx.fillStyle = secondary;
      ctx.fillRect(-1.2, s * 0.52 - 0.06, 1.7, 0.13);
      ctx.fillStyle = accent;
      ctx.fillRect(0.28, s * 0.74 - 0.05, 0.62, 0.1);
      break;
    case 'rosso':
      ctx.fillStyle = secondary;
      ctx.fillRect(-1.2, s * 0.72 - 0.12, 1.25, 0.55);
      ctx.fillStyle = accent;
      ctx.fillRect(0.2, s * 0.8 - 0.07, 0.55, 0.13);
      break;
    case 'papaya':
      ctx.fillStyle = secondary;
      ctx.fillRect(-1.45, s * 0.27 - 0.02, 0.92, 0.75);
      ctx.fillStyle = accent;
      ctx.fillRect(-0.56, s * 0.3 - 0.03, 0.09, 0.7);
      break;
    case 'bull':
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.moveTo(0.7, s * 0.38);
      ctx.lineTo(0.2, s * 0.93);
      ctx.lineTo(-0.18, s * 0.93);
      ctx.lineTo(0.32, s * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(-1.2, s * 0.56 - 0.045, 1.2, 0.09);
      break;
    case 'toro':
      ctx.fillStyle = secondary;
      ctx.fillRect(-1.45, s * 0.64 - 0.08, 1.2, 0.42);
      ctx.fillStyle = accent;
      ctx.fillRect(0.05, s * 0.8 - 0.065, 0.55, 0.13);
      break;
    case 'racing':
      ctx.fillStyle = secondary;
      ctx.fillRect(-1.3, s * 0.78 - 0.06, 1.8, 0.12);
      ctx.fillStyle = dark;
      ctx.fillRect(-1.2, s * 0.38 - 0.05, 1.05, 0.1);
      break;
    case 'alpine':
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.moveTo(-0.4, s * 0.25);
      ctx.lineTo(0.35, s * 0.25);
      ctx.lineTo(-0.2, s * 0.95);
      ctx.lineTo(-1.0, s * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(-1.15, s * 0.46 - 0.035, 0.5, 0.07);
      break;
    case 'haas':
      ctx.fillStyle = accent;
      ctx.fillRect(-1.45, s * 0.58 - 0.02, 1.35, 0.45);
      ctx.fillStyle = secondary;
      ctx.fillRect(0.36, s * 0.8 - 0.07, 0.42, 0.14);
      break;
    case 'audi':
      ctx.fillStyle = accent;
      ctx.fillRect(-1.45, s * 0.5 - 0.02, 0.95, 0.5);
      ctx.fillStyle = secondary;
      ctx.fillRect(-0.5, s * 0.3 - 0.04, 0.11, 0.68);
      break;
    case 'williams':
      ctx.fillStyle = secondary;
      ctx.fillRect(-1.2, s * 0.54 - 0.06, 1.55, 0.13);
      ctx.fillStyle = accent;
      ctx.fillRect(0.32, s * 0.82 - 0.06, 0.46, 0.12);
      break;
    case 'cadillac':
      if (s === -1) {
        ctx.fillStyle = secondary;
        ctx.fillRect(-1.45, -1.1, 2.4, 2.2);
        ctx.fillStyle = primary;
        ctx.fillRect(-0.2, -1.1, 1.2, 2.2);
      } else {
        ctx.fillStyle = secondary;
        ctx.fillRect(0.25, 0.68, 0.55, 0.3);
      }
      ctx.fillStyle = accent;
      ctx.fillRect(-1.1, s * 0.62 - 0.045, 1.25, 0.09);
      break;
    case 'stripe':
      // Two clean racing stripes down the sidepod.
      ctx.fillStyle = secondary;
      ctx.save();
      ctx.translate(0, s * 0.6);
      ctx.rotate(-0.06 * s);
      ctx.fillRect(-1.5, -0.2, 2.3, 0.14);
      ctx.fillRect(-1.5, 0.12, 2.3, 0.06);
      ctx.restore();
      ctx.fillStyle = accent;
      ctx.fillRect(0.1, s * 0.82 - 0.06, 0.5, 0.12);
      break;
    case 'split':
      // The rear half of the sidepod takes the second colour, with a diagonal cut.
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.moveTo(-1.5, s * 0.2);
      ctx.lineTo(-0.34, s * 0.2);
      ctx.lineTo(-0.72, s * 1.0);
      ctx.lineTo(-1.5, s * 1.0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(-0.34, s * 0.2);
      ctx.lineTo(-0.22, s * 0.2);
      ctx.lineTo(-0.6, s * 1.0);
      ctx.lineTo(-0.72, s * 1.0);
      ctx.closePath();
      ctx.fill();
      break;
    case 'chevron':
      // Forward-pointing chevrons on the sidepod.
      ctx.fillStyle = secondary;
      for (let i = 0; i < 3; i++) {
        const x = -1.05 + i * 0.48;
        ctx.beginPath();
        ctx.moveTo(x, s * 0.36);
        ctx.lineTo(x + 0.22, s * 0.36);
        ctx.lineTo(x + 0.1, s * 0.9);
        ctx.lineTo(x - 0.12, s * 0.9);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = accent;
      ctx.fillRect(0.32, s * 0.76 - 0.06, 0.3, 0.12);
      break;
    case 'solar':
      // Rising sun blocks from the rear of the sidepod.
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.arc(-1.0, s * 0.86, 0.62, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accent;
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(-1.56, s * 0.52 - i * 0.14, 1.14, 0.06);
      }
      break;
  }
  // Cooler louvres
  ctx.strokeStyle = 'rgba(0,0,0,0.36)';
  ctx.lineWidth = 0.04;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-0.62 - i * 0.15, s * 0.42);
    ctx.lineTo(-0.74 - i * 0.15, s * 0.68);
    ctx.stroke();
  }
  ctx.restore();
}

/** Draw one 2026-spec F1 car in local metres (+x forward, +y right). */
export function drawCar(ctx: CanvasRenderingContext2D, spec: CarDrawSpec): void {
  const { livery } = spec;
  const { primary, secondary, accent, dark, pattern } = livery;
  const brakeGlow = spec.braking && !spec.ghost;

  ctx.save();

  // Ground shadow.
  if (!spec.ghost) {
    fillRR(ctx, -2.82, -1.1, 5.75, 2.35, 0.65, 'rgba(0,0,0,0.34)');
    fillRR(ctx, -2.6, -0.9, 5.1, 1.9, 0.5, 'rgba(0,0,0,0.22)');
  }

  // Floor and diffuser.
  fillRR(ctx, -2.5, -0.94, 4.0, 1.88, 0.3, dark);
  fillRR(ctx, -2.1, -0.99, 2.8, 0.1, 0.03, accent);
  fillRR(ctx, -2.1, 0.89, 2.8, 0.1, 0.03, accent);
  fillRR(ctx, -2.98, -0.68, 0.48, 1.36, 0.09, '#07090c');
  ctx.strokeStyle = '#2e3238';
  ctx.lineWidth = 0.035;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(-2.96, i * 0.24);
    ctx.lineTo(-2.52, i * 0.22);
    ctx.stroke();
  }

  // Suspension arms.
  ctx.strokeStyle = '#0c0e11';
  ctx.lineWidth = 0.085;
  ctx.lineCap = 'round';
  const arms: [number, number, number, number][] = [
    [1.42, -0.35, 1.5, -0.82], [1.82, -0.36, 1.52, -0.82],
    [1.42, 0.35, 1.5, 0.82], [1.82, 0.36, 1.52, 0.82],
    [-1.4, -0.38, -1.72, -0.82], [-1.82, -0.36, -1.74, -0.82],
    [-1.4, 0.38, -1.72, 0.82], [-1.82, 0.36, -1.74, 0.82],
  ];
  for (const [x1, y1, x2, y2] of arms) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Wheels.
  drawWheel(ctx, -1.74, -0.96, 0.82, 0.46, spec, false);
  drawWheel(ctx, -1.74, 0.96, 0.82, 0.46, spec, false);
  drawWheel(ctx, 1.5, -0.96, 0.8, 0.44, spec, true);
  drawWheel(ctx, 1.5, 0.96, 0.8, 0.44, spec, true);

  // Sidepods.
  for (const s of [-1, 1] as const) {
    sidepodPath(ctx, s);
    ctx.fillStyle = primary;
    ctx.fill();
    drawSidepodAccent(ctx, livery, s);
    // Inlet
    fillRR(ctx, 0.46, s * 0.66 - 0.17, 0.28, 0.34, 0.08, '#0a0c0f');
    fillRR(ctx, 0.5, s * 0.66 - 0.11, 0.09, 0.22, 0.035, accent);
    // Edge highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 0.03;
    ctx.stroke();
  }

  // Engine cover.
  ctx.beginPath();
  ctx.moveTo(0.28, -0.3);
  ctx.quadraticCurveTo(-0.6, -0.36, -1.5, -0.26);
  ctx.quadraticCurveTo(-2.15, -0.2, -2.42, -0.13);
  ctx.lineTo(-2.42, 0.13);
  ctx.quadraticCurveTo(-2.15, 0.2, -1.5, 0.26);
  ctx.quadraticCurveTo(-0.6, 0.36, 0.28, 0.3);
  ctx.closePath();
  let cover = primary;
  if (pattern === 'silver') cover = '#101317';
  if (pattern === 'haas') cover = '#14171c';
  if (pattern === 'audi') cover = '#101317';
  if (pattern === 'papaya') cover = '#15181d';
  if (pattern === 'bull') cover = '#0e1c4f';
  if (pattern === 'split') cover = secondary;
  if (pattern === 'chevron') cover = dark;
  if (pattern === 'solar') cover = '#12151c';
  ctx.fillStyle = cover;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 0.03;
  ctx.stroke();

  // Centre stripe / shark fin.
  let finColor = secondary;
  if (pattern === 'bull') finColor = accent;
  if (pattern === 'toro') finColor = accent;
  if (pattern === 'audi') finColor = secondary;
  if (pattern === 'haas') finColor = secondary;
  if (pattern === 'silver') finColor = secondary;
  if (pattern === 'split' || pattern === 'chevron') finColor = accent;
  if (pattern === 'stripe' || pattern === 'solar') finColor = secondary;
  fillRR(ctx, -2.2, -0.065, 1.82, 0.13, 0.05, finColor);
  if (pattern === 'silver' || pattern === 'alpine' || pattern === 'papaya' || pattern === 'racing') {
    fillRR(ctx, -1.85, -0.13, 0.22, 0.26, 0.06, dark);
  }

  // Roll hoop / airbox.
  const hoopColor = pattern === 'stripe' || pattern === 'split' || pattern === 'chevron' || pattern === 'solar'
    ? accent
    : secondary === '#FFF4E6' ? '#14161a' : secondary;
  fillRR(ctx, -0.46, -0.19, 0.4, 0.38, 0.14, hoopColor);
  fillRR(ctx, -0.38, -0.12, 0.16, 0.24, 0.06, '#090b0e');
  fillRR(ctx, -0.6, -0.22, 0.1, 0.44, 0.04, accent);

  // Cockpit opening.
  fillRR(ctx, -0.16, -0.3, 0.82, 0.6, 0.25, '#07090c');
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 0.035;
  rr(ctx, -0.14, -0.285, 0.78, 0.57, 0.24);
  ctx.stroke();

  // Driver helmet.
  ctx.save();
  ctx.translate(0.16, 0);
  ctx.beginPath();
  ctx.arc(0, 0, 0.195, 0, Math.PI * 2);
  ctx.fillStyle = spec.helmet[0];
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 0.195, -0.9, 0.9);
  ctx.lineTo(0.02, 0);
  ctx.closePath();
  ctx.fillStyle = spec.helmet[1];
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.03, 0.04, 0.11, 0, Math.PI * 2);
  ctx.fillStyle = spec.helmet[2];
  ctx.fill();
  // Visor
  fillRR(ctx, 0.1, -0.17, 0.095, 0.34, 0.07, '#0a0b0e');
  fillRR(ctx, 0.13, -0.12, 0.03, 0.24, 0.03, 'rgba(140,210,255,0.55)');
  ctx.restore();

  // Nose cone.
  ctx.beginPath();
  ctx.moveTo(0.5, -0.29);
  ctx.quadraticCurveTo(1.55, -0.22, 2.58, -0.11);
  ctx.lineTo(2.68, -0.045);
  ctx.lineTo(2.7, 0.045);
  ctx.lineTo(2.58, 0.11);
  ctx.quadraticCurveTo(1.55, 0.22, 0.5, 0.29);
  ctx.closePath();
  ctx.fillStyle = primary;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 0.03;
  ctx.stroke();
  // Car number badge on the nose (the custom car uses the player's chosen number).
  if (spec.number > 0) {
    fillRR(ctx, 1.36, -0.2, 0.72, 0.4, 0.09, 'rgba(10,12,16,0.88)');
    ctx.save();
    ctx.fillStyle = '#f7f9fc';
    ctx.font = '800 0.31px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(spec.number), 1.72, 0.015);
    ctx.restore();
  }
  // Nose tip colour.
  let noseTip = secondary;
  if (pattern === 'bull') noseTip = secondary;
  if (pattern === 'silver') noseTip = accent;
  if (pattern === 'split' || pattern === 'chevron' || pattern === 'solar') noseTip = accent;
  ctx.beginPath();
  ctx.moveTo(2.18, -0.155);
  ctx.lineTo(2.68, -0.05);
  ctx.lineTo(2.7, 0);
  ctx.lineTo(2.68, 0.05);
  ctx.lineTo(2.18, 0.155);
  ctx.lineTo(2.02, 0.05);
  ctx.lineTo(2.02, -0.05);
  ctx.closePath();
  ctx.fillStyle = noseTip;
  ctx.fill();
  // Halo.
  ctx.strokeStyle = '#0d0f12';
  ctx.lineWidth = 0.105;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.34, -0.34);
  ctx.quadraticCurveTo(0.35, -0.4, 0.76, -0.09);
  ctx.lineTo(0.88, 0);
  ctx.lineTo(0.76, 0.09);
  ctx.quadraticCurveTo(0.35, 0.4, -0.34, 0.34);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 0.028;
  ctx.beginPath();
  ctx.moveTo(-0.12, -0.355);
  ctx.quadraticCurveTo(0.34, -0.39, 0.67, -0.16);
  ctx.stroke();

  // Front wing.
  ctx.save();
  if (spec.damage > 0.25) ctx.translate(0, spec.damage * 0.12);
  const fwMain = pattern === 'haas' || pattern === 'toro' ? secondary : primary;
  fillRR(ctx, 2.24, -1.0, 0.24, 2.0, 0.08, fwMain);
  fillRR(ctx, 2.47, -1.07, 0.22, 2.14, 0.08, accent);
  // Wing slots
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  for (const y of [-0.72, -0.36, 0, 0.36, 0.72]) {
    ctx.fillRect(2.28, y - 0.025, 0.16, 0.05);
  }
  // Endplates
  fillRR(ctx, 2.16, -1.15, 0.68, 0.15, 0.07, secondary);
  fillRR(ctx, 2.16, 1.0, 0.68, 0.15, 0.07, secondary);
  fillRR(ctx, 2.56, -1.17, 0.16, 2.34, 0.06, accent);
  ctx.restore();

  // Rear wing.
  const mainWing = pattern === 'silver' || pattern === 'papaya' || pattern === 'haas' ? accent : secondary;
  fillRR(ctx, -2.92, -1.13, 0.72, 0.14, 0.07, pattern === 'cadillac' ? accent : primary);
  fillRR(ctx, -2.92, 0.99, 0.72, 0.14, 0.07, accent);
  fillRR(ctx, -2.7, -0.99, 0.26, 1.98, 0.07, mainWing);
  if (spec.aero) {
    // Open active-aero flap: clear bright highlight and a dark gap.
    ctx.fillStyle = '#0a0c0f';
    ctx.fillRect(-2.93, -0.94, 0.14, 1.88);
    fillRR(ctx, -3.0, -0.97, 0.1, 1.94, 0.04, '#66e8ff');
    ctx.strokeStyle = 'rgba(102,232,255,0.9)';
    ctx.lineWidth = 0.035;
    ctx.strokeRect(-2.96, -1.13, 0.8, 0.14);
    ctx.strokeRect(-2.96, 0.99, 0.8, 0.14);
  } else {
    fillRR(ctx, -2.88, -0.92, 0.2, 1.84, 0.06, primary);
    fillRR(ctx, -2.86, -0.9, 0.07, 1.8, 0.03, accent);
  }
  // Rear endplate accent caps
  fillRR(ctx, -2.94, -1.16, 0.2, 0.2, 0.06, accent);
  fillRR(ctx, -2.94, 0.96, 0.2, 0.2, 0.06, accent);

  // Rain light + exhaust.
  ctx.beginPath();
  ctx.arc(-3.02, 0, 0.11, 0, Math.PI * 2);
  ctx.fillStyle = spec.wet || brakeGlow ? '#ff2b2b' : '#5a0e12';
  ctx.fill();
  if (spec.wet || brakeGlow) {
    // Flat tail-light glow (no gradients).
    ctx.fillStyle = 'rgba(255,50,50,0.32)';
    ctx.beginPath();
    ctx.arc(-3.02, 0, 0.44, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bright body highlight line (gives the car a glossy top surface).
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  ctx.moveTo(0.7, -0.05);
  ctx.quadraticCurveTo(1.5, -0.07, 2.15, -0.055);
  ctx.stroke();
  // Tyre smoke/brake glow accent along the floor when braking.
  if (brakeGlow) {
    ctx.fillStyle = 'rgba(255,90,20,0.16)';
    rr(ctx, -2.1, -0.86, 0.45, 1.72, 0.2);
    ctx.fill();
  }

  // Overtake Mode electrical boost flame.
  if (spec.boost && !spec.ghost) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const y of [-0.16, 0.16]) {
      ctx.beginPath();
      ctx.moveTo(-2.98, y - 0.09);
      ctx.lineTo(-4.35, y * 1.7);
      ctx.lineTo(-2.98, y + 0.09);
      ctx.closePath();
      ctx.fillStyle = 'rgba(64,196,255,0.5)';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-3.0, y - 0.045);
      ctx.lineTo(-3.7, y * 1.2);
      ctx.lineTo(-3.0, y + 0.045);
      ctx.closePath();
      ctx.fillStyle = 'rgba(220,248,255,0.85)';
      ctx.fill();
    }
    ctx.restore();
  }

  // Broken front wing hint.
  if (spec.damage > 0.55) {
    ctx.strokeStyle = '#0b0c0e';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(2.52, 0.48);
    ctx.lineTo(2.3, 0.74);
    ctx.lineTo(2.46, 0.95);
    ctx.stroke();
  }

  ctx.restore();
}

/** Draw a large angled showroom car into a small canvas (for driver/team selection). */
export function drawCarPreview(
  canvas: HTMLCanvasElement,
  team: Team,
  helmet: [string, string, string],
  number: number,
  opts: { compoundColor?: string; angled?: boolean; ghost?: boolean; wet?: boolean; boost?: boolean; aero?: boolean } = {},
): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(160, Math.round(rect.width || canvas.clientWidth || 320));
  const h = Math.max(90, Math.round(rect.height || canvas.clientHeight || 150));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const scale = Math.min(w / 8.6, h / 4.35);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(opts.angled === false ? 0 : -0.3);
  ctx.scale(scale, scale);
  ctx.translate(-0.45, 0);
  drawCar(ctx, {
    livery: team.livery, helmet, number, steer: 0.2, braking: false,
    aero: opts.aero ?? false, boost: opts.boost ?? false, ghost: opts.ghost ?? false, damage: 0,
    compoundColor: opts.compoundColor ?? '#F0182B', wet: opts.wet ?? false,
  });
  ctx.restore();
}
