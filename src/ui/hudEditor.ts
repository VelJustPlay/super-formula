import type { HudLayout } from '../core/storage';

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export interface HudWidgetDef {
  id: string;
  label: string;
  selector: string;
}

/** Every panel the player can move, hide or show in Edit HUD. */
export const HUD_WIDGETS: HudWidgetDef[] = [
  { id: 'pos', label: 'POSITION', selector: '.hud-topleft' },
  { id: 'tower', label: 'TIMING', selector: '.hud-topright' },
  { id: 'alerts', label: 'ALERTS', selector: '.hud-topcenter' },
  { id: 'pitwall', label: 'PIT WALL', selector: '.pitwall' },
  { id: 'map', label: 'TRACK MAP', selector: '.hud-minimap' },
  { id: 'telemetry', label: 'TELEMETRY', selector: '.telemetry' },
  { id: 'keys', label: 'KEYS', selector: '.controls-hint' },
  { id: 'steer', label: 'STEERING', selector: '.tc-stick' },
  { id: 'pedals', label: 'PEDALS', selector: '.tc-group.tc-pedals' },
  { id: 'actions', label: 'BUTTONS', selector: '.tc-group.tc-actions' },
];

export interface HudEditorCallbacks {
  /** Save the layout (called when the player taps DONE, RESET or leaves edit mode). */
  onSave: (layout: HudLayout) => void;
  /** The player finished editing; the app can show the pause menu again. */
  onDone: () => void;
}

function sanitize(layout: HudLayout | undefined | null): HudLayout {
  const out: HudLayout = {};
  if (!layout) return out;
  for (const def of HUD_WIDGETS) {
    const raw = layout[def.id];
    if (!raw) continue;
    const item: HudLayout[string] = {};
    if (typeof raw.x === 'number' && Number.isFinite(raw.x) && typeof raw.y === 'number' && Number.isFinite(raw.y)) {
      item.x = clamp(raw.x, 0, 1);
      item.y = clamp(raw.y, 0, 1);
    }
    if (raw.hidden) item.hidden = true;
    if (item.x !== undefined || item.hidden) out[def.id] = item;
  }
  return out;
}

/**
 * Edit HUD mode. The player drags any panel to any place on the screen and can hide or
 * show panels. Positions are saved as a fraction of the screen, so they also work after
 * the phone turns from portrait to landscape.
 */
export class HudEditor {
  private root: HTMLElement;
  private layout: HudLayout;
  private callbacks: HudEditorCallbacks;
  private els = new Map<string, HTMLElement>();
  private active = false;
  private bar: HTMLElement;
  private drag: { el: HTMLElement; dx: number; dy: number; pointerId: number } | null = null;
  private chips: { id: string; btn: HTMLButtonElement }[] = [];

  constructor(root: HTMLElement, layout: HudLayout | undefined, callbacks: HudEditorCallbacks) {
    this.root = root;
    this.layout = sanitize(layout);
    this.callbacks = callbacks;
    for (const def of HUD_WIDGETS) {
      const el = root.querySelector<HTMLElement>(def.selector);
      if (el) {
        this.els.set(def.id, el);
        el.dataset.hudId = def.id;
      }
    }
    this.bar = document.createElement('div');
    this.bar.className = 'hud-edit-bar';
    this.bar.innerHTML = `
      <div class="hud-edit-head"><b>MOVE THE HUD</b><span>Drag any panel. Tap a name to hide or show it.</span></div>
      <div class="hud-edit-chips" role="group" aria-label="HUD panels"></div>
      <div class="hud-edit-actions">
        <button class="hud-edit-btn" type="button" data-hud-action="reset">RESET</button>
        <button class="hud-edit-btn is-primary" type="button" data-hud-action="done">DONE</button>
      </div>`;
    this.root.appendChild(this.bar);
    const chips = this.bar.querySelector<HTMLElement>('.hud-edit-chips')!;
    for (const def of HUD_WIDGETS) {
      if (!this.els.has(def.id)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-edit-chip';
      btn.dataset.hudChip = def.id;
      btn.textContent = def.label;
      chips.appendChild(btn);
      this.chips.push({ id: def.id, btn });
    }
    this.bar.addEventListener('click', this.onBarClick);
    this.root.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove, { passive: false });
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    window.addEventListener('resize', this.onResize);
    this.applyLayout();
  }

  get editing(): boolean {
    return this.active;
  }

