import type { RaceEngine } from '../game/engine';

type TouchAction = 'left' | 'right' | 'throttle' | 'brake' | 'overtake' | 'tyre' | 'pit';

export interface InputHandlers {
  onPause: () => void;
  onCamera: () => void;
  onCycleTyre: () => void;
  onPit: () => void;
}

/**
 * Unified keyboard + multi-touch + gamepad input. Keyboard and touch are merged
 * so a tablet with a keyboard works, and each finger on the screen is tracked
 * independently by pointer id.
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

  constructor(root: HTMLElement, handlers: InputHandlers) {
    this.root = root;
    this.handlers = handlers;
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
    this.root.addEventListener('pointerdown', this.onPointerDown, { passive: false });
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

  private onPointerDown = (e: PointerEvent): void => {
    const btn = this.findButton(e.target);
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

  private onPointerUp = (e: PointerEvent): void => {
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
      const steer = (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchHeld.has('right') ? 1 : 0)
        - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchHeld.has('left') ? 1 : 0);
      const gas = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchHeld.has('throttle');
      const brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchHeld.has('brake');
      this.engine.setControls({
        steer: Math.max(-1, Math.min(1, steer + pad.steer)),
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
    const steer = (k.has('KeyD') || k.has('ArrowRight') || t.has('right') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') || t.has('left') ? 1 : 0);
    const throttle = k.has('KeyW') || k.has('ArrowUp') || k.has('Space') || t.has('throttle') ? 1 : 0;
    const brake = k.has('KeyS') || k.has('ArrowDown') || t.has('brake') ? 1 : 0;
    const overtake = k.has('KeyE') || k.has('ShiftLeft') || k.has('ShiftRight') || t.has('overtake');
    this.engine.setControls({ steer, throttle, brake, overtake });
  }
}
