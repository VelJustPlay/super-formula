import type { RaceEngine } from '../game/engine';

type TouchAction = 'throttle' | 'brake' | 'overtake' | 'tyre' | 'pit';

export interface InputHandlers {
  onPause: () => void;
  onCamera: () => void;
  onCycleTyre: () => void;
  onPit: () => void;
}

/**
 * Unified input for PC, phone and tablet.
 * - PC and laptop: WASD (or arrow keys), E / Shift for Overtake Mode.
 * - Phone and tablet: an on-screen joystick for steering, GAS and BRAKE pedals,
 *   plus OVERTAKE, PIT and TYRES buttons.
 * - Gamepads also work.
 * Every finger is tracked by pointer id so pedals and joystick work together.
 */
export class InputManager {
  private keys = new Set<string>();
  private touchHeld = new Set<TouchAction>();
  private pointers = new Map<number, TouchAction>();
  private engine: RaceEngine | null = null;
  private enabled = false;
  private handlers: InputHandlers;
  private root: HTMLElement;
  private padPrev: Record<string, boolean> = {};

  // On-screen joystick state.
  private stickId: number | null = null;
  private stickSteer = 0;
  private stickBase: HTMLElement | null = null;
  private stickKnob: HTMLElement | null = null;
  /** True when the thumb touched down in the steering zone (not on the stick circle itself). */
  private stickFree = false;
  private stickStartX = 0;

  constructor(root: HTMLElement, handlers: InputHandlers) {
    this.root = root;
    this.handlers = handlers;
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
    this.root.addEventListener('pointerdown', this.onPointerDown, { passive: false });
    this.root.addEventListener('pointermove', this.onPointerMove, { passive: false });
    this.root.addEventListener('pointerup', this.onPointerUp);
    this.root.addEventListener('pointercancel', this.onPointerUp);
    this.root.addEventListener('lostpointercapture', this.onPointerUp);
    this.root.addEventListener('contextmenu', (e) => {
      if ((e.target as HTMLElement).closest('.touch-controls')) e.preventDefault();
    });
  }

  attach(engine: RaceEngine, enabled: boolean): void {
    this.engine = engine;
    this.clear();
    this.enabled = enabled;
    this.apply();
  }

