import { TRACKS, formatLapRecord, type TrackDef } from '../data/tracks';
import { DRIVERS, type Driver, type Team } from '../data/teams';
import { customTrackDef, resolveTrackDef, type CustomTrack } from '../game/customTracks';
import { customTeam, resolveDriver, resolveTeam, rosterDrivers, rosterTeams, type CarCustomization } from '../game/customization';
import { TYRES, type Compound } from '../game/tyres';
import { RULES, STRICTNESS_ORDER, type Strictness } from '../game/rules';
import type { Assists, Incidents, Pace } from '../core/storage';
import {
  ASSIST_META,
  INCIDENT_META,
  PACE_META,
  distanceOptions,
  distanceSummary,
  isSprintDistance,
  lapsForDistance,
  mandatoryPitFor,
  validTyre,
  type DistanceKey,
  type SetupState,
} from './setupModel';
import { trackSvg } from './trackSvg';
import { drawCarPreview } from '../game/carArt';
import { icon } from './icons';
import { escapeHtml, formatLapTime, flagBadge, flagCode } from '../core/format';

export interface SetupCallbacks {
  onBack(): void;
  onStart(state: SetupState): void;
  onChange(state: SetupState): void;
  onMapBuilder?(state: SetupState): void;
  getBest(trackId: string): { time: number; compound: Compound; driverId: string } | null;
  championshipRound?: number;
  customTracks?: CustomTrack[];
  customCar?: CarCustomization;
}

/**
 * Simple race setup: one page, a few select boxes and a two big choices.
 * Circuit and driver are picked from lists instead of dozens of buttons.
 */
export class SetupScreen {
  private page: HTMLElement;
  private state: SetupState;
  private cb: SetupCallbacks;
  private distanceSig = '';

  constructor(root: HTMLElement, state: SetupState, cb: SetupCallbacks) {
    this.cb = cb;
    this.state = {
      ...state,
      trackId: resolveTrackDef(state.trackId, cb.customTracks) ? state.trackId : TRACKS[0].id,
      playerDriverId: resolveDriver(state.playerDriverId, cb.customCar) ? state.playerDriverId : DRIVERS[0].id,
    };
    const opts = distanceOptions(this.track(), this.state.context);
    if (!opts.some((o) => o.key === this.state.distanceKey)) this.state.distanceKey = 'quarter';
    this.state.startTyre = validTyre(this.state.weather, this.state.startTyre);
    root.innerHTML = this.template();
    this.page = root.querySelector<HTMLElement>('.page-setup')!;
    this.page.addEventListener('click', this.onClick);
    this.page.addEventListener('change', this.onChange);
    window.addEventListener('resize', this.onResize);
    this.refresh(false);
  }

  destroy(): void {
    window.removeEventListener('resize', this.onResize);
  }

  private onResize = (): void => {
    this.drawPreviews();
  };

  private track(): TrackDef {
    return resolveTrackDef(this.state.trackId, this.cb.customTracks) ?? TRACKS[0];
  }

