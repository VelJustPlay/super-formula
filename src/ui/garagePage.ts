import {
  CAR_COLOR_PRESETS,
  CUSTOM_PATTERNS,
  DEFAULT_CUSTOM_CAR,
  customDriver,
  customTeam,
  sanitizeCustomCar,
  type CarCustomization,
  type CustomPattern,
} from '../game/customization';
import { drawCarPreview } from '../game/carArt';
import { icon } from './icons';
import { escapeHtml } from '../core/format';

export interface GarageCallbacks {
  onBack(): void;
  onSave(car: CarCustomization): void;
  onRace(car: CarCustomization): void;
  onTimeTrial(car: CarCustomization): void;
}

const NUMBER_OPTIONS = [1, 3, 4, 5, 7, 8, 9, 10, 11, 12, 14, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27, 28, 30, 31, 33, 35, 41, 42, 43, 44, 47, 50, 55, 63, 66, 77, 81, 88, 99];

/** Garage: build the player's own car identity, livery, helmet, name and number. */
export class GaragePage {
  private page: HTMLElement;
  private car: CarCustomization;

  constructor(root: HTMLElement, saved: CarCustomization | undefined, private cb: GarageCallbacks) {
    this.car = sanitizeCustomCar(saved ?? DEFAULT_CUSTOM_CAR);
    const number = this.car.number;
    const numberOptions = [...new Set([number, ...NUMBER_OPTIONS])].sort((a, b) => a - b)
      .map((n) => `<option value="${n}">#${n}</option>`).join('');
    const patternOptions = CUSTOM_PATTERNS.map((p) => `<option value="${p.id}">${escapeHtml(p.label)}</option>`).join('');
    const presets = CAR_COLOR_PRESETS.map((p, i) => `
      <button class="garage-preset" type="button" data-preset="${i}" title="${escapeHtml(p.name)}" aria-label="${escapeHtml(p.name)}" style="--p:${p.primary};--s:${p.secondary};--a:${p.accent}">
        <i></i><i></i><b></b><span>${escapeHtml(p.name)}</span>
      </button>`).join('');
    root.innerHTML = `
      <section class="page page-garage" aria-label="Garage — customise your car">
        <header class="topbar">
          <button class="btn btn-ghost btn-back" type="button" data-action="back">${icon('chevronLeft')}<span>MENU</span></button>
          <div class="topbar-title">
            <span class="eyebrow">YOUR TEAM · SAVED ON THIS DEVICE</span>
            <h1>GARAGE</h1>
          </div>
          <div class="topbar-side"><span class="ctx-chip">${icon('steer')} CUSTOM CAR</span></div>
        </header>

        <div class="garage-layout">
          <div class="garage-preview card">
            <div class="garage-preview-head">
              <div>
                <span class="eyebrow">LIVE PREVIEW</span>
                <h2 id="garage-preview-name">${escapeHtml(this.car.teamName)}</h2>
                <p id="garage-preview-driver">${escapeHtml(this.car.driverName)} · #${this.car.number} · ${escapeHtml(this.car.code)}</p>
              </div>
              <span class="garage-number-pill" id="garage-preview-num">#${this.car.number}</span>
            </div>
            <div class="garage-stage" id="garage-stage">
              <canvas id="garage-car-preview" class="garage-car-canvas" aria-label="Your custom car from above"></canvas>
            </div>
            <div class="garage-swatches">
              <span><i style="background:${this.car.primary}"></i>MAIN</span>
              <span><i style="background:${this.car.secondary}"></i>SECOND</span>
              <span><i style="background:${this.car.accent}"></i>ACCENT</span>
              <span><i style="background:${this.car.helmet[0]}"></i>HELMET</span>
            </div>
            <div class="garage-actions">
              <button class="btn btn-primary btn-lg" type="button" data-action="garage-race">${icon('play')}RACE MY CAR</button>
              <button class="btn btn-secondary" type="button" data-action="garage-alone">${icon('clock')}DRIVE ALONE</button>
              <button class="btn btn-ghost" type="button" data-action="garage-save">${icon('check')}SAVE CAR</button>
            </div>
            <p class="garage-save-note" id="garage-save-note">${icon('info')}<span>Your car is a private entry. It is saved in this browser only and is never uploaded.</span></p>
            <p class="garage-save-note garage-season-note">${icon('trophy')}<span>To use it in the 2026 Season, pick <b>Your custom team</b> in the season driver list. In a season you can upgrade this car round by round.</span></p>
          </div>

          <div class="garage-form">
            <div class="card garage-block">
              <div class="section-head"><div><span class="eyebrow">IDENTITY</span><h3>DRIVER &amp; TEAM</h3></div></div>
              <div class="field-grid">
                <label class="field"><span>Driver name</span><input class="field-input" id="garage-driver-name" type="text" maxlength="22" value="${escapeHtml(this.car.driverName)}" autocomplete="off" spellcheck="false"></label>
                <label class="field"><span>Team name</span><input class="field-input" id="garage-team-name" type="text" maxlength="22" value="${escapeHtml(this.car.teamName)}" autocomplete="off" spellcheck="false"></label>
                <label class="field"><span>Three-letter code</span><input class="field-input" id="garage-code" type="text" maxlength="3" value="${escapeHtml(this.car.code)}" autocomplete="off" spellcheck="false"></label>
                <label class="field"><span>Race number</span><select class="field-select" id="garage-number">${numberOptions}</select></label>
              </div>
            </div>

            <div class="card garage-block">
              <div class="section-head"><div><span class="eyebrow">LIVERY</span><h3>COLOURS &amp; PATTERN</h3></div><span class="hint">Click a preset or pick your own</span></div>
              <div class="garage-presets">${presets}</div>
              <div class="garage-colors">
                <label class="garage-color"><span>Main</span><input type="color" id="garage-primary" value="${this.car.primary}"></label>
                <label class="garage-color"><span>Second</span><input type="color" id="garage-secondary" value="${this.car.secondary}"></label>
                <label class="garage-color"><span>Accent</span><input type="color" id="garage-accent" value="${this.car.accent}"></label>
              </div>
              <div class="field-grid garage-pattern-row">
                <label class="field"><span>Livery pattern</span><select class="field-select" id="garage-pattern">${patternOptions}</select></label>
              </div>
              <div class="garage-helmet-row">
                <span class="garage-helmet-label">Helmet colours</span>
                <div class="garage-colors">
                  <label class="garage-color"><span>Base</span><input type="color" id="garage-helmet-0" value="${this.car.helmet[0]}"></label>
                  <label class="garage-color"><span>Band</span><input type="color" id="garage-helmet-1" value="${this.car.helmet[1]}"></label>
                  <label class="garage-color"><span>Visor</span><input type="color" id="garage-helmet-2" value="${this.car.helmet[2]}"></label>
                </div>
              </div>
              <div class="garage-identity-row">
                <button class="btn btn-ghost btn-sm" type="button" data-action="garage-mirror-helmet">${icon('restart')}MATCH HELMET TO LIVERY</button>
                <button class="btn btn-ghost btn-sm" type="button" data-action="garage-random">${icon('bolt')}RANDOM STYLE</button>
              </div>
            </div>
          </div>
        </div>
      </section>`;
    this.page = root.querySelector<HTMLElement>('.page-garage')!;
    this.page.addEventListener('click', this.onClick);
    this.page.addEventListener('input', this.onInput);
    this.page.addEventListener('change', this.onInput);
    requestAnimationFrame(() => this.draw());
    window.addEventListener('resize', this.onResize);
  }