  detach(): void {
    this.enabled = false;
    this.engine = null;
    this.clear();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearInputs();
      this.apply();
    } else {
      this.apply();
    }
  }

  private clearInputs(): void {
    this.keys.clear();
    this.touchHeld.clear();
    this.pointers.clear();
    this.stickId = null;
    this.stickSteer = 0;
    this.stickFree = false;
    if (this.stickBase) {
      this.stickBase.classList.remove('is-active');
      const knob = this.stickBase.querySelector<HTMLElement>('.tc-stick-knob');
      if (knob) knob.style.transform = '';
    }
    this.root.querySelectorAll('.tc-btn.is-pressed').forEach((el) => el.classList.remove('is-pressed'));
  }

  private clear = (): void => {
    this.clearInputs();
    this.apply();
  };

  private drivingKey(code: string): boolean {
    return ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyE', 'ShiftLeft', 'ShiftRight', 'Space'].includes(code);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
    if (e.code === 'Escape') {
      // App-level overlay handles pause, but stop default fullscreen exit conflicts.
      if (this.engine) {
        e.preventDefault();
        this.handlers.onPause();
      }
      return;
    }
    if (!this.enabled || !this.engine) return;
    if (e.code === 'KeyC' && !e.repeat) { this.handlers.onCamera(); return; }
    if (e.code === 'KeyP' && !e.repeat) { e.preventDefault(); this.handlers.onPit(); return; }
    if (e.code === 'KeyT' && !e.repeat) { this.handlers.onCycleTyre(); return; }
    if (this.drivingKey(e.code)) {
      e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        this.apply();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (this.keys.delete(e.code)) this.apply();
  };

  private findButton(target: EventTarget | null): HTMLButtonElement | null {
    if (!(target instanceof Element)) return null;
    return target.closest<HTMLButtonElement>('[data-touch]');
  }

  // ───────────────────────────── On-screen joystick ─────────────────────────────

  private stickFromEvent(e: PointerEvent): void {
    const base = this.stickBase;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    // A hidden joystick (PC / laptop) has no size. Never divide by zero here: a bad
    // steering value would make the car and the camera leave the track.
    if (rect.width < 8 || rect.height < 8) {
      this.stickSteer = 0;
      return;
    }
    const max = rect.width * 0.3;
    // Thumb on the stick circle: steer is measured from the centre of the circle.
    // Thumb anywhere in the steering zone: steer is measured from where the thumb touched
    // down, so the car starts straight and turns with a smooth slide left or right.
    const originX = this.stickFree ? this.stickStartX : rect.left + rect.width / 2;
    const originY = this.stickFree ? e.clientY : rect.top + rect.height / 2;
    const range = this.stickFree ? rect.width * 0.62 : max;
    if (!(range > 0)) {
      this.stickSteer = 0;
      return;
    }
    let dx = e.clientX - originX;
    let dy = e.clientY - originY;
    const len = Math.hypot(dx, dy);
    if (len > range) {
      dx = (dx / len) * range;
      dy = (dy / len) * range;
    }
    // Easy steering: a wide centre dead zone, then a gentle curve. Small thumb moves give
    // small corrections, and full lock only comes near the edge of the range.
    const mag = Math.min(1, Math.abs(dx) / range);
    const dead = 0.16;
    const curved = Math.pow(Math.max(0, (mag - dead) / (1 - dead)), 1.35);
    const steer = Math.sign(dx) * curved;
    this.stickSteer = Number.isFinite(steer) ? Math.max(-1, Math.min(1, steer)) : 0;
    if (this.stickKnob) {
      const kx = (dx / range) * max;
      const ky = (dy / range) * max * 0.35;
      this.stickKnob.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
    }
    this.apply();
  }

  private releaseStick(e: PointerEvent): void {
    if (this.stickId !== e.pointerId) return;
    this.stickId = null;
    this.stickSteer = 0;
    if (this.stickBase) {
      this.stickBase.classList.remove('is-active');
      const knob = this.stickBase.querySelector<HTMLElement>('.tc-stick-knob');
      if (knob) knob.style.transform = '';
    }
    this.apply();
  }

  /** The lower-left part of the screen also steers, so a thumb does not have to hit the small circle. */
  private inSteerZone(e: PointerEvent, target: Element | null): boolean {
    if (e.clientX > window.innerWidth * 0.46 || e.clientY < window.innerHeight * 0.36) return false;
    if (target?.closest('button, a, input, select, .hud-topright, .hud-topleft, .pitwall, .telemetry, .hud-minimap, .hud-topcenter, .overlay-card')) return false;
    return true;
  }

  private onPointerDown = (e: PointerEvent): void => {
    const target = e.target instanceof Element ? e.target : null;
    const btn = this.findButton(e.target);
    let stick = target?.closest<HTMLElement>('#tc-stick') ?? null;
    this.stickFree = false;
    if (!stick && !btn && this.enabled && this.inSteerZone(e, target)) {
      stick = this.root.querySelector<HTMLElement>('#tc-stick');
      this.stickFree = true;
      this.stickStartX = e.clientX;
    }
    if (stick) {
      const sr = stick.getBoundingClientRect();
      // The touch controls are hidden on PC and laptop and have no size there. Ignore the tap.
      if (sr.width < 8 || sr.height < 8) stick = null;
    }
    if (stick) {
      if (!this.enabled) return;
      e.preventDefault();
      this.stickId = e.pointerId;
      this.stickBase = stick;
      this.stickKnob = stick.querySelector<HTMLElement>('.tc-stick-knob');
      stick.classList.add('is-active');
      stick.setPointerCapture?.(e.pointerId);
      this.stickFromEvent(e);
      return;
    }
    if (!btn || !btn.closest('.touch-controls')) return;
    const action = btn.dataset.touch as TouchAction | undefined;
    if (!action) return;
    e.preventDefault();
    btn.classList.add('is-pressed');
    btn.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, action);
    if (action === 'tyre') { this.handlers.onCycleTyre(); return; }
    if (action === 'pit') { this.handlers.onPit(); return; }
    this.touchHeld.add(action);
    this.apply();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.stickId !== e.pointerId) return;
    e.preventDefault();
    this.stickFromEvent(e);
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.releaseStick(e);
    const action = this.pointers.get(e.pointerId);
    if (!action) return;
    this.pointers.delete(e.pointerId);
    // Release the DOM highlight for this pointer's button.
    this.root.querySelectorAll<HTMLElement>('.tc-btn.is-pressed').forEach((el) => {
      if (el.dataset.touch === action && ![...this.pointers.values()].includes(action as TouchAction)) el.classList.remove('is-pressed');
    });
    if (action === 'tyre' || action === 'pit') return;
    if (![...this.pointers.values()].includes(action)) {
      this.touchHeld.delete(action);
      this.apply();
    }
  };

  private pollGamepad(): { steer: number; gas: boolean; brake: boolean; boost: boolean; pause: boolean; tyre: boolean; pit: boolean; camera: boolean } | null {
    if (typeof navigator.getGamepads !== 'function') return null;
    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { pad = p; break; }
    if (!pad) return null;
    const b = (i: number) => !!pad!.buttons[i]?.pressed;
    const ax = Math.abs(pad.axes[0] ?? 0) > 0.12 ? pad.axes[0] : 0;
    const steer = ax + (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
    const leftTrig = pad.buttons[6]?.value ?? 0;
    const rightTrig = pad.buttons[7]?.value ?? 0;
    return {
      steer: Math.max(-1, Math.min(1, steer)),
      gas: rightTrig > 0.05 || b(0),
      brake: leftTrig > 0.05 || b(1),
      boost: b(2) || b(5),
      pause: b(9),
      tyre: b(3),
      pit: b(4),
      camera: b(8),
    };
  }

  /** Called once per animation frame by the app while a session is live. */
  poll(): void {
    if (!this.engine) return;
    const pad = this.pollGamepad();
    if (!pad) return;
    const edge = (name: string, val: boolean): boolean => {
      const prev = this.padPrev[name] ?? false;
      this.padPrev[name] = val;
      return val && !prev;
    };
    const pPause = edge('pause', pad.pause);
    const pTyre = edge('tyre', pad.tyre);
    const pPit = edge('pit', pad.pit);
    const pCam = edge('camera', pad.camera);
    if (pPause) this.handlers.onPause();
    if (!this.enabled) return;
    if (pTyre) this.handlers.onCycleTyre();
    if (pPit) this.handlers.onPit();
    if (pCam) this.handlers.onCamera();
    if (Math.abs(pad.steer) > 0.01 || pad.gas || pad.brake || pad.boost) {
      const steer = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0)
        - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      const gas = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchHeld.has('throttle');
      const brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchHeld.has('brake');
      const totalSteer = steer + pad.steer + this.stickSteer;
      this.engine.setControls({
        steer: Number.isFinite(totalSteer) ? Math.max(-1, Math.min(1, totalSteer)) : 0,
        throttle: gas || pad.gas ? 1 : 0,
        brake: brake || pad.brake ? 1 : 0,
        overtake: pad.boost || this.keys.has('KeyE') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchHeld.has('overtake'),
      });
    }
  }

  private apply(): void {
    if (!this.engine || !this.enabled) return;
    const k = this.keys;
    const t = this.touchHeld;
    const keySteer = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const rawSteer = keySteer !== 0 ? keySteer : this.stickSteer;
    const steer = Number.isFinite(rawSteer) ? rawSteer : 0;
    const throttle = k.has('KeyW') || k.has('ArrowUp') || k.has('Space') || t.has('throttle') ? 1 : 0;
    const brake = k.has('KeyS') || k.has('ArrowDown') || t.has('brake') ? 1 : 0;
    const overtake = k.has('KeyE') || k.has('ShiftLeft') || k.has('ShiftRight') || t.has('overtake');
    this.engine.setControls({ steer, throttle, brake, overtake });
  }
}