  private template(): string {
    const isChamp = this.state.context === 'championship';
    const customTracks = this.cb.customTracks ?? [];
    const realOptions = TRACKS.map((t) => `<option value="${t.id}">R${String(t.round).padStart(2, '0')} · ${escapeHtml(t.shortName)} — ${escapeHtml(t.circuitName)}</option>`).join('');
    const customOptions = customTracks.map((t) => `<option value="${t.id}">${escapeHtml(t.name)} — private map</option>`).join('');
    const trackOptions = (customOptions ? `<optgroup label="Your private maps">${customOptions}</optgroup>` : '') + realOptions;
    const customCar = this.cb.customCar;
    const allDrivers = rosterDrivers(customCar, true);
    const driverOptions = rosterTeams(customCar, true).map((t) => {
      const list = allDrivers.filter((d) => d.teamId === t.id);
      if (!list.length) return '';
      return `<optgroup label="${escapeHtml(t.name)}">${list.map((d) => `<option value="${d.id}">${escapeHtml(d.name)} · #${d.number}${d.id === 'custom' ? ' · YOUR CAR' : ''}</option>`).join('')}</optgroup>`;
    }).join('');
    const strictOptions = STRICTNESS_ORDER.map((id) => `<option value="${id}">${RULES[id].label} — ${escapeHtml(RULES[id].tag)}</option>`).join('');
    const incidentOptions = INCIDENT_META.map((d) => `<option value="${d.id}">${d.label} — ${d.sub}</option>`).join('');
    const pacePills = PACE_META.map((d) => `
      <button class="pill pill-diff" type="button" data-pace="${d.id}" title="${escapeHtml(d.desc)}">
        <b>${d.label}</b><small>${d.sub}</small>
      </button>`).join('');
    const assistPills = ASSIST_META.map((d) => `
      <button class="pill pill-diff" type="button" data-assists="${d.id}" title="${escapeHtml(d.desc)}">
        <b>${d.label}</b><small>${d.sub}</small>
      </button>`).join('');

    return `
    <section class="page page-setup${isChamp ? ' is-championship' : ''}" aria-label="Race setup">
      <header class="topbar">
        <button class="btn btn-ghost btn-back" type="button" data-action="back">${icon('chevronLeft')}<span>BACK</span></button>
        <div class="topbar-title">
          <span class="eyebrow">${isChamp ? `2026 SEASON · ROUND ${String(this.cb.championshipRound ?? 1).padStart(2, '0')} OF 24` : 'RACE SETUP'}</span>
          <h1>${isChamp ? 'GRAND PRIX WEEKEND' : 'YOUR RACE'}</h1>
        </div>
        <div class="topbar-side">
          <span class="ctx-chip">${isChamp ? `${icon('trophy')} CHAMPIONSHIP ROUND` : `${icon('flag')} SINGLE RACE`}</span>
        </div>
      </header>

      <div class="setup-layout">
        <aside class="setup-left">
          ${isChamp ? '' : `
          <div class="setup-section card">
            <div class="section-head">
              <div><span class="eyebrow">CIRCUIT</span><h3>CHOOSE A CIRCUIT</h3></div>
              <span class="hint">${TRACKS.length} real${customTracks.length ? ` + ${customTracks.length} private` : ''}</span>
            </div>
            <label class="field">
              <span>Circuit</span>
              <select class="field-select" id="track-select" aria-label="Circuit">${trackOptions}</select>
            </label>
            ${customTracks.length ? `<div class="map-picks-wrap">
              <span class="map-picks-label">YOUR PRIVATE MAPS · PICK WITH ONE CLICK</span>
              <div class="map-picks" role="group" aria-label="Your private maps">
                ${customTracks.map((t) => {
                  const d = customTrackDef(t);
                  const on = this.state.trackId === t.id;
                  return `<button class="map-pick${on ? ' is-selected' : ''}" type="button" data-map-pick="${t.id}" aria-pressed="${on}"><b>${escapeHtml(t.name)}</b><small>${(d.length / 1000).toFixed(2)} km · ${d.corners} turns</small></button>`;
                }).join('')}
              </div>
            </div>` : ''}
            <div class="setup-circuit-foot">
              <button class="btn btn-secondary btn-sm" type="button" data-action="map-builder">${icon('grid')}MAP BUILDER</button>
              <span class="hint">Make your own private map on a PC</span>
            </div>
          </div>`}
          <div class="setup-hero card" id="setup-hero"></div>
        </aside>

        <div class="setup-right">
          <div class="setup-section card seat-section">
            <div class="section-head">
              <div><span class="eyebrow">YOUR SEAT</span><h3>${isChamp ? 'CHAMPIONSHIP DRIVER' : 'DRIVER'}</h3></div>
              <span class="hint">${isChamp ? 'Locked for the season' : '11 teams · 22 drivers + your car'}</span>
            </div>
            ${isChamp ? `<div class="locked-seat-body" id="locked-seat-body"></div>` : `
            <div class="seat-simple">
              <label class="field">
                <span>Team and driver</span>
                <select class="field-select" id="driver-select" aria-label="Driver">${driverOptions}</select>
              </label>
              <div class="car-showcase" id="car-showcase">
                <canvas class="car-preview-canvas" id="setup-car-preview" aria-label="Selected car from above"></canvas>
                <div class="cs-caption">
                  <span class="cs-team" id="cs-team"></span>
                  <b id="cs-driver"></b>
                  <span class="cs-chassis" id="cs-chassis"></span>
                </div>
              </div>
            </div>`}
          </div>

          <div class="setup-section card">
            <div class="section-head">
              <div><span class="eyebrow">RACE</span><h3>HOW YOU RACE</h3></div>
              <span class="hint" id="format-hint"></span>
            </div>
            <div class="field-grid">
              <div class="field">
                <span>Format</span>
                <div class="seg-picks" id="format-row">
                  <button class="seg-pick" type="button" data-format="quick"><b>Quick race</b><small>Simulated grid, then race</small></button>
                  <button class="seg-pick" type="button" data-format="weekend"><b>GP weekend</b><small>Q1, Q2, Q3, then race</small></button>
                </div>
              </div>
              <label class="field">
                <span>Distance</span>
                <select class="field-select" id="distance-select" aria-label="Race distance"></select>
              </label>
              <div class="field">
                <span>Weather</span>
                <div class="seg-picks seg-two" id="weather-row">
                  <button class="seg-pick" type="button" data-weather="dry">${icon('sun')}<b>Dry</b></button>
                  <button class="seg-pick" type="button" data-weather="wet">${icon('rain')}<b>Wet</b></button>
                </div>
              </div>
              <label class="field">
                <span>FIA rules</span>
                <select class="field-select" id="strict-select" aria-label="FIA strictness">${strictOptions}</select>
              </label>
              <label class="field">
                <span>Race incidents <em>· yellow flags, crashes and DNFs</em></span>
                <select class="field-select" id="incident-select" aria-label="Race incidents">${incidentOptions}</select>
              </label>
            </div>

            <div class="field-pair">
              <div class="field field-diff">
                <span>Driver pace <em>· how fast the other drivers go</em></span>
                <div class="pill-row" id="pace-row">${pacePills}</div>
                <p class="diff-explain" id="pace-explain"></p>
              </div>
              <div class="field field-diff">
                <span>Driving assists <em>· how much the car helps you</em></span>
                <div class="pill-row" id="assists-row">${assistPills}</div>
                <p class="diff-explain" id="assists-explain"></p>
              </div>
            </div>
            <div class="format-note" id="format-note"></div>
          </div>
        </div>
      </div>

      <footer class="setup-summary">
        <div class="summary-text" id="setup-summary-text"></div>
        <div class="summary-actions">
          <button class="btn btn-ghost" type="button" data-action="back">CANCEL</button>
          <button class="btn btn-primary btn-lg" type="button" id="start-session-btn"><span id="start-session-label">START RACE</span>${icon('chevronRight')}</button>
        </div>
      </footer>
    </section>`;
  }

