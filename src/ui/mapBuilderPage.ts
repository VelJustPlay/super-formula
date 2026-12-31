import {
  CUSTOM_TRACK_PREFIX,
  MAP_AUTO_CLOSE_GAP,
  MAP_EDITOR_HEIGHT,
  MAP_EDITOR_WIDTH,
  MAP_MIN_LENGTH,
  MAP_MODEL_START,
  MAP_MODELS,
  MAP_OPEN_CLOSE_MIN,
  MAP_THEMES,
  MAP_TEMPLATES,
  RUNOFF_STYLES,
  cleanMapPoints,
  customTrackDef,
  mapFaults,
  mirrorMapPoints,
  normalizeCustomTrack,
  openPathLength,
  placeModelPoints,
  reverseMapPoints,
  validateMap,
  type CustomTrack,
  type MapCheck,
  type TrackModel,
} from '../game/customTracks';
import type { Track } from '../game/track';
import { getPalette, type Palette } from '../game/scenery';
import { buildPreviewTrack, circuitSvg, createCircuitPaint, drawCircuitPreview, previewKey, type CircuitPaint } from './trackPreview';
import { icon } from './icons';
import { escapeHtml } from '../core/format';

export interface MapBuilderCallbacks {
  onBack(): void;
  onSave(track: CustomTrack): void;
  onDelete(id: string): void;
  onDrive(track: CustomTrack, mode: 'race' | 'alone'): void;
}

interface EditorState {
  id: string | null;
  createdAt: number | null;
  name: string;
  coords: [number, number][];
  halfWidth: number;
  runoff: number;
  runoffStyle: CustomTrack['runoffStyle'];
  laps: number;
  theme: CustomTrack['theme'];
  /** True while the track is an open line that is still being built with model pieces. */
  open: boolean;
  /** How many preset track pieces have been placed in this Model Kit. */
  parts: number;
}

interface EditorSnapshot {
  coords: [number, number][];
  open: boolean;
  parts: number;
}