  destroy(): void {
    window.removeEventListener('resize', this.onResize);
  }

  private onResize = (): void => this.draw();

  private readForm(): void {
    const q = <T extends HTMLElement>(id: string): T | null => this.page.querySelector<T>(`#${id}`);
    const text = (id: string, fallback: string): string => {
      const el = q<HTMLInputElement>(id);
      return el ? el.value : fallback;
    };
    const hex = (id: string, fallback: string): string => {
      const el = q<HTMLInputElement>(id);
      return el && /^#[0-9a-fA-F]{6}$/.test(el.value) ? el.value : fallback;
    };
    const numberEl = q<HTMLSelectElement>('garage-number');
    const patternEl = q<HTMLSelectElement>('garage-pattern');
    const prev = this.car;
    const next = sanitizeCustomCar({
      driverName: text('garage-driver-name', prev.driverName),
      teamName: text('garage-team-name', prev.teamName),
      code: text('garage-code', prev.code),
      number: numberEl ? Number(numberEl.value) : prev.number,
      primary: hex('garage-primary', prev.primary),
      secondary: hex('garage-secondary', prev.secondary),
      accent: hex('garage-accent', prev.accent),
      pattern: (patternEl?.value as CustomPattern) ?? prev.pattern,
      helmet: [hex('garage-helmet-0', prev.helmet[0]), hex('garage-helmet-1', prev.helmet[1]), hex('garage-helmet-2', prev.helmet[2])],
    });
    this.car = next;
    this.syncText();
    this.draw();
  }