  /** Put the saved layout on the HUD. No saved place means the normal CSS place. */
  private applyLayout(): void {
    for (const [id, el] of this.els) {
      const pos = this.layout[id];
      if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
        el.style.left = `${(clamp(pos.x, 0, 1) * 100).toFixed(3)}%`;
        el.style.top = `${(clamp(pos.y, 0, 1) * 100).toFixed(3)}%`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.transform = 'none';
      } else {
        el.style.left = '';
        el.style.top = '';
        el.style.right = '';
        el.style.bottom = '';
        el.style.transform = '';
      }
      el.style.display = pos?.hidden ? 'none' : '';
    }
  }

  /** Turn the current CSS layout into inline pixels, so nothing jumps when editing starts. */
  private freeze(): void {
    for (const [id, el] of this.els) {
      if (this.layout[id]?.hidden) continue;
      if (el.getClientRects().length === 0) continue;
      const r = el.getBoundingClientRect();
      el.style.left = `${r.left}px`;
      el.style.top = `${r.top}px`;
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      el.style.transform = 'none';
    }
  }

  /** Read where the panels are now and keep that as a fraction of the screen. */
  private storeFromDom(): void {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    for (const [id, el] of this.els) {
      const cur = this.layout[id] ?? {};
      if (cur.hidden || el.style.display === 'none') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      this.layout[id] = { ...cur, x: clamp(r.left / vw, 0, 1), y: clamp(r.top / vh, 0, 1) };
    }
  }

  private refreshChips(): void {
    for (const c of this.chips) {
      const el = this.els.get(c.id)!;
      const pos = this.layout[c.id];
      // A panel the CSS hides at this screen size (for example the map on a phone) has no chip.
      const available = !!pos?.hidden || el.getClientRects().length > 0;
      c.btn.hidden = !available;
      c.btn.classList.toggle('is-off', !!pos?.hidden);
      c.btn.setAttribute('aria-pressed', String(!!pos?.hidden));
    }
  }

  setEditing(on: boolean): void {
    if (on === this.active) return;
    if (on) {
      this.active = true;
      this.root.classList.add('is-editing');
      this.freeze();
      this.refreshChips();
      return;
    }
    this.active = false;
    this.drag = null;
    this.root.classList.remove('is-editing');
    this.storeFromDom();
    this.callbacks.onSave(sanitize(this.layout));
  }

  private onBarClick = (e: MouseEvent): void => {
    const t = e.target instanceof Element ? e.target : null;
    const chip = t?.closest<HTMLElement>('[data-hud-chip]');
    if (chip) {
      const id = chip.dataset.hudChip ?? '';
      if (!this.els.has(id)) return;
      const pos = { ...(this.layout[id] ?? {}) };
      pos.hidden = !pos.hidden;
      this.layout[id] = pos;
      this.applyLayout();
      this.freeze();
      this.refreshChips();
      return;
    }
    const action = t?.closest<HTMLElement>('[data-hud-action]')?.dataset.hudAction;
    if (action === 'reset') {
      this.layout = {};
      this.applyLayout();
      this.freeze();
      this.refreshChips();
      this.callbacks.onSave({});
    } else if (action === 'done') {
      this.setEditing(false);
      this.callbacks.onDone();
    }
  };

  private onDown = (e: PointerEvent): void => {
    if (!this.active) return;
    const target = e.target instanceof Element ? e.target : null;
    if (!target || target.closest('.hud-edit-bar')) return;
    const widget = target.closest<HTMLElement>('[data-hud-id]');
    if (!widget) return;
    e.preventDefault();
    e.stopPropagation();
    const r = widget.getBoundingClientRect();
    this.drag = { el: widget, dx: e.clientX - r.left, dy: e.clientY - r.top, pointerId: e.pointerId };
    widget.classList.add('is-dragging');
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.active || !this.drag || e.pointerId !== this.drag.pointerId) return;
    e.preventDefault();
    const { el, dx, dy } = this.drag;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(r.width, vw);
    const h = Math.min(r.height, vh);
    const x = clamp(e.clientX - dx, 0, Math.max(0, vw - w));
    const y = clamp(e.clientY - dy, 0, Math.max(0, vh - h));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.transform = 'none';
  };

  private onUp = (e: PointerEvent): void => {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    this.drag.el.classList.remove('is-dragging');
    this.drag = null;
  };

  private onResize = (): void => {
    if (!this.active) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    for (const el of this.els.values()) {
      if (el.style.display === 'none' || el.getClientRects().length === 0) continue;
      const r = el.getBoundingClientRect();
      el.style.left = `${clamp(r.left, 0, Math.max(0, vw - Math.min(r.width, vw)))}px`;
      el.style.top = `${clamp(r.top, 0, Math.max(0, vh - Math.min(r.height, vh)))}px`;
    }
  };

  destroy(): void {
    this.bar.removeEventListener('click', this.onBarClick);
    this.root.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('resize', this.onResize);
    this.bar.remove();
  }
}