function formatLap(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function isPcOnlyBlocked(): boolean {
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const touch = document.body.classList.contains('touch-device') || (navigator.maxTouchPoints > 0 && window.matchMedia('(any-pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches);
  return coarse || touch;
}

export class MapBuilderPage {
  private page: HTMLElement | null = null;
  private tracks: CustomTrack[];
  private editing: EditorState | null = null;
  private selected = -1;
  private hoverMid = -1;
  private undoStack: EditorSnapshot[] = [];
  private redoStack: EditorSnapshot[] = [];
  private snap = false;
  private drag: { kind: 'point' | 'new'; index: number; pointerId: number } | null = null;
  private modelTool: string | null = null;
  private modelRot = 0;
  private modelFlip = false;
  private canvas: HTMLCanvasElement | null = null;
  private deleteArmed: string | null = null;
  private deleteTimer = 0;
  private status = '';
  private statusTone: 'ok' | 'bad' | '' = '';
  private modelDrag: { id: string; pointerId: number; startX: number; startY: number; active: boolean; overCanvas: boolean } | null = null;
  private dragGhost: HTMLElement | null = null;
  private lastModelPointerAt = 0;
  /** Cached live preview of a valid circuit: the real Track object plus its paint layers. */
  private preview: { key: string; track: Track; paint: CircuitPaint } | null = null;

  constructor(private root: HTMLElement, customTracks: CustomTrack[] | undefined, private cb: MapBuilderCallbacks) {
    this.tracks = [...(customTracks ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
    if (isPcOnlyBlocked()) {
      root.innerHTML = `
        <section class="page page-mapbuilder" aria-label="Map Builder">
          <header class="topbar">
            <button class="btn btn-ghost btn-back" type="button" data-action="mb-back">${icon('chevronLeft')}<span>MENU</span></button>
            <div class="topbar-title"><span class="eyebrow">PRIVATE GALLERY</span><h1>MAP BUILDER</h1></div>
            <div class="topbar-side"><span class="ctx-chip">${icon('lock')} PC ONLY</span></div>
          </header>
          <div class="mb-pc-gate card">
            <div class="mb-gate-icon">${icon('lock')}</div>
            <span class="eyebrow">COMPUTER ONLY</span>
            <h2>BUILD MAPS ON A PC OR LAPTOP</h2>
            <p>Map Builder needs a mouse or trackpad and a keyboard. Open the game on a computer to draw and save your own circuits. Any maps saved on this device can still be driven on a phone or tablet.</p>
            <button class="btn btn-primary" type="button" data-action="mb-back">${icon('chevronLeft')}BACK TO MENU</button>
          </div>
        </section>`;
      this.bindRoot();
      return;
    }
    this.renderGallery();
  }

  destroy(): void {
    window.clearTimeout(this.deleteTimer);
    this.cancelModelDrag();
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private bindRoot(): void {
    this.page = this.root.querySelector<HTMLElement>('.page-mapbuilder');
    if (!this.page) return;
    this.page.addEventListener('click', this.onClick);
    this.page.addEventListener('change', this.onChange);
    this.page.addEventListener('input', this.onChange);
  }

  private reattach(): void {
    this.page = this.root.querySelector<HTMLElement>('.page-mapbuilder');
    if (!this.page) return;
    this.page.addEventListener('click', this.onClick);
    this.page.addEventListener('change', this.onChange);
    this.page.addEventListener('input', this.onChange);
  }

  // ───────────────────────────── Gallery ─────────────────────────────

  private renderGallery(message = ''): void {
    this.cancelModelDrag();
    this.editing = null;
    this.selected = -1;
    const cards = this.tracks.length
      ? this.tracks.map((t) => {
        const def = customTrackDef(t);
        const check = validateMap(t.coords, t.halfWidth);
        return `
          <article class="mb-card card${this.deleteArmed === t.id ? ' is-armed' : ''}">
            <div class="mb-card-preview">${this.previewSvg(t)}</div>
            <div class="mb-card-info">
              <span class="eyebrow">PRIVATE MAP · ${escapeHtml((MAP_THEMES.find((m) => m.id === t.theme)?.label ?? 'Parkland').toUpperCase())}</span>
              <h3>${escapeHtml(t.name)}</h3>
              <p>${(def.length / 1000).toFixed(2)} km · ${Math.max(4, check.corners)} turns · ${t.laps} laps · ${t.halfWidth.toFixed(1)} m half width</p>
              <div class="mb-card-actions">
                <button class="btn btn-primary btn-sm" type="button" data-action="mb-race" data-id="${t.id}">${icon('flag')}RACE</button>
                <button class="btn btn-secondary btn-sm" type="button" data-action="mb-alone" data-id="${t.id}">${icon('clock')}DRIVE ALONE</button>
                <button class="btn btn-ghost btn-sm" type="button" data-action="mb-edit" data-id="${t.id}">EDIT</button>
                <button class="btn btn-ghost btn-sm" type="button" data-action="mb-copy" data-id="${t.id}" title="Open a copy of this map as a new map">COPY</button>
                <button class="btn btn-ghost btn-sm btn-danger-ghost" type="button" data-action="mb-delete" data-id="${t.id}">${this.deleteArmed === t.id ? 'CLICK AGAIN TO DELETE' : 'DELETE'}</button>
              </div>
            </div>
          </article>`;
      }).join('')
      : `<div class="mb-empty card">${icon('grid')}<b>NO MAPS YET</b><p>Start from a template or drag model pieces from the toolbox onto the map, then move the points to make it yours. Your maps stay in this private gallery on this device only.</p><button class="btn btn-primary btn-lg" type="button" data-action="mb-new">${icon('play')}BUILD YOUR FIRST MAP</button></div>`;

    this.root.innerHTML = `
      <section class="page page-mapbuilder" aria-label="Map Builder">
        <header class="topbar">
          <button class="btn btn-ghost btn-back" type="button" data-action="mb-back">${icon('chevronLeft')}<span>MENU</span></button>
          <div class="topbar-title"><span class="eyebrow">PRIVATE GALLERY · THIS DEVICE ONLY</span><h1>MAP BUILDER</h1></div>
          <div class="topbar-side"><span class="ctx-chip">${icon('grid')} ${this.tracks.length} PRIVATE MAP${this.tracks.length === 1 ? '' : 'S'}</span></div>
        </header>
        <div class="mb-gallery">
          <div class="mb-gallery-head">
            <div>
              <span class="eyebrow">YOUR CIRCUITS</span>
              <h2>MY PRIVATE MAPS</h2>
              <p>${icon('lock')}Only you can see these maps. They are saved in this browser and are never shared or uploaded.</p>
            </div>
            <button class="btn btn-primary btn-lg" type="button" data-action="mb-new">${icon('flag')}NEW MAP</button>
          </div>
          ${message ? `<div class="mb-status is-ok">${icon('check')}${escapeHtml(message)}</div>` : ''}
          <div class="mb-grid">${cards}</div>
        </div>
      </section>`;
    this.reattach();
  }

  private previewSvg(t: CustomTrack): string {
    return circuitSvg(t);
  }

  // ───────────────────────────── Editor ─────────────────────────────

  private templateState(templateId: string): EditorState {
    const tpl = MAP_TEMPLATES.find((m) => m.id === templateId) ?? MAP_TEMPLATES[0];
    return {
      id: null,
      createdAt: null,
      name: `${tpl.label} circuit`,
      coords: tpl.coords.map(([x, y]) => [x, y] as [number, number]),
      halfWidth: 6.5,
      runoff: 3.8,
      runoffStyle: 'mixed',
      laps: 12,
      theme: 'park',
      open: false,
      parts: 0,
    };
  }

  /** Building-game start: one flag point and an open line that grows piece by piece. */
  private modelKitState(): EditorState {
    return {
      id: null,
      createdAt: null,
      name: 'Model circuit',
      coords: [[MAP_MODEL_START[0], MAP_MODEL_START[1]]],
      halfWidth: 6.5,
      runoff: 3.8,
      runoffStyle: 'mixed',
      laps: 12,
      theme: 'park',
      open: true,
      parts: 0,
    };
  }

  private editTrack(track: CustomTrack): EditorState {
    return {
      id: track.id,
      createdAt: track.createdAt,
      name: track.name,
      coords: cleanMapPoints(track.coords),
      halfWidth: track.halfWidth,
      runoff: track.runoff,
      runoffStyle: track.runoffStyle,
      laps: track.laps,
      theme: track.theme,
      open: false,
      parts: 0,
    };
  }

  /** Open a new map on a template (the template picker is shown on the new-map screen). */
  private openNew(): void {
    this.cancelModelDrag();
    this.tracks; // gallery stays as is until save
    this.root.innerHTML = `
      <section class="page page-mapbuilder" aria-label="Map Builder">
        <header class="topbar">
          <button class="btn btn-ghost btn-back" type="button" data-action="mb-gallery">${icon('chevronLeft')}<span>GALLERY</span></button>
          <div class="topbar-title"><span class="eyebrow">NEW PRIVATE MAP</span><h1>PICK A STARTING SHAPE</h1></div>
          <div class="topbar-side"><span class="ctx-chip">${icon('grid')} PC BUILDER</span></div>
        </header>
        <div class="mb-templates">
          <div class="card mb-template-intro">
            <span class="eyebrow">START FROM A TEMPLATE OR A MODEL KIT</span>
            <h2>EVERY CIRCUIT STARTS WITH A SHAPE</h2>
            <p>Start a Model Kit and drag preset track pieces from the toolbox onto the map, like in a building game. You can place as many pieces as you like. Or pick a full shape, then drag its points to make the track yours. The editor checks your track is closed, long enough and does not cross itself before it saves.</p>
          </div>
          <button class="mb-kit-card card" type="button" data-action="mb-model-kit">
            <span class="mb-kit-badge">NEW</span>
            <span class="mb-kit-text">
              <span class="eyebrow">BUILDING-GAME STYLE</span>
              <b>MODEL KIT</b>
              <span class="mb-kit-desc">Start with a flag point. Drag track models from the toolbox onto the map. Every piece joins the end of the track and turns with it. Place pieces until the track meets the start to close the circuit.</span>
            </span>
            <span class="mb-kit-go">${icon('play')}START MODEL KIT</span>
          </button>
          <div class="mb-template-grid">
            ${MAP_TEMPLATES.map((tpl) => {
              const check = validateMap(tpl.coords, 6.5);
              return `<button class="mb-template card" type="button" data-action="mb-template" data-template="${tpl.id}">
                <div class="mb-template-map">${this.previewSvg({ id: 'custom-tpl', name: tpl.label, coords: tpl.coords, halfWidth: 6.5, runoff: 3.8, runoffStyle: 'mixed', laps: 12, theme: 'park', createdAt: 0, updatedAt: 0 })}</div>
                <b>${escapeHtml(tpl.label)}</b>
                <span>${(check.length / 1000).toFixed(2)} km · ${Math.max(4, check.corners)} turns</span>
              </button>`;
            }).join('')}
          </div>
        </div>
      </section>`;
    this.reattach();
  }

  private openEditor(state: EditorState): void {
    this.editing = state;
    this.undoStack = [];
    this.redoStack = [];
    this.selected = -1;
    this.hoverMid = -1;
    this.modelTool = null;
    this.modelRot = 0;
    this.modelFlip = false;
    this.status = '';
    this.statusTone = '';
    this.root.innerHTML = `
      <section class="page page-mapbuilder is-editing" aria-label="Map Builder editor">
        <header class="topbar">
          <button class="btn btn-ghost btn-back" type="button" data-action="mb-gallery">${icon('chevronLeft')}<span>GALLERY</span></button>
          <div class="topbar-title"><span class="eyebrow">${state.id ? 'EDIT PRIVATE MAP' : 'NEW PRIVATE MAP'}</span><h1>MAP BUILDER</h1></div>
          <div class="topbar-side"><span class="ctx-chip">${icon('lock')} SAVED ON THIS DEVICE ONLY</span></div>
        </header>

        <div class="mb-editor-layout">
          <div class="mb-canvas-panel card">
            <div class="mb-canvas-toolbar">
              <button class="btn btn-secondary btn-sm" type="button" data-action="mb-add-mode" title="Click two points or click empty space to add">+ ADD POINT</button>
              <button class="btn btn-ghost btn-sm" type="button" data-action="mb-undo" title="Ctrl+Z">${icon('restart')}UNDO</button>
              <button class="btn btn-ghost btn-sm" type="button" data-action="mb-redo" title="Ctrl+Y">REDO</button>
              <button class="btn btn-ghost btn-sm btn-danger-ghost" type="button" data-action="mb-remove-selected">REMOVE POINT</button>
              <span class="hint">Drag a track from the toolbox onto the map · drag points to reshape · Delete removes</span>
            </div>
            ${this.paletteMarkup()}
            <div class="mb-canvas-wrap">
              <canvas id="mb-canvas" class="mb-canvas" width="${MAP_EDITOR_WIDTH}" height="${MAP_EDITOR_HEIGHT}" aria-label="Map Builder drawing area"></canvas>
            </div>
            <div class="mb-legend" aria-hidden="true">
              <span><i style="background:#f4f5f7"></i>Asphalt</span>
              <span><i class="is-kerb"></i>Kerb</span>
              <span><i class="is-gravel"></i>Gravel trap</span>
              <span><i class="is-runoff"></i>Run-off</span>
              <span><i class="is-barrier"></i>Barrier</span>
              <span><i class="is-aero"></i>Aero zone</span>
              <span><i class="is-grid"></i>Grid</span>
              <span><i class="is-arrow"></i>Race direction</span>
            </div>
            <div class="mb-editor-status" id="mb-editor-status"></div>
          </div>

          <aside class="mb-side">
            <div class="card garage-block">
              <div class="section-head"><div><span class="eyebrow">CIRCUIT</span><h3>DETAILS</h3></div></div>
              <div class="field-grid">
                <label class="field field-wide"><span>Map name</span><input class="field-input" id="mb-name" type="text" maxlength="28" value="${escapeHtml(state.name)}" autocomplete="off" spellcheck="false"></label>
                <label class="field"><span>Theme</span><select class="field-select" id="mb-theme">${MAP_THEMES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')}</select></label>
                <label class="field"><span>Default race laps</span><input class="field-input" id="mb-laps" type="number" min="3" max="80" value="${state.laps}"></label>
                <label class="field field-wide"><span>Run-off style</span><select class="field-select" id="mb-runoff-style">${RUNOFF_STYLES.map((s) => `<option value="${s.id}">${s.label} — ${escapeHtml(s.desc)}</option>`).join('')}</select></label>
                <label class="field field-wide"><span>Track half width <em>· <b id="mb-width-val">${state.halfWidth.toFixed(1)}</b> m each side of the centre line</em></span><input class="mb-range" id="mb-width" type="range" min="4.8" max="9.5" step="0.1" value="${state.halfWidth}"></label>
                <label class="field field-wide"><span>Run-off width <em>· <b id="mb-runoff-val">${state.runoff.toFixed(1)}</b> m of space outside the asphalt</em></span><input class="mb-range" id="mb-runoff" type="range" min="1.4" max="7.5" step="0.1" value="${state.runoff}"></label>
              </div>
            </div>
            <div class="mb-metrics card" id="mb-metrics"></div>
            <div class="mb-side-actions">
              <button class="btn btn-primary btn-lg btn-block" type="button" data-action="mb-save">${icon('check')}SAVE MAP</button>
              <div class="mb-drive-row">
                <button class="btn btn-secondary" type="button" data-action="mb-drive-race">${icon('flag')}RACE IT</button>
                <button class="btn btn-secondary" type="button" data-action="mb-drive-alone">${icon('clock')}DRIVE ALONE</button>
              </div>
              <button class="btn btn-ghost btn-block" type="button" data-action="mb-gallery">CANCEL</button>
            </div>
          </aside>
        </div>
      </section>`;
    this.reattach();
    const sel = <T extends HTMLInputElement | HTMLSelectElement>(id: string): T | null => this.page?.querySelector<T>(`#${id}`) ?? null;
    if (sel('mb-theme')) sel('mb-theme')!.value = state.theme;
    if (sel('mb-runoff-style')) sel('mb-runoff-style')!.value = state.runoffStyle;
    this.canvas = this.page?.querySelector<HTMLCanvasElement>('#mb-canvas') ?? null;
    this.cancelModelDrag();
    this.bindCanvas();
    this.bindToolbox();
    this.refreshEditor();
  }

  // ───────────────────────── Toolbox drag and drop ─────────────────────────

  private bindToolbox(): void {
    this.page?.querySelectorAll<HTMLButtonElement>('#mb-palette .mb-model').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => this.onModelPointerDown(e, btn));
    });
  }

  private onModelPointerDown(e: PointerEvent, btn: HTMLButtonElement): void {
    if (!this.editing || e.button > 0) return;
    if (!this.editing.open) return;
    const id = btn.dataset.model ?? null;
    if (!id) return;
    e.preventDefault();
    this.cancelModelDrag();
    this.modelDrag = { id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, active: false, overCanvas: false };
    window.addEventListener('pointermove', this.onModelDragMove);
    window.addEventListener('pointerup', this.onModelDragEnd);
    window.addEventListener('pointercancel', this.onModelDragEnd);
  }

  private pointerOverCanvas(x: number, y: number): boolean {
    const c = this.canvas;
    if (!c) return false;
    const r = c.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  private onModelDragMove = (e: PointerEvent): void => {
    const d = this.modelDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return;
      d.active = true;
      if (this.modelTool !== d.id) {
        this.modelTool = d.id;
        this.modelRot = 0;
        this.modelFlip = false;
      }
      this.showDragGhost(d.id);
      this.status = '';
      this.refreshEditor();
    }
    e.preventDefault();
    this.moveDragGhost(e.clientX, e.clientY);
    const over = this.pointerOverCanvas(e.clientX, e.clientY);
    if (over !== d.overCanvas) {
      d.overCanvas = over;
      this.canvas?.classList.toggle('is-drop', over);
      this.drawEditor();
    }
  };

  private onModelDragEnd = (e: PointerEvent): void => {
    const d = this.modelDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    window.removeEventListener('pointermove', this.onModelDragMove);
    window.removeEventListener('pointerup', this.onModelDragEnd);
    window.removeEventListener('pointercancel', this.onModelDragEnd);
    this.modelDrag = null;
    this.hideDragGhost();
    this.canvas?.classList.remove('is-drop');
    this.lastModelPointerAt = performance.now();
    if (d.active) {
      if (e.type === 'pointerup' && d.overCanvas) {
        this.status = '';
        this.placeModel();
      } else {
        this.refreshEditor();
      }
      return;
    }
    // A plain click (no drag) selects or clears the model, so click-to-place still works.
    if (!this.editing?.open) return;
    if (this.modelTool === d.id) {
      this.modelTool = null;
      this.modelRot = 0;
      this.modelFlip = false;
    } else {
      this.modelTool = d.id;
      this.modelRot = 0;
      this.modelFlip = false;
    }
    this.status = '';
    this.refreshEditor();
  };

  private showDragGhost(id: string): void {
    const model = MAP_MODELS.find((m) => m.id === id);
    if (!model) return;
    if (!this.dragGhost) {
      this.dragGhost = document.createElement('div');
      this.dragGhost.className = 'mb-drag-ghost';
      this.dragGhost.setAttribute('aria-hidden', 'true');
      document.body.appendChild(this.dragGhost);
    }
    this.dragGhost.innerHTML = `${this.modelSvg(model)}<b>${escapeHtml(model.label)}</b>`;
    this.dragGhost.classList.add('is-on');
  }

  private moveDragGhost(x: number, y: number): void {
    if (!this.dragGhost) return;
    this.dragGhost.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  private hideDragGhost(): void {
    this.dragGhost?.remove();
    this.dragGhost = null;
  }

  private cancelModelDrag(): void {
    window.removeEventListener('pointermove', this.onModelDragMove);
    window.removeEventListener('pointerup', this.onModelDragEnd);
    window.removeEventListener('pointercancel', this.onModelDragEnd);
    this.modelDrag = null;
    this.hideDragGhost();
    this.canvas?.classList.remove('is-drop');
  }

  // ───────────────────────────── Model pieces ─────────────────────────────

  private paletteMarkup(): string {
    const cards = MAP_MODELS.map((m) => `
      <button class="mb-model" type="button" draggable="false" data-action="mb-model" data-model="${m.id}" title="${escapeHtml(m.desc)} · drag it onto the map" aria-pressed="false">
        <span class="mb-model-svg">${this.modelSvg(m)}</span>
        <b>${escapeHtml(m.label)}</b>
      </button>`).join('');
    return `<div class="mb-palette" id="mb-palette">
      <div class="mb-palette-head">
        <div class="mb-palette-title"><span class="eyebrow">TOOLBOX</span><b>DRAG A TRACK TO THE MAP</b></div>
        <div class="mb-palette-tools">
          <button class="mb-tool-btn" type="button" data-action="mb-rot-l" title="Turn left 45 degrees (Q)">&#8630; Q</button>
          <button class="mb-tool-btn" type="button" data-action="mb-rot-r" title="Turn right 45 degrees (E)">&#8631; E</button>
          <button class="mb-tool-btn" type="button" data-action="mb-flip" title="Mirror left and right (F)">&#8646; F</button>
          <button class="mb-tool-btn" type="button" data-action="mb-snap" title="Snap points to a 10 m grid" aria-pressed="false">SNAP 10 m</button>
          <button class="mb-tool-btn" type="button" data-action="mb-reverse" title="Drive the circuit the other way round. The start line stays in place">&#8644; REVERSE</button>
          <button class="mb-tool-btn" type="button" data-action="mb-mirror" title="Flip the circuit left to right">MIRROR</button>
          <button class="mb-tool-btn" type="button" data-action="mb-close-loop" title="Join the end of the track to the start line">CLOSE LOOP</button>
          <button class="mb-tool-btn" type="button" data-action="mb-clear" title="Remove every piece and start again from the flag">CLEAR</button>
          <button class="mb-tool-btn" type="button" data-action="mb-cancel-model" title="Stop placing pieces (Esc)">STOP</button>
          <button class="mb-tool-btn mb-tool-new" type="button" data-action="mb-model-kit" title="Start a new Model Kit">NEW KIT</button>
        </div>
      </div>
      <div class="mb-palette-grid">${cards}</div>
      <div class="mb-palette-hint" id="mb-palette-hint"></div>
    </div>`;
  }

  private modelSvg(model: TrackModel): string {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of model.points) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const w = Math.max(1, maxX - minX), h = Math.max(1, maxY - minY);
    const scale = Math.min(48 / w, 28 / h);
    const ox = (56 - w * scale) / 2 - minX * scale;
    const oy = (36 - h * scale) / 2 - minY * scale;
    const pts = model.points.map(([x, y]) => `${(x * scale + ox).toFixed(1)},${(y * scale + oy).toFixed(1)}`).join(' ');
    const [sx, sy] = model.points[0];
    return `<svg viewBox="0 0 56 36" aria-hidden="true">
      <polyline points="${pts}" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="${pts}" fill="none" stroke="#2b333d" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="${pts}" fill="none" stroke="#eef4fa" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3 2.5"/>
      <circle cx="${(sx * scale + ox).toFixed(1)}" cy="${(sy * scale + oy).toFixed(1)}" r="2.1" fill="#31e0ff"/>
    </svg>`;
  }

  private syncPalette(): void {
    const st = this.editing;
    const pal = this.page?.querySelector<HTMLElement>('#mb-palette');
    if (!st || !pal) return;
    const open = st.open;
    pal.classList.toggle('is-locked', !open);
    pal.querySelectorAll<HTMLButtonElement>('.mb-model').forEach((b) => {
      const on = open && b.dataset.model === this.modelTool;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
      b.disabled = !open;
    });
    pal.querySelectorAll<HTMLButtonElement>('[data-action="mb-rot-l"], [data-action="mb-rot-r"], [data-action="mb-flip"], [data-action="mb-cancel-model"]').forEach((b) => {
      b.disabled = !open || !this.modelTool;
    });
    const snapBtn = pal.querySelector<HTMLButtonElement>('[data-action="mb-snap"]');
    if (snapBtn) {
      snapBtn.disabled = !open;
      snapBtn.classList.toggle('is-on', this.snap);
      snapBtn.setAttribute('aria-pressed', String(this.snap));
    }
    pal.querySelectorAll<HTMLButtonElement>('[data-action="mb-reverse"], [data-action="mb-mirror"]').forEach((b) => {
      b.disabled = st.coords.length < 3;
    });
    const hint = pal.querySelector<HTMLElement>('#mb-palette-hint');
    if (hint) {
      const model = MAP_MODELS.find((m) => m.id === this.modelTool) ?? null;
      if (!open) {
        hint.innerHTML = `${icon('lock')}<span>This circuit is closed. Use UNDO (Ctrl+Z) to remove the last piece, or start a NEW KIT to place pieces.</span>`;
      } else if (model) {
        const turns = ((this.modelRot % 8) + 8) % 8;
        const turnText = turns ? ` · turned ${turns * 45}° right` : '';
        hint.innerHTML = `${icon('play')}<span><b>${escapeHtml(model.label)}</b>${turnText}${this.modelFlip ? ' · mirrored' : ''} is selected. Drag it from the toolbox onto the map, or click the map to place it. Q / E turn · F mirrors · Esc stops.</span>`;
      } else {
        hint.innerHTML = `${icon('grid')}<span>Drag a track model from the toolbox onto the map. It joins the end of your track. Place as many pieces as you like. You can also click a model, then click the map.</span>`;
      }
    }
    this.canvas?.classList.toggle('is-placing', open && !!this.modelTool);
  }

  private rotateModel(delta: number): void {
    if (!this.editing?.open || !this.modelTool) return;
    this.modelRot = (this.modelRot + delta + 8) % 8;
    this.refreshEditor();
  }

  private flipModel(): void {
    if (!this.editing?.open || !this.modelTool) return;
    this.modelFlip = !this.modelFlip;
    this.refreshEditor();
  }

  private cancelModel(): void {
    if (!this.modelTool) return;
    this.modelTool = null;
    this.modelRot = 0;
    this.modelFlip = false;
    this.refreshEditor();
  }

  /** Try to close an open circuit when the end has come back near the start line. */
  private tryAutoClose(): boolean {
    const st = this.editing;
    if (!st || !st.open) return false;
    const n = st.coords.length;
    if (n < 4) return false;
    const first = st.coords[0];
    const last = st.coords[n - 1];
    const gap = Math.hypot(last[0] - first[0], last[1] - first[1]);
    if (openPathLength(st.coords) < MAP_OPEN_CLOSE_MIN || gap > MAP_AUTO_CLOSE_GAP) return false;
    if (gap <= 10) {
      // The piece ended on or just past the start point. Remove the end point and any
      // duplicate points on the start, then close the loop through the last real point.
      st.coords.pop();
      while (st.coords.length > 3) {
        const a = st.coords[0];
        const b = st.coords[st.coords.length - 1];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1) break;
        st.coords.pop();
      }
      this.selected = Math.min(this.selected, st.coords.length - 1);
    }
    st.open = false;
    return true;
  }

  private placeModel(): void {
    const st = this.editing;
    if (!st || !st.open || !this.modelTool) return;
    const model = MAP_MODELS.find((m) => m.id === this.modelTool);
    if (!model) return;
    const placed = placeModelPoints(st.coords, model.id, this.modelRot, this.modelFlip);
    if (placed.some(([x, y]) => x < 30 || x > MAP_EDITOR_WIDTH - 30 || y < 30 || y > MAP_EDITOR_HEIGHT - 30)) {
      this.setStatus('That piece goes outside the drawing area. Turn it (Q / E), mirror it (F), or undo the last piece.', 'bad');
      return;
    }
    this.pushUndo();
    st.coords.push(...placed.slice(1));
    st.parts += 1;
    this.selected = st.coords.length - 1;
    const closed = this.tryAutoClose();
    this.status = closed
      ? 'Circuit closed! Check the circuit in the panel, then save it or drive it.'
      : `${model.label} placed. Place another piece, or press Esc to stop.`;
    this.statusTone = 'ok';
    this.refreshEditor();
    this.clearStatusSoon(this.status);
  }

  private bindCanvas(): void {
    const c = this.canvas;
    if (!c) return;
    c.addEventListener('pointerdown', this.onPointerDown);
    c.addEventListener('pointermove', this.onPointerMove);
    c.addEventListener('pointerup', this.onPointerUp);
    c.addEventListener('pointercancel', this.onPointerUp);
    c.addEventListener('pointerleave', () => { this.hoverMid = -1; this.drawEditor(); });
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); this.cancelModel(); });
    window.addEventListener('keydown', this.onKeyDown);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.editing || !this.page?.isConnected) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      this.redo();
      return;
    }
    const key = e.key.toLowerCase();
    if (this.editing.open && this.modelTool) {
      if (key === 'q') { e.preventDefault(); this.rotateModel(-1); return; }
      if (key === 'e') { e.preventDefault(); this.rotateModel(1); return; }
      if (key === 'f') { e.preventDefault(); this.flipModel(); return; }
      if (key === 'escape') { e.preventDefault(); this.cancelModel(); return; }
    }
    const st = this.editing;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (this.selected >= 0) { e.preventDefault(); this.removeSelected(); }
      return;
    }
    const step = e.shiftKey ? 10 : 2;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[e.key];
    if (d && this.selected >= 0 && st.coords[this.selected]) {
      e.preventDefault();
      this.pushUndo();
      const p = st.coords[this.selected];
      st.coords[this.selected] = [Math.max(30, Math.min(MAP_EDITOR_WIDTH - 30, p[0] + d[0])), Math.max(30, Math.min(MAP_EDITOR_HEIGHT - 30, p[1] + d[1]))];
      this.refreshEditor();
    }
  };

  private canvasPoint(e: PointerEvent): [number, number] {
    const c = this.canvas!;
    const rect = c.getBoundingClientRect();
    return [
      ((e.clientX - rect.left) / rect.width) * MAP_EDITOR_WIDTH,
      ((e.clientY - rect.top) / rect.height) * MAP_EDITOR_HEIGHT,
    ];
  }

  private hitPoint(p: [number, number], radius: number): number {
    const st = this.editing;
    if (!st) return -1;
    let best = -1;
    let bestD = radius;
    st.coords.forEach(([x, y], i) => {
      const d = Math.hypot(x - p[0], y - p[1]);
      if (d <= bestD) { bestD = d; best = i; }
    });
    return best;
  }

  private pointGap(i: number, p: [number, number]): number {
    const q = this.editing?.coords[i];
    return q ? Math.hypot(q[0] - p[0], q[1] - p[1]) : Infinity;
  }

  private midGap(edge: number, p: [number, number]): number {
    const st = this.editing;
    if (!st) return Infinity;
    const a = st.coords[edge];
    const b = st.coords[(edge + 1) % st.coords.length];
    return a && b ? Math.hypot((a[0] + b[0]) / 2 - p[0], (a[1] + b[1]) / 2 - p[1]) : Infinity;
  }

  private hitMidpoint(p: [number, number], radius: number): number {
    const st = this.editing;
    if (!st) return -1;
    let best = -1;
    let bestD = radius;
    const edges = st.open ? Math.max(0, st.coords.length - 1) : st.coords.length;
    for (let i = 0; i < edges; i++) {
      const a = st.coords[i];
      const b = st.coords[(i + 1) % st.coords.length];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const d = Math.hypot(mx - p[0], my - p[1]);
      if (d <= bestD) { bestD = d; best = i; }
    }
    return best;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.editing || !this.canvas || e.button > 0) return;
    if (this.editing.open && this.modelTool) {
      this.placeModel();
      e.preventDefault();
      return;
    }
    const p = this.canvasPoint(e);
    const idx = this.hitPoint(p, 20);
    const mid = this.hitMidpoint(p, 15);
    if (mid >= 0 && (idx < 0 || this.midGap(mid, p) < this.pointGap(idx, p))) {
      // The pointer is nearer to the "+" handle than to a point: add a point on the edge.
      this.addPointAfter(mid, p, e.pointerId);
    } else if (idx >= 0) {
      this.pushUndo();
      this.selected = idx;
      this.drag = { kind: 'point', index: idx, pointerId: e.pointerId };
    } else {
      // Click on empty ground: add a point on the nearest edge if close, else append at the end.
      this.addPointSmart(p, e.pointerId);
    }
    this.canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    this.refreshEditor();
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.editing || !this.canvas) return;
    const p = this.canvasPoint(e);
    if (this.drag && this.drag.pointerId === e.pointerId && this.editing.coords[this.drag.index]) {
      const raw: [number, number] = [Math.max(30, Math.min(MAP_EDITOR_WIDTH - 30, p[0])), Math.max(30, Math.min(MAP_EDITOR_HEIGHT - 30, p[1]))];
      this.editing.coords[this.drag.index] = this.snap ? this.snapPoint(raw) : [Math.round(raw[0]), Math.round(raw[1])];
      this.refreshEditor();
      return;
    }
    if (this.editing.open && this.modelTool) {
      if (this.hoverMid !== -1) { this.hoverMid = -1; this.drawEditor(); }
      return;
    }
    const near = this.hitPoint(p, 20);
    const nearMid = this.hitMidpoint(p, 15);
    const mid = nearMid >= 0 && (near < 0 || this.midGap(nearMid, p) < this.pointGap(near, p)) ? nearMid : -1;
    if (mid !== this.hoverMid) {
      this.hoverMid = mid;
      this.drawEditor();
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.drag && this.drag.pointerId === e.pointerId) {
      const movedEnd = this.drag.kind === 'point' && !!this.editing && this.selected === this.editing.coords.length - 1;
      this.drag = null;
      if (movedEnd && this.tryAutoClose()) {
        this.setStatus('Circuit closed! Check the circuit in the panel, then save it or drive it.', 'ok');
        return;
      }
      this.refreshEditor();
    }
  };

  private pushUndo(): void {
    if (!this.editing) return;
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 80) this.undoStack.shift();
    this.redoStack = [];
  }

  private snapshot(): EditorSnapshot {
    const st = this.editing!;
    return {
      coords: st.coords.map(([x, y]) => [x, y] as [number, number]),
      open: st.open,
      parts: st.parts,
    };
  }

  private restore(s: EditorSnapshot): void {
    if (!this.editing) return;
    this.editing.coords = s.coords.map(([x, y]) => [x, y] as [number, number]);
    this.editing.open = s.open;
    this.editing.parts = s.parts;
    this.selected = Math.min(this.selected, s.coords.length - 1);
    this.status = '';
    this.refreshEditor();
  }

  private undo(): void {
    const prev = this.undoStack.pop();
    if (!prev || !this.editing) return;
    this.redoStack.push(this.snapshot());
    this.restore(prev);
  }

  private redo(): void {
    const next = this.redoStack.pop();
    if (!next || !this.editing) return;
    this.undoStack.push(this.snapshot());
    this.restore(next);
  }

  private snapPoint(p: [number, number]): [number, number] {
    const grid = 10;
    const cx = Math.max(30, Math.min(MAP_EDITOR_WIDTH - 30, Math.round(p[0])));
    const cy = Math.max(30, Math.min(MAP_EDITOR_HEIGHT - 30, Math.round(p[1])));
    return [Math.max(30, Math.min(MAP_EDITOR_WIDTH - 30, Math.round(cx / grid) * grid)), Math.max(30, Math.min(MAP_EDITOR_HEIGHT - 30, Math.round(cy / grid) * grid))];
  }

  /** Remove every placed piece and go back to the single start flag. */
  private clearKit(): void {
    const st = this.editing;
    if (!st || !st.open) return;
    if (st.parts === 0 && st.coords.length <= 1) return;
    this.pushUndo();
    const start: [number, number] = st.coords[0] ? [st.coords[0][0], st.coords[0][1]] : [200, 320];
    st.coords = [start];
    st.parts = 0;
    st.open = true;
    this.selected = -1;
    this.modelTool = null;
    this.setStatus('Kit cleared. Drag a track model onto the map to start again.', 'ok');
  }

  /** Join the end of the open track to the start line with one closing segment. */
  private closeLoop(): void {
    const st = this.editing;
    if (!st || !st.open) return;
    const n = st.coords.length;
    if (n < 4) {
      this.setStatus('Place more pieces before you close the loop.', 'bad');
      return;
    }
    const first = st.coords[0];
    const last = st.coords[n - 1];
    const gap = Math.hypot(last[0] - first[0], last[1] - first[1]);
    if (openPathLength(st.coords) + gap < MAP_MIN_LENGTH) {
      this.setStatus('The track is still too short. Place more pieces, then close the loop.', 'bad');
      return;
    }
    if (gap > 320) {
      this.setStatus('The end is too far from the start line. Bring it closer, then press CLOSE LOOP.', 'bad');
      return;
    }
    this.pushUndo();
    if (gap <= 10) {
      st.coords.pop();
      while (st.coords.length > 3) {
        const a = st.coords[0];
        const b = st.coords[st.coords.length - 1];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1) break;
        st.coords.pop();
      }
      this.selected = Math.min(this.selected, st.coords.length - 1);
    }
    st.open = false;
    this.modelTool = null;
    this.setStatus('Circuit closed! Check the circuit in the panel, then save it or drive it.', 'ok');
  }

  /** Drive the circuit the other way round. The start line (or the kit flag) stays in place. */
  private reverseTrack(): void {
    const st = this.editing;
    if (!st || st.coords.length < 3) return;
    this.pushUndo();
    st.coords = reverseMapPoints(st.coords);
    this.selected = -1;
    this.drag = null;
    this.preview = null;
    this.setStatus('Track direction reversed. The start line stays in the same place.', 'ok');
  }

  /** Flip the circuit left to right about the centre of its outline. */
  private mirrorTrack(): void {
    const st = this.editing;
    if (!st || st.coords.length < 3) return;
    this.pushUndo();
    st.coords = mirrorMapPoints(st.coords);
    this.selected = -1;
    this.drag = null;
    this.preview = null;
    this.setStatus('Track mirrored left to right.', 'ok');
  }

  private addPointAfter(after: number, p: [number, number], pointerId: number): void {
    const st = this.editing!;
    this.pushUndo();
    let insertAt = after + 1;
    if (insertAt >= st.coords.length) insertAt = 0;
    // Project the click onto the segment so new points sit on the line.
    const a = st.coords[after];
    const b = st.coords[(after + 1) % st.coords.length];
    const vx = b[0] - a[0], vy = b[1] - a[1];
    const len2 = vx * vx + vy * vy || 1;
    const t = Math.max(0.1, Math.min(0.9, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len2));
    const rawX = a[0] + vx * t;
    const rawY = a[1] + vy * t;
    const [nx, ny] = this.snap ? this.snapPoint([rawX, rawY]) : [Math.round(rawX), Math.round(rawY)];
    st.coords.splice(insertAt, 0, [nx, ny]);
    this.selected = insertAt;
    this.drag = { kind: 'point', index: insertAt, pointerId };
  }

  private addPointSmart(p: [number, number], pointerId: number): void {
    const st = this.editing!;
    // Find the nearest edge to insert on; if far from every edge, append to the end of the list.
    let bestEdge = -1;
    let bestD = Infinity;
    const edges = st.open ? Math.max(0, st.coords.length - 1) : st.coords.length;
    for (let i = 0; i < edges; i++) {
      const a = st.coords[i];
      const b = st.coords[(i + 1) % st.coords.length];
      const vx = b[0] - a[0], vy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / (vx * vx + vy * vy || 1)));
      const d = Math.hypot(p[0] - (a[0] + vx * t), p[1] - (a[1] + vy * t));
      if (d < bestD) { bestD = d; bestEdge = i; }
    }
    const raw: [number, number] = [Math.max(30, Math.min(MAP_EDITOR_WIDTH - 30, p[0])), Math.max(30, Math.min(MAP_EDITOR_HEIGHT - 30, p[1]))];
    const clamped: [number, number] = this.snap ? this.snapPoint(raw) : [Math.round(raw[0]), Math.round(raw[1])];
    if (bestEdge >= 0 && bestD < 55) {
      this.addPointAfter(bestEdge, clamped, pointerId);
    } else {
      this.pushUndo();
      st.coords.push(clamped);
      this.selected = st.coords.length - 1;
      this.drag = { kind: 'point', index: this.selected, pointerId };
    }
  }

  private removeSelected(): void {
    const st = this.editing;
    if (!st || this.selected < 0) return;
    if (st.coords.length <= 4) {
      this.setStatus('A circuit needs at least 4 points.', 'bad');
      return;
    }
    this.pushUndo();
    st.coords.splice(this.selected, 1);
    this.selected = Math.min(this.selected, st.coords.length - 1);
    this.refreshEditor();
  }

  private readEditorInputs(): void {
    const st = this.editing;
    if (!st || !this.page) return;
    const get = <T extends HTMLInputElement | HTMLSelectElement>(id: string): T | null => this.page!.querySelector<T>(`#${id}`);
    const name = get<HTMLInputElement>('mb-name');
    if (name) st.name = name.value.slice(0, 28);
    const theme = get<HTMLSelectElement>('mb-theme');
    if (theme && MAP_THEMES.some((m) => m.id === theme.value)) st.theme = theme.value as CustomTrack['theme'];
    const style = get<HTMLSelectElement>('mb-runoff-style');
    if (style && RUNOFF_STYLES.some((s) => s.id === style.value)) st.runoffStyle = style.value as CustomTrack['runoffStyle'];
    const laps = get<HTMLInputElement>('mb-laps');
    if (laps) st.laps = Math.max(3, Math.min(80, Math.round(Number(laps.value) || 12)));
    const width = get<HTMLInputElement>('mb-width');
    if (width) st.halfWidth = Math.max(4.8, Math.min(9.5, Number(width.value)));
    const runoff = get<HTMLInputElement>('mb-runoff');
    if (runoff) st.runoff = Math.max(1.4, Math.min(7.5, Number(runoff.value)));
  }

  /** Redraw metrics, status and canvas. Does not rebuild the side panel controls. */
  private refreshEditor(redraw = true): void {
    const st = this.editing;
    if (!st || !this.page) return;
    const widthVal = this.page.querySelector<HTMLElement>('#mb-width-val');
    if (widthVal) widthVal.textContent = st.halfWidth.toFixed(1);
    const runoffVal = this.page.querySelector<HTMLElement>('#mb-runoff-val');
    if (runoffVal) runoffVal.textContent = st.runoff.toFixed(1);
    const check = validateMap(st.coords, st.halfWidth);
    const openLen = st.open ? Math.round(openPathLength(st.coords)) : 0;
    let estLap = '—';
    let topSpeed = '—';
    let zones = '—';
    const live = !st.open && check.ok && !this.drag ? this.previewFor(st) : null;
    if (live) {
      estLap = formatLap(live.track.predictLapTime(1));
      let vmax = 0;
      for (let i = 0; i < live.track.N; i++) if (live.track.speedBase[i] > vmax) vmax = live.track.speedBase[i];
      topSpeed = `${Math.round(vmax * 3.6)} km/h`;
      zones = String(live.track.zones.length);
    }
    const metrics = this.page.querySelector<HTMLElement>('#mb-metrics');
    if (metrics) {
      metrics.innerHTML = `
        <span class="eyebrow">CIRCUIT CHECK</span>
        <div class="mb-metric-row">
          <div><span>${st.open ? 'OPEN LENGTH' : 'LENGTH'}</span><b>${st.open ? `${(openLen / 1000).toFixed(3)} km` : check.length ? `${(check.length / 1000).toFixed(3)} km` : '—'}</b></div>
          <div><span>TURNS</span><b>${st.open ? '—' : check.length ? Math.max(4, check.corners) : '—'}</b></div>
          <div><span>POINTS</span><b>${st.coords.length}</b></div>
          <div><span>PARTS</span><b>${st.parts}</b></div>
          <div><span>TRACK WIDTH</span><b>${(st.halfWidth * 2).toFixed(1)} m</b></div>
          <div><span>LAPS</span><b>${st.laps}</b></div>
          <div><span>EST. LAP</span><b>${estLap}</b></div>
          <div><span>TOP SPEED</span><b>${topSpeed}</b></div>
          <div><span>AERO ZONES</span><b>${zones}</b></div>
        </div>`;
    }
    const statusEl = this.page.querySelector<HTMLElement>('#mb-editor-status');
    if (statusEl) {
      if (this.status) {
        statusEl.className = `mb-editor-status is-${this.statusTone || 'ok'}`;
        statusEl.innerHTML = `${icon(this.statusTone === 'bad' ? 'warning' : 'check')}<span>${escapeHtml(this.status)}</span>`;
      } else if (st.open) {
        statusEl.className = 'mb-editor-status is-open';
        statusEl.innerHTML = `${icon('grid')}<span>Circuit is open (${openLen} m). Drag a track model from the toolbox onto the map. When the end comes back near the start line, the circuit closes by itself.</span>`;
      } else if (check.ok) {
        statusEl.className = 'mb-editor-status is-ok';
        statusEl.innerHTML = `${icon('check')}<span>Track looks good. Save it to your private gallery, or race it now.</span>`;
      } else {
        statusEl.className = 'mb-editor-status is-bad';
        statusEl.innerHTML = `${icon('warning')}<span>${escapeHtml(check.error)}</span>`;
      }
    }
    this.syncPalette();
    if (redraw) this.drawEditor();
  }

  private clearStatusSoon(text: string): void {
    window.setTimeout(() => {
      if (this.status === text) {
        this.status = '';
        this.refreshEditor();
      }
    }, 3600);
  }

  private setStatus(text: string, tone: 'ok' | 'bad'): void {
    this.status = text;
    this.statusTone = tone;
    this.refreshEditor();
    this.clearStatusSoon(text);
  }

  /** Build (or reuse) the live Track preview for a closed, valid circuit. */
  private previewFor(st: EditorState): { track: Track; paint: CircuitPaint } | null {
    if (st.open) return null;
    const input = {
      name: st.name,
      coords: st.coords,
      halfWidth: st.halfWidth,
      runoff: st.runoff,
      runoffStyle: st.runoffStyle,
      laps: st.laps,
      theme: st.theme,
    };
    const key = previewKey(input);
    if (this.preview && this.preview.key === key) return this.preview;
    try {
      const track = buildPreviewTrack(input);
      this.preview = { key, track, paint: createCircuitPaint(track) };
      return this.preview;
    } catch {
      // A map that the track builder cannot read falls back to the fast draft view.
      this.preview = null;
      return null;
    }
  }

  /** Fast drawing for an open kit or a broken circuit: road strokes plus red fault marks. */
  private drawDraftCircuit(ctx: CanvasRenderingContext2D, st: EditorState, pal: Palette, check: MapCheck): void {
    const pts = st.coords;
    const n = pts.length;
    const trace = (): void => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      if (!st.open) ctx.closePath();
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const gravel = st.theme === 'desert' || st.theme === 'dunes' ? '#c3a26d' : '#b99c6e';
    const runW = (st.halfWidth + st.runoff) * 2;
    // Barrier wall.
    ctx.strokeStyle = 'rgba(240,244,248,0.55)';
    ctx.lineWidth = runW + 2.4;
    trace();
    ctx.stroke();
    // Run-off: asphalt apron or gravel.
    ctx.strokeStyle = st.runoffStyle === 'asphalt' ? pal.runoff : gravel;
    ctx.lineWidth = runW;
    trace();
    ctx.stroke();
    // Asphalt.
    ctx.strokeStyle = pal.asphalt;
    ctx.lineWidth = st.halfWidth * 2;
    trace();
    ctx.stroke();
    // White edge lines.
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = Math.max(1.4, st.halfWidth * 0.12);
    trace();
    ctx.stroke();
    // Centre dashes.
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([14, 16]);
    trace();
    ctx.stroke();
    ctx.setLineDash([]);
    // Start/finish line on the first point (only when the loop is closed).
    if (!st.open) {
      const [sx, sy] = pts[0];
      const [nx, ny] = pts[1] ?? [sx + 1, sy];
      const ang = Math.atan2(ny - sy, nx - sx);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-3, -st.halfWidth, 6, st.halfWidth * 2);
      ctx.fillStyle = '#11161d';
      for (let row = 0; row < 6; row++) ctx.fillRect(-3, -st.halfWidth + row * (st.halfWidth / 3), 6, st.halfWidth / 6);
      ctx.restore();
    }
    // Broken map: paint the crossing or too-close edges in red so they are easy to fix.
    if (!st.open && !check.ok) {
      const faults = mapFaults(pts, st.halfWidth * 2 + 22);
      const bad = [...new Set([...faults.cross, ...faults.close])];
      if (bad.length) {
        ctx.save();
        ctx.lineCap = 'round';
        for (const i of bad) {
          const a = pts[i];
          const b = pts[(i + 1) % n];
          ctx.strokeStyle = 'rgba(255,45,63,0.35)';
          ctx.lineWidth = runW;
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
          ctx.strokeStyle = '#ff2d3f';
          ctx.lineWidth = st.halfWidth * 2;
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
          ctx.beginPath();
          ctx.arc((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 11, 0, Math.PI * 2);
          ctx.fillStyle = '#ff2d3f';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.lineCap = 'butt';
  }

  private drawEditor(): void {
    const c = this.canvas;
    const st = this.editing;
    if (!c || !st) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const W = MAP_EDITOR_WIDTH, H = MAP_EDITOR_HEIGHT;
    const pal = getPalette(st.theme);
    const check = validateMap(st.coords, st.halfWidth);
    ctx.clearRect(0, 0, W, H);
    // Ground in the theme colours, with mown bands.
    ctx.fillStyle = pal.ground;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = pal.groundAlt;
    ctx.globalAlpha = 0.5;
    for (let y = 0; y < H; y += 100) ctx.fillRect(0, y, W, 50);
    ctx.globalAlpha = 1;
    // 50 m grid.
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let x = 50; x < W; x += 50) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 50; y < H; y += 50) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    // Drawing bounds.
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 30, W - 60, H - 60);
    ctx.setLineDash([]);

    const pts = st.coords;
    const n = pts.length;
    // A closed, valid circuit shows the real layout. An open kit or a broken map uses the fast draft view.
    const live = !st.open && check.ok && !this.drag ? this.previewFor(st) : null;
    if (live) {
      drawCircuitPreview(ctx, live.track, pal, live.paint, live.track.originX, live.track.originY);
    } else if (n >= 2) {
      this.drawDraftCircuit(ctx, st, pal, check);
    }

    // Start flag for a new Model Kit before the first piece is placed.
    if (n === 1) {
      const [fx, fy] = pts[0];
      ctx.beginPath();
      ctx.arc(fx, fy, 21, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(49,224,255,0.16)';
      ctx.fill();
      ctx.strokeStyle = '#31e0ff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#eaf4fb';
      ctx.font = '800 16px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('START', fx, fy + 42);
    }

    // Midpoint "+" handles. Big maps skip them (except the one under the pointer) so the editor stays fast.
    const dense = n > 70;
    const midEdges = st.open ? Math.max(0, n - 1) : n;
    for (let i = 0; i < midEdges; i++) {
      if (dense && this.hoverMid !== i) continue;
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const active = this.hoverMid === i;
      ctx.beginPath();
      ctx.arc(mx, my, active ? 11 : 7, 0, Math.PI * 2);
      ctx.fillStyle = active ? '#ff7a1a' : 'rgba(255,255,255,0.55)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,14,20,0.6)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = active ? '#11161d' : '#11161d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mx - 4, my); ctx.lineTo(mx + 4, my);
      ctx.moveTo(mx, my - 4); ctx.lineTo(mx, my + 4);
      ctx.stroke();
    }

    // Control points. Big maps show small dots, with full handles only for the start, end and selected point.
    pts.forEach(([x, y], i) => {
      const sel = i === this.selected;
      if (dense && !sel && i !== 0 && i !== n - 1) {
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(245,248,252,0.85)';
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.arc(x, y, sel ? 17 : 13, 0, Math.PI * 2);
      ctx.fillStyle = sel ? '#ff7a1a' : i === 0 ? '#31e0ff' : '#f5f8fc';
      ctx.fill();
      ctx.strokeStyle = '#0c1219';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#0c1219';
      ctx.font = '700 15px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), x, y + 1);
    });

    // Ghost of the selected model piece at the end of an open track.
    if (st.open && this.modelTool) {
      const ghost = placeModelPoints(pts, this.modelTool, this.modelRot, this.modelFlip);
      const fits = ghost.every(([x, y]) => x >= 30 && x <= W - 30 && y >= 30 && y <= H - 30);
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      const path = () => {
        ctx.beginPath();
        ghost.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      };
      ctx.strokeStyle = fits ? 'rgba(49,224,255,0.22)' : 'rgba(255,60,80,0.24)';
      ctx.lineWidth = (st.halfWidth + st.runoff) * 2;
      path();
      ctx.stroke();
      ctx.strokeStyle = fits ? 'rgba(49,224,255,0.9)' : 'rgba(255,60,80,0.9)';
      ctx.lineWidth = st.halfWidth * 2 * 0.82;
      path();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([10, 9]);
      path();
      ctx.stroke();
      ctx.setLineDash([]);
      const [ex, ey] = ghost[ghost.length - 1];
      ctx.beginPath();
      ctx.arc(ex, ey, 9, 0, Math.PI * 2);
      ctx.fillStyle = fits ? '#31e0ff' : '#ff3b4e';
      ctx.fill();
      ctx.strokeStyle = '#0c1219';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
  }

  // ───────────────────────────── Saving & actions ─────────────────────────────

  private currentTrackFromEditor(): CustomTrack | null {
    const st = this.editing;
    if (!st) return null;
    this.readEditorInputs();
    if (st.open) {
      this.status = '';
      this.setStatus('Close the circuit first: place pieces until the end meets the start line.', 'bad');
      return null;
    }
    const check = validateMap(st.coords, st.halfWidth);
    if (!check.ok) {
      this.status = '';
      this.setStatus(check.error, 'bad');
      return null;
    }
    const now = Date.now();
    const id = st.id ?? `${CUSTOM_TRACK_PREFIX}${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, '0')}`;
    return normalizeCustomTrack({
      id,
      name: st.name,
      coords: st.coords,
      halfWidth: st.halfWidth,
      runoff: st.runoff,
      runoffStyle: st.runoffStyle,
      laps: st.laps,
      theme: st.theme,
      createdAt: st.createdAt ?? now,
      updatedAt: now,
    });
  }

  private saveEditor(): CustomTrack | null {
    const track = this.currentTrackFromEditor();
    if (!track) return null;
    const existing = this.tracks.findIndex((t) => t.id === track.id);
    if (existing >= 0) this.tracks[existing] = track;
    else this.tracks.unshift(track);
    this.editing!.id = track.id;
    this.editing!.createdAt = track.createdAt;
    const eyebrow = this.page?.querySelector<HTMLElement>('.page-mapbuilder .topbar-title .eyebrow');
    if (eyebrow) eyebrow.textContent = 'EDIT PRIVATE MAP';
    this.cb.onSave(track);
    this.setStatus('Saved to your private gallery. Only you can see and drive this map.', 'ok');
    return track;
  }

  private onClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const actionEl = target.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    const id = actionEl.dataset.id;
    if (action === 'mb-back') { this.cb.onBack(); return; }
    if (action === 'mb-gallery') {
      window.removeEventListener('keydown', this.onKeyDown);
      this.renderGallery();
      return;
    }
    if (action === 'mb-new') { this.openNew(); return; }
    if (action === 'mb-template') {
      const state = this.templateState(actionEl.dataset.template ?? 'club');
      this.pushUndo();
      this.openEditor(state);
      return;
    }
    if (action === 'mb-edit' && id) {
      const t = this.tracks.find((x) => x.id === id);
      if (t) this.openEditor(this.editTrack(t));
      return;
    }
    if (action === 'mb-copy' && id) {
      const t = this.tracks.find((x) => x.id === id);
      if (!t) return;
      this.pushUndo();
      const name = `${t.name.slice(0, 23)} copy`;
      this.openEditor({
        id: null,
        createdAt: null,
        name,
        coords: cleanMapPoints(t.coords),
        halfWidth: t.halfWidth,
        runoff: t.runoff,
        runoffStyle: t.runoffStyle,
        laps: t.laps,
        theme: t.theme,
        open: false,
        parts: 0,
      });
      this.setStatus('This is a copy. Change it, then press SAVE MAP to keep it as a new map.', 'ok');
      return;
    }
    if (action === 'mb-race' || action === 'mb-alone') {
      const t = this.tracks.find((x) => x.id === id);
      if (t) this.cb.onDrive(t, action === 'mb-race' ? 'race' : 'alone');
      return;
    }
    if (action === 'mb-delete' && id) {
      if (this.deleteArmed !== id) {
        this.deleteArmed = id;
        this.renderGallery();
        window.clearTimeout(this.deleteTimer);
        this.deleteTimer = window.setTimeout(() => {
          this.deleteArmed = null;
          if (!this.editing) this.renderGallery();
        }, 3200);
        return;
      }
      this.deleteArmed = null;
      window.clearTimeout(this.deleteTimer);
      this.tracks = this.tracks.filter((t) => t.id !== id);
      this.cb.onDelete(id);
      this.renderGallery(`Map deleted from your private gallery.`);
      return;
    }
    if (action === 'mb-model-kit') {
      this.openEditor(this.modelKitState());
      return;
    }
    if (!this.editing) return;
    if (action === 'mb-model') {
      // Pointer clicks are already handled by the toolbox drag code.
      if (e.detail !== 0 && performance.now() - this.lastModelPointerAt < 1000) return;
      const modelId = actionEl.dataset.model ?? null;
      if (!this.editing.open) {
        this.setStatus('This circuit is closed. Use UNDO to remove pieces, or start a NEW KIT.', 'bad');
        return;
      }
      if (!modelId) return;
      if (this.modelTool === modelId) {
        this.modelTool = null;
      } else {
        this.modelTool = modelId;
        this.modelRot = 0;
        this.modelFlip = false;
      }
      this.status = '';
      this.refreshEditor();
      return;
    }
    if (action === 'mb-rot-l') { this.rotateModel(-1); return; }
    if (action === 'mb-rot-r') { this.rotateModel(1); return; }
    if (action === 'mb-flip') { this.flipModel(); return; }
    if (action === 'mb-cancel-model') { this.cancelModel(); return; }
    if (action === 'mb-undo') { this.undo(); return; }
    if (action === 'mb-redo') { this.redo(); return; }
    if (action === 'mb-snap') {
      this.snap = !this.snap;
      this.setStatus(this.snap ? 'Snap is on. Points move on a 10 m grid.' : 'Snap is off. Points move freely.', 'ok');
      return;
    }
    if (action === 'mb-clear') { this.clearKit(); return; }
    if (action === 'mb-reverse') { this.reverseTrack(); return; }
    if (action === 'mb-mirror') { this.mirrorTrack(); return; }
    if (action === 'mb-close-loop') { this.closeLoop(); return; }
    if (action === 'mb-remove-selected') { this.removeSelected(); return; }
    if (action === 'mb-add-mode') {
      // Append a sensible new point in the middle of an open stretch, then let the player drag it.
      const st = this.editing;
      this.pushUndo();
      let worst = 0, worstI = 0;
      const edgeCount = st.open ? Math.max(1, st.coords.length - 1) : st.coords.length;
      for (let i = 0; i < edgeCount; i++) {
        const a = st.coords[i], b = st.coords[(i + 1) % st.coords.length];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len > worst) { worst = len; worstI = i; }
      }
      const a = st.coords[worstI], b = st.coords[(worstI + 1) % st.coords.length];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      // Offset to the outside of the loop so the new point is clearly visible.
      const cx = st.coords.reduce((s, p) => s + p[0], 0) / st.coords.length;
      const cy = st.coords.reduce((s, p) => s + p[1], 0) / st.coords.length;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      let nx = -dy / len, ny = dx / len;
      if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
      const px = Math.max(30, Math.min(MAP_EDITOR_WIDTH - 30, Math.round(mx + nx * 55)));
      const py = Math.max(30, Math.min(MAP_EDITOR_HEIGHT - 30, Math.round(my + ny * 55)));
      st.coords.splice(worstI + 1, 0, [px, py]);
      this.selected = worstI + 1;
      this.refreshEditor();
      this.setStatus('New point added. Drag it to shape the corner.', 'ok');
      return;
    }
    if (action === 'mb-save') {
      this.saveEditor();
      return;
    }
    if (action === 'mb-drive-race' || action === 'mb-drive-alone') {
      let track = this.tracks.find((t) => t.id === this.editing!.id) ?? null;
      // Always save the current edits before driving.
      track = this.saveEditor();
      if (!track) return;
      window.removeEventListener('keydown', this.onKeyDown);
      this.cb.onDrive(track, action === 'mb-drive-race' ? 'race' : 'alone');
    }
  };

  private onChange = (e: Event): void => {
    const el = e.target as HTMLElement | null;
    if (!el || !this.editing) return;
    if (!el.closest('.mb-side')) return;
    this.readEditorInputs();
    this.status = '';
    this.refreshEditor();
  };
}