  private onClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('[data-action="back"]')) { this.cb.onBack(); return; }
    if (target.closest('[data-action="map-builder"]')) { this.cb.onMapBuilder?.({ ...this.state }); return; }
    if (target.closest('#start-session-btn')) {
      this.cb.onStart({ ...this.state });
      return;
    }
    const mapPick = target.closest<HTMLElement>('[data-map-pick]');
    if (mapPick) {
      const id = mapPick.dataset.mapPick ?? '';
      if (resolveTrackDef(id, this.cb.customTracks)) this.commit({ trackId: id });
      return;
    }
    const formatEl = target.closest<HTMLElement>('[data-format]');
    if (formatEl) { this.commit({ format: formatEl.dataset.format as 'quick' | 'weekend' }); return; }
    const weatherEl = target.closest<HTMLElement>('[data-weather]');
    if (weatherEl) { this.commit({ weather: weatherEl.dataset.weather as 'dry' | 'wet' }); return; }
    const paceEl = target.closest<HTMLElement>('[data-pace]');
    if (paceEl) { this.commit({ pace: paceEl.dataset.pace as Pace }); return; }
    const assistsEl = target.closest<HTMLElement>('[data-assists]');
    if (assistsEl) { this.commit({ assists: assistsEl.dataset.assists as Assists }); return; }
  };

  private onChange = (e: Event): void => {
    const el = e.target as HTMLSelectElement | null;
    if (!el || el.tagName !== 'SELECT') return;
    if (el.id === 'track-select') this.commit({ trackId: el.value });
    else if (el.id === 'driver-select') this.commit({ playerDriverId: el.value });
    else if (el.id === 'distance-select') this.commit({ distanceKey: el.value as DistanceKey });
    else if (el.id === 'strict-select') this.commit({ strictness: el.value as Strictness });
    else if (el.id === 'incident-select') this.commit({ incidents: el.value as Incidents });
  };

  private commit(patch: Partial<SetupState>): void {
    this.state = { ...this.state, ...patch };
    const opts = distanceOptions(this.track(), this.state.context);
    if (!opts.some((o) => o.key === this.state.distanceKey)) this.state.distanceKey = opts[0].key;
    this.state.startTyre = validTyre(this.state.weather, this.state.startTyre);
    this.refresh(true);
    this.cb.onChange({ ...this.state });
  }

  private refresh(userAction: boolean): void {
    const def = this.track();
    const driver = resolveDriver(this.state.playerDriverId, this.cb.customCar) ?? DRIVERS[0];
    const team = resolveTeam(driver.teamId, this.cb.customCar) ?? customTeam(this.cb.customCar);
    const isChamp = this.state.context === 'championship';
    const isPrivate = !!def.isCustom;
    const best = this.cb.getBest(def.id);
    const laps = lapsForDistance(def, this.state.distanceKey);
    const sprint = isSprintDistance(this.state.distanceKey, this.state.context);
    const mandatory = mandatoryPitFor(this.state.weather, laps, sprint);
    const isWeekend = this.state.format === 'weekend';

    // Selects.
    const trackSel = this.page.querySelector<HTMLSelectElement>('#track-select');
    if (trackSel) trackSel.value = def.id;
    this.page.querySelectorAll<HTMLElement>('[data-map-pick]').forEach((el) => {
      const sel = el.dataset.mapPick === def.id;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });
    const driverSel = this.page.querySelector<HTMLSelectElement>('#driver-select');
    if (driverSel) driverSel.value = driver.id;
    const strictSel = this.page.querySelector<HTMLSelectElement>('#strict-select');
    if (strictSel) strictSel.value = this.state.strictness;
    const incidentSel = this.page.querySelector<HTMLSelectElement>('#incident-select');
    if (incidentSel) incidentSel.value = this.state.incidents;

    // Hero.
    const hero = this.page.querySelector<HTMLElement>('#setup-hero');
    if (hero) {
      hero.innerHTML = `
        <div class="hero-badges">
          ${isPrivate ? '<span class="round-chip">PRIVATE MAP <small>· YOUR GALLERY</small></span>' : `<span class="round-chip">ROUND ${String(def.round).padStart(2, '0')} <small>/ 24</small></span>`}
          ${def.sprint ? '<span class="tag tag-sprint">SPRINT WEEKEND</span>' : ''}
          ${def.night ? '<span class="tag tag-night">NIGHT RACE</span>' : ''}
          <span class="tag tag-country">${flagBadge(def.flag)} ${escapeHtml(isPrivate ? 'Only you can see this map' : def.country)}</span>
        </div>
        <div class="hero-title">
          <h2>${escapeHtml(def.gpName)}</h2>
          <p>${escapeHtml(def.circuitName)} · ${escapeHtml(def.city)}</p>
        </div>
        <div class="hero-map" style="--accent:${team.color}">
          ${trackSvg(def.id, 'hero-track-svg', true, this.cb.customTracks)}
          <span class="hero-map-date">${isPrivate ? 'PRIVATE CIRCUIT' : `${escapeHtml(def.date)} 2026`}</span>
          <span class="hero-map-tag">${isPrivate ? 'MAP' : String(def.round).padStart(2, '0')}</span>
        </div>
        <div class="hero-stats">
          <div><span>LENGTH</span><b>${(def.length / 1000).toFixed(3)}<small> KM</small></b></div>
          <div><span>RACE LAPS</span><b>${def.laps}</b></div>
          <div><span>TURNS</span><b>${def.corners}</b></div>
          <div><span>LAP RECORD</span><b class="stat-record">${escapeHtml(formatLapRecord(def.lapRecord))}</b></div>
        </div>
        <p class="hero-blurb">${escapeHtml(def.blurb)}</p>
        <div class="hero-foot">
          <span class="best-chip${best ? '' : ' is-empty'}">${icon('clock')} ${best ? `YOUR BEST ${formatLapTime(best.time)} · ${TYRES[best.compound].short}` : 'NO PERSONAL BEST YET'}</span>
          <span class="hero-theme">${isPrivate ? 'PRIVATE MAP' : 'REAL CIRCUIT'} · ${(def.length / 1000).toFixed(3)} KM</span>
        </div>`;
    }

    // Driver showcase.
    const showcase = this.page.querySelector<HTMLElement>('#car-showcase');
    if (showcase) {
      showcase.style.setProperty('--team', team.color);
      showcase.style.setProperty('--team2', team.color2);
    }
    const csTeam = this.page.querySelector<HTMLElement>('#cs-team');
    const csDriver = this.page.querySelector<HTMLElement>('#cs-driver');
    const csChassis = this.page.querySelector<HTMLElement>('#cs-chassis');
    if (csTeam) csTeam.textContent = `${team.name} · ${team.base}`;
    if (csDriver) csDriver.textContent = `${flagCode(driver.flag)} · ${driver.name} · #${driver.number}`;
    if (csChassis) csChassis.textContent = `${team.chassis} · ${team.powerUnit} power unit`;

    const locked = this.page.querySelector<HTMLElement>('#locked-seat-body');
    if (locked) {
      locked.innerHTML = `
        <div class="locked-showcase" style="--team:${team.color};--team2:${team.color2}">
          <canvas class="car-preview-canvas" data-preview-driver="${driver.id}" aria-label="Your championship car"></canvas>
        </div>
        <div class="locked-info">
          <span class="locked-team">${escapeHtml(team.name)}</span>
          <b class="locked-name">${flagBadge(driver.flag)} ${escapeHtml(driver.name)}</b>
          <span class="locked-meta">#${driver.number} · ${escapeHtml(team.chassis)} · ${escapeHtml(team.powerUnit)} power unit</span>
          <span class="locked-note">${icon('info')} ${driver.id === 'custom' ? 'Your custom car is locked in for all 24 rounds. You can upgrade it in the season hub between races.' : 'Your driver and team stay fixed for all 24 rounds. Change them by starting a new season.'}</span>
        </div>`;
    }

    // Format.
    this.page.querySelectorAll<HTMLElement>('[data-format]').forEach((el) => {
      const sel = el.dataset.format === this.state.format;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });
    const formatHint = this.page.querySelector<HTMLElement>('#format-hint');
    if (formatHint) formatHint.textContent = isWeekend ? 'Q1 · Q2 · Q3 + RACE' : 'QUICK RACE';

    // Distance select (rebuild only when the choices change).
    const distOpts = distanceOptions(def, this.state.context);
    const distRow = this.page.querySelector<HTMLSelectElement>('#distance-select');
    if (distRow) {
      const sig = distOpts.map((o) => `${o.key}:${o.label}:${o.sub}`).join('|');
      if (sig !== this.distanceSig) {
        this.distanceSig = sig;
        distRow.innerHTML = distOpts.map((o) => `<option value="${o.key}">${o.label} — ${o.sub}</option>`).join('');
      }
      distRow.value = this.state.distanceKey;
    }

    // Weather.
    this.page.querySelectorAll<HTMLElement>('[data-weather]').forEach((el) => {
      const sel = el.dataset.weather === this.state.weather;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });

    // Driver pace and driving assists (two separate sections).
    this.page.querySelectorAll<HTMLElement>('[data-pace]').forEach((el) => {
      const sel = el.dataset.pace === this.state.pace;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });
    const paceExplain = this.page.querySelector<HTMLElement>('#pace-explain');
    if (paceExplain) paceExplain.textContent = PACE_META.find((d) => d.id === this.state.pace)?.desc ?? '';
    const incidentDesc = INCIDENT_META.find((d) => d.id === this.state.incidents)?.desc ?? '';
    this.page.querySelectorAll<HTMLElement>('[data-assists]').forEach((el) => {
      const sel = el.dataset.assists === this.state.assists;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });
    const assistsExplain = this.page.querySelector<HTMLElement>('#assists-explain');
    if (assistsExplain) assistsExplain.textContent = ASSIST_META.find((d) => d.id === this.state.assists)?.desc ?? '';

    // Notes.
    const note = this.page.querySelector<HTMLElement>('#format-note');
    if (note) {
      const rules = RULES[this.state.strictness];
      const bits: string[] = [];
      if (isWeekend) bits.push('Qualifying: Q1, Q2 and Q3. Track limits delete your lap.');
      else bits.push('Quick race: a simulated qualifying session sets the grid.');
      if (mandatory) bits.push(`Mandatory pit stop: use two different dry compounds in ${laps} laps.`);
      else if (sprint) bits.push('Sprint rules: no mandatory pit stop, reduced points.');
      else if (this.state.weather === 'wet') bits.push('Wet race: no two-compound rule. Intermediates and wets are available.');
      bits.push(`FIA rules “${rules.label}”: ${rules.summary}`);
      bits.push(`Race incidents “${INCIDENT_META.find((d) => d.id === this.state.incidents)?.label ?? ''}”: ${incidentDesc}`);
      note.innerHTML = bits.map((b) => `<p>${icon('info')}<span>${escapeHtml(b)}</span></p>`).join('');
    }

    // Summary bar.
    const summary = this.page.querySelector<HTMLElement>('#setup-summary-text');
    if (summary) {
      const driverChip = `<span class="sum-chip sum-driver" style="--team:${team.color}"><i></i>${flagBadge(driver.flag)} ${escapeHtml(driver.name)} · ${escapeHtml(team.shortName)}</span>`;
      const circuitChip = `<span class="sum-chip">${flagBadge(def.flag)} ${escapeHtml(def.gpName)}</span>`;
      const lapsChip = `<span class="sum-chip">${escapeHtml(distanceSummary(this.state.distanceKey, laps, sprint))}</span>`;
      const weatherChip = `<span class="sum-chip">${this.state.weather === 'wet' ? 'WET RACE' : 'DRY RACE'}</span>`;
      const rulesChip = `<span class="sum-chip sum-rules">${mandatory ? 'MANDATORY PIT STOP' : sprint ? 'NO MANDATORY STOP' : this.state.weather === 'wet' ? 'NO TWO-COMPOUND RULE' : 'NO MANDATORY STOP'}</span>`;
      const paceChip = `<span class="sum-chip">PACE ${PACE_META.find((d) => d.id === this.state.pace)?.label.toUpperCase() ?? ''}</span>`;
      const assistChip = `<span class="sum-chip">ASSISTS ${ASSIST_META.find((d) => d.id === this.state.assists)?.label.toUpperCase() ?? ''}</span>`;
      summary.innerHTML = [circuitChip, driverChip, lapsChip, weatherChip, rulesChip, paceChip, assistChip].join('');
    }
    const label = this.page.querySelector<HTMLElement>('#start-session-label');
    if (label) {
      label.textContent = isWeekend ? (sprint ? 'START SPRINT' : 'START QUALIFYING') : (sprint ? 'START SPRINT' : isChamp ? 'ENTER ROUND' : 'START RACE');
    }

    if (userAction) this.drawPreviews();
    else requestAnimationFrame(() => this.drawPreviews());
  }

  private drawPreviews(): void {
    const driver = resolveDriver(this.state.playerDriverId, this.cb.customCar) ?? DRIVERS[0];
    const team = resolveTeam(driver.teamId, this.cb.customCar) ?? customTeam(this.cb.customCar);
    const canvases = this.page.querySelectorAll<HTMLCanvasElement>('.car-preview-canvas');
    canvases.forEach((canvas) => {
      const cid = canvas.dataset.previewDriver ?? driver.id;
      const d: Driver = resolveDriver(cid, this.cb.customCar) ?? driver;
      const t: Team = resolveTeam(d.teamId, this.cb.customCar) ?? team;
      drawCarPreview(canvas, t, d.helmet, d.number, {
        compoundColor: TYRES[validTyre(this.state.weather, this.state.startTyre)].color,
        angled: true,
        aero: true,
        wet: this.state.weather === 'wet',
      });
    });
  }
}