  /** Update the preview text without overwriting a field the player is typing in. */
  private syncText(): void {
    const name = this.page.querySelector<HTMLElement>('#garage-preview-name');
    if (name) name.textContent = this.car.teamName;
    const driver = this.page.querySelector<HTMLElement>('#garage-preview-driver');
    if (driver) driver.textContent = `${this.car.driverName} · #${this.car.number} · ${this.car.code}`;
    const num = this.page.querySelector<HTMLElement>('#garage-preview-num');
    if (num) num.textContent = `#${this.car.number}`;
    const stage = this.page.querySelector<HTMLElement>('#garage-stage');
    if (stage) {
      stage.style.setProperty('--p', this.car.primary);
      stage.style.setProperty('--s', this.car.secondary);
      stage.style.setProperty('--a', this.car.accent);
    }
    const swatches = this.page.querySelectorAll<HTMLElement>('.garage-swatches i');
    const colors = [this.car.primary, this.car.secondary, this.car.accent, this.car.helmet[0]];
    swatches.forEach((el, i) => { if (colors[i]) el.style.background = colors[i]; });
  }

  private draw(): void {
    const canvas = this.page.querySelector<HTMLCanvasElement>('#garage-car-preview');
    if (!canvas) return;
    const car = this.car;
    const team = customTeam(car);
    const driver = customDriver(car);
    drawCarPreview(canvas, team, driver.helmet, driver.number, { angled: true, aero: true, compoundColor: '#F0182B' });
  }

  private paintForm(): void {
    const set = (id: string, value: string): void => {
      const el = this.page.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`);
      if (el) el.value = value;
    };
    set('garage-driver-name', this.car.driverName);
    set('garage-team-name', this.car.teamName);
    set('garage-code', this.car.code);
    set('garage-number', String(this.car.number));
    set('garage-primary', this.car.primary);
    set('garage-secondary', this.car.secondary);
    set('garage-accent', this.car.accent);
    set('garage-pattern', this.car.pattern);
    set('garage-helmet-0', this.car.helmet[0]);
    set('garage-helmet-1', this.car.helmet[1]);
    set('garage-helmet-2', this.car.helmet[2]);
    this.syncText();
    this.draw();
  }

  private saveNote(text: string): void {
    const el = this.page.querySelector<HTMLElement>('#garage-save-note');
    if (el) el.innerHTML = `${icon('check')}<span>${escapeHtml(text)}</span>`;
  }

  private onClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const actionEl = target.closest<HTMLElement>('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      if (action === 'back') { this.cb.onBack(); return; }
      if (action === 'garage-save') { this.cb.onSave(this.car); this.saveNote('Car saved. It is ready for Race, Track Time and the Season.'); return; }
      if (action === 'garage-race') { this.cb.onRace(this.car); return; }
      if (action === 'garage-alone') { this.cb.onTimeTrial(this.car); return; }
      if (action === 'garage-mirror-helmet') {
        this.car = { ...this.car, helmet: [this.car.primary, this.car.secondary, this.car.accent] };
        this.paintForm();
        return;
      }
      if (action === 'garage-random') {
        const preset = CAR_COLOR_PRESETS[Math.floor(Math.random() * CAR_COLOR_PRESETS.length)];
        const pattern = CUSTOM_PATTERNS[Math.floor(Math.random() * CUSTOM_PATTERNS.length)].id;
        const number = NUMBER_OPTIONS[Math.floor(Math.random() * NUMBER_OPTIONS.length)];
        this.car = sanitizeCustomCar({ ...this.car, ...preset, pattern, number, helmet: [preset.primary, preset.secondary, preset.accent] });
        this.paintForm();
        return;
      }
    }
    const preset = target.closest<HTMLElement>('[data-preset]');
    if (preset) {
      const p = CAR_COLOR_PRESETS[Number(preset.dataset.preset)];
      if (p) {
        this.car = { ...this.car, primary: p.primary, secondary: p.secondary, accent: p.accent };
        this.paintForm();
      }
    }
  };

  private onInput = (e: Event): void => {
    const el = e.target as HTMLElement | null;
    if (!el) return;
    if (el.closest('.garage-form')) this.readForm();
  };
}
