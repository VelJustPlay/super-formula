import { TRACKS, TRACK_MAP, formatLapRecord, type TrackDef } from '../data/tracks';
import { TEAMS, TEAM_MAP, DRIVER_MAP, DRIVERS, teamDrivers } from '../data/teams';
import { TYRES, type Compound } from '../game/tyres';
import { RULES, STRICTNESS_ORDER, type Strictness } from '../game/rules';
import type { Difficulty } from '../core/storage';
import {
  DIFFICULTY_META,
  TYRE_OPTIONS,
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
  getBest(trackId: string): { time: number; compound: Compound; driverId: string } | null;
  championshipRound?: number;
}

export class SetupScreen {
  private page: HTMLElement;
  private state: SetupState;
  private cb: SetupCallbacks;

  constructor(root: HTMLElement, state: SetupState, cb: SetupCallbacks) {
    this.cb = cb;
    this.state = { ...state, trackId: TRACK_MAP[state.trackId] ? state.trackId : TRACKS[0].id, playerDriverId: DRIVER_MAP[state.playerDriverId] ? state.playerDriverId : DRIVERS[0].id };
    const opts = distanceOptions(TRACK_MAP[this.state.trackId], this.state.context);
    if (!opts.some((o) => o.key === this.state.distanceKey)) this.state.distanceKey = 'quarter';
    this.state.startTyre = validTyre(this.state.weather, this.state.startTyre);
    root.innerHTML = this.template();
    this.page = root.querySelector<HTMLElement>('.page-setup')!;
    this.page.addEventListener('click', this.onClick);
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
    return TRACK_MAP[this.state.trackId] ?? TRACKS[0];
  }

  private template(): string {
    const isChamp = this.state.context === 'championship';
    const trackCards = TRACKS.map((t) => `
      <button class="track-card" type="button" data-track="${t.id}" aria-pressed="false" title="Round ${t.round}: ${escapeHtml(t.gpName)}">
        <span class="tc-top"><span class="tc-round">R${String(t.round).padStart(2, '0')}</span><span class="tc-flag">${flagBadge(t.flag)}</span></span>
        <span class="tc-map">${trackSvg(t.id)}</span>
        <span class="tc-name">${escapeHtml(t.shortName)}${t.sprint ? '<i class="tc-badge tc-sprint">S</i>' : ''}${t.night ? '<i class="tc-badge tc-night">N</i>' : ''}</span>
        <span class="tc-sub">${(t.length / 1000).toFixed(3)} km · ${t.corners} turns</span>
      </button>`).join('');
    const teamTabs = TEAMS.map((t) => `
      <button class="team-tab" type="button" data-team="${t.id}" style="--team:${t.color};--team2:${t.color2};--team-text:${t.textOnColor}" title="${escapeHtml(t.name)}">
        <i class="team-stripe"></i><span class="team-code">${t.code}</span><span class="team-tab-name">${escapeHtml(t.shortName)}</span>
      </button>`).join('');
    const strictCards = STRICTNESS_ORDER.map((id) => {
      const r = RULES[id];
      const bars = [1, 2, 3, 4].map((i) => `<i class="${i <= r.bars ? 'is-on' : ''}"></i>`).join('');
      return `
        <button class="strict-card" type="button" data-strictness="${id}" aria-pressed="false">
          <span class="strict-top"><b>${r.label}</b><span class="strict-bars" aria-hidden="true">${bars}</span></span>
          <span class="strict-tag">${escapeHtml(r.tag)}</span>
          <span class="strict-desc">${escapeHtml(r.summary)}</span>
        </button>`;
    }).join('');
    const diffPills = DIFFICULTY_META.map((d) => `
      <button class="pill pill-diff" type="button" data-difficulty="${d.id}" title="${escapeHtml(d.desc)}">
        <b>${d.label}</b><small>${d.sub}</small>
      </button>`).join('');

    return `
    <section class="page page-setup${isChamp ? ' is-championship' : ''}" aria-label="Race setup">
      <header class="topbar">
        <button class="btn btn-ghost btn-back" type="button" data-action="back">${icon('chevronLeft')}<span>BACK</span></button>
        <div class="topbar-title">
          <span class="eyebrow">${isChamp ? `2026 SEASON · ROUND ${String(this.cb.championshipRound ?? 1).padStart(2, '0')} OF 24` : 'RACE SETUP'}</span>
          <h1>${isChamp ? 'GRAND PRIX WEEKEND' : 'BUILD YOUR RACE'}</h1>
        </div>
        <div class="topbar-side">
          <span class="ctx-chip">${isChamp ? `${icon('trophy')} CHAMPIONSHIP ROUND` : `${icon('flag')} SINGLE RACE`}</span>
        </div>
      </header>

      <div class="setup-layout">
        <aside class="setup-left">
          <div class="setup-hero card" id="setup-hero"></div>
          ${isChamp ? '' : `
          <div class="setup-picker card">
            <div class="section-head">
              <div><span class="eyebrow">STEP 01</span><h3>SELECT CIRCUIT</h3></div>
              <span class="hint">24 rounds · 2026 calendar</span>
            </div>
            <div class="track-grid" id="track-grid">${trackCards}</div>
          </div>`}
        </aside>

        <div class="setup-right">
          ${isChamp ? `
          <div class="setup-section card locked-seat">
            <div class="section-head">
              <div><span class="eyebrow">YOUR SEAT</span><h3>CHAMPIONSHIP DRIVER</h3></div>
              <span class="lock-chip">${icon('lock')} LOCKED FOR THE SEASON</span>
            </div>
            <div class="locked-seat-body" id="locked-seat-body"></div>
          </div>` : `
          <div class="setup-section card seat-section">
            <div class="section-head">
              <div><span class="eyebrow">STEP 02</span><h3>YOUR SEAT</h3></div>
              <span class="hint">11 teams · 22 drivers</span>
            </div>
            <div class="team-strip" id="team-strip" role="tablist" aria-label="Teams">${teamTabs}</div>
            <div class="seat-area">
              <div class="driver-options" id="driver-options"></div>
              <div class="car-showcase" id="car-showcase">
                <canvas class="car-preview-canvas" id="setup-car-preview" aria-label="Selected car from above"></canvas>
                <div class="cs-caption">
                  <span class="cs-team" id="cs-team"></span>
                  <b id="cs-driver"></b>
                  <span class="cs-chassis" id="cs-chassis"></span>
                </div>
              </div>
            </div>
          </div>`}

          <div class="setup-section card">
            <div class="section-head">
              <div><span class="eyebrow">STEP ${isChamp ? '02' : '03'}</span><h3>SESSION FORMAT</h3></div>
              <span class="hint" id="format-hint"></span>
            </div>
            <div class="option-label">RACE FORMAT</div>
            <div class="format-row" id="format-row">
              <button class="choice-card" type="button" data-format="quick">
                <span class="cc-ico">${icon('play')}</span>
                <span class="cc-text"><b>QUICK RACE</b><small>Simulated qualifying sets the grid. Straight to the race.</small></span>
                <span class="cc-radio"></span>
              </button>
              <button class="choice-card" type="button" data-format="weekend">
                <span class="cc-ico">${icon('clock')}</span>
                <span class="cc-text"><b>GRAND PRIX WEEKEND</b><small>Live Q1 → Q2 → Q3 qualifying, then race from your grid slot.</small></span>
                <span class="cc-radio"></span>
              </button>
            </div>

            <div class="option-label">RACE DISTANCE</div>
            <div class="pill-row" id="distance-row"></div>

            <div class="option-grid">
              <div>
                <div class="option-label">WEATHER</div>
                <div class="pill-row" id="weather-row">
                  <button class="pill pill-icon" type="button" data-weather="dry">${icon('sun')}<span><b>DRY</b><small>Normal grip</small></span></button>
                  <button class="pill pill-icon" type="button" data-weather="wet">${icon('rain')}<span><b>WET</b><small>Rain · low grip</small></span></button>
                </div>
              </div>
              <div>
                <div class="option-label">STARTING TYRE</div>
                <div class="pill-row" id="start-tyre-row"></div>
              </div>
            </div>
            <div class="format-note" id="format-note"></div>
          </div>

          <div class="setup-section card">
            <div class="section-head">
              <div><span class="eyebrow">STEP ${isChamp ? '03' : '04'}</span><h3>RACE CONTROL</h3></div>
              <span class="hint">FIA strictness · AI pace</span>
            </div>
            <div class="option-label">HOW STRICT IS THE FIA?</div>
            <div class="strict-grid" id="strictness-row">${strictCards}</div>
            <div class="option-label">AI DIFFICULTY</div>
            <div class="pill-row" id="difficulty-row">${diffPills}</div>
          </div>
        </div>
      </div>

      <footer class="setup-summary">
        <div class="summary-text" id="setup-summary-text"></div>
        <div class="summary-actions">
          <button class="btn btn-ghost" type="button" data-action="back">CANCEL</button>
          <button class="btn btn-primary btn-lg" type="button" id="start-session-btn"><span id="start-session-label">START SESSION</span>${icon('chevronRight')}</button>
        </div>
      </footer>
    </section>`;
  }

  private onClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const action = target.closest<HTMLElement>('[data-action="back"]');
    if (action) { this.cb.onBack(); return; }
    if (target.closest('#start-session-btn')) {
      this.cb.onStart({ ...this.state });
      return;
    }
    const trackEl = target.closest<HTMLElement>('[data-track]');
    if (trackEl) {
      this.commit({ trackId: trackEl.dataset.track! });
      return;
    }
    const teamEl = target.closest<HTMLElement>('[data-team]');
    if (teamEl) {
      const teamId = teamEl.dataset.team!;
      const current = DRIVER_MAP[this.state.playerDriverId];
      if (current?.teamId !== teamId) {
        const first = teamDrivers(teamId)[0];
        if (first) this.commit({ playerDriverId: first.id });
      }
      teamEl.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      return;
    }
    const driverEl = target.closest<HTMLElement>('[data-driver]');
    if (driverEl) { this.commit({ playerDriverId: driverEl.dataset.driver! }); return; }
    const formatEl = target.closest<HTMLElement>('[data-format]');
    if (formatEl) { this.commit({ format: formatEl.dataset.format as 'quick' | 'weekend' }); return; }
    const distEl = target.closest<HTMLElement>('[data-distance]');
    if (distEl) { this.commit({ distanceKey: distEl.dataset.distance as DistanceKey }); return; }
    const weatherEl = target.closest<HTMLElement>('[data-weather]');
    if (weatherEl) { this.commit({ weather: weatherEl.dataset.weather as 'dry' | 'wet' }); return; }
    const tyreEl = target.closest<HTMLElement>('[data-start-tyre]');
    if (tyreEl) { this.commit({ startTyre: tyreEl.dataset.startTyre as Compound }); return; }
    const strictEl = target.closest<HTMLElement>('[data-strictness]');
    if (strictEl) { this.commit({ strictness: strictEl.dataset.strictness as Strictness }); return; }
    const diffEl = target.closest<HTMLElement>('[data-difficulty]');
    if (diffEl) { this.commit({ difficulty: diffEl.dataset.difficulty as Difficulty }); return; }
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
    const driver = DRIVER_MAP[this.state.playerDriverId] ?? DRIVERS[0];
    const team = TEAM_MAP[driver.teamId];
    const isChamp = this.state.context === 'championship';
    const best = this.cb.getBest(def.id);
    const laps = lapsForDistance(def, this.state.distanceKey);
    const sprint = isSprintDistance(this.state.distanceKey, this.state.context);
    const mandatory = mandatoryPitFor(this.state.weather, laps, sprint);
    const isWeekend = this.state.format === 'weekend';

    // Hero.
    const hero = this.page.querySelector<HTMLElement>('#setup-hero');
    if (hero) {
      hero.innerHTML = `
        <div class="hero-badges">
          <span class="round-chip">ROUND ${String(def.round).padStart(2, '0')} <small>/ 24</small></span>
          ${def.sprint ? '<span class="tag tag-sprint">SPRINT WEEKEND</span>' : ''}
          ${def.night ? '<span class="tag tag-night">NIGHT RACE</span>' : ''}
          <span class="tag tag-country">${flagBadge(def.flag)} ${escapeHtml(def.country)}</span>
        </div>
        <div class="hero-title">
          <h2>${escapeHtml(def.gpName)}</h2>
          <p>${escapeHtml(def.circuitName)} · ${escapeHtml(def.city)}, ${escapeHtml(def.country)}</p>
        </div>
        <div class="hero-map" style="--accent:${team.color}">
          ${trackSvg(def.id, 'hero-track-svg', true)}
          <span class="hero-map-date">${escapeHtml(def.date)} 2026</span>
          <span class="hero-map-tag">${String(def.round).padStart(2, '0')}</span>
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
          <span class="hero-theme">${def.theme.toUpperCase()} CIRCUIT · ABRASION ${def.abrasion.toFixed(2)}</span>
        </div>`;
    }

    // Track cards.
    this.page.querySelectorAll<HTMLElement>('.track-card').forEach((el) => {
      const sel = el.dataset.track === def.id;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });

    // Team strip + driver cards.
    this.page.querySelectorAll<HTMLElement>('.team-tab').forEach((el) => {
      const sel = el.dataset.team === driver.teamId;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-selected', String(sel));
    });
    const driverOptions = this.page.querySelector<HTMLElement>('#driver-options');
    if (driverOptions) {
      driverOptions.innerHTML = teamDrivers(team.id).map((d) => {
        const sel = d.id === driver.id;
        return `
          <button class="driver-card${sel ? ' is-selected' : ''}" type="button" data-driver="${d.id}" aria-pressed="${sel}" style="--team:${team.color}">
            <span class="dc-helmet" style="background:linear-gradient(135deg, ${d.helmet[0]} 0 45%, ${d.helmet[1]} 45% 72%, ${d.helmet[2]} 72% 100%)"></span>
            <span class="dc-main">
              <span class="dc-name">${escapeHtml(d.name)} ${flagBadge(d.flag)}</span>
              <span class="dc-meta">#${d.number} · ${escapeHtml(d.country)} · ${sel ? 'SELECTED' : 'CLICK TO DRIVE'}</span>
            </span>
            <span class="dc-rating" title="Driver rating">${d.rating}<small>OVR</small></span>
            <span class="dc-num">${d.number}</span>
          </button>`;
      }).join('');
    }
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
    if (csChassis) csChassis.textContent = `${team.chassis} · ${team.powerUnit} power unit · TP ${team.principal}`;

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
          <span class="locked-note">${icon('info')} Your driver and team stay fixed for all 24 rounds. Change them by starting a new season.</span>
        </div>`;
    }

    // Format.
    this.page.querySelectorAll<HTMLElement>('[data-format]').forEach((el) => {
      const sel = el.dataset.format === this.state.format;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });
    const formatHint = this.page.querySelector<HTMLElement>('#format-hint');
    if (formatHint) formatHint.textContent = isWeekend ? 'Q1 · Q2 · Q3 + RACE' : 'NO QUALIFYING SESSION';

    // Distance pills.
    const distRow = this.page.querySelector<HTMLElement>('#distance-row');
    if (distRow) {
      distRow.innerHTML = distanceOptions(def, this.state.context).map((o) => `
        <button class="pill pill-distance${o.key === this.state.distanceKey ? ' is-selected' : ''}" type="button" data-distance="${o.key}" aria-pressed="${o.key === this.state.distanceKey}">
          <b>${o.label}</b><small>${o.sub}</small>
        </button>`).join('');
    }

    // Weather.
    this.page.querySelectorAll<HTMLElement>('[data-weather]').forEach((el) => {
      const sel = el.dataset.weather === this.state.weather;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });

    // Starting tyres.
    const tyreRow = this.page.querySelector<HTMLElement>('#start-tyre-row');
    if (tyreRow) {
      tyreRow.innerHTML = TYRE_OPTIONS[this.state.weather].map((o) => {
        const sel = o.id === this.state.startTyre;
        const info = TYRES[o.id];
        return `
          <button class="pill pill-tyre${sel ? ' is-selected' : ''}" type="button" data-start-tyre="${o.id}" aria-pressed="${sel}" title="${info.name} — ${o.tag}">
            <span class="tyre-letter" style="color:${info.color};border-color:${info.color}">${o.id}</span>
            <span><b>${o.name.toUpperCase()}</b><small>${o.tag}</small></span>
          </button>`;
      }).join('');
    }

    // Strictness + difficulty.
    this.page.querySelectorAll<HTMLElement>('[data-strictness]').forEach((el) => {
      const sel = el.dataset.strictness === this.state.strictness;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });
    this.page.querySelectorAll<HTMLElement>('[data-difficulty]').forEach((el) => {
      const sel = el.dataset.difficulty === this.state.difficulty;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });

    // Notes.
    const note = this.page.querySelector<HTMLElement>('#format-note');
    if (note) {
      const rules = RULES[this.state.strictness];
      const bits: string[] = [];
      if (isWeekend) bits.push('Qualifying: 3 segments (Q1 2:30, Q2 1:55, Q3 1:30). Track limits delete your lap.');
      else bits.push('Quick Race: the grid is set by a simulated qualifying session on this circuit.');
      if (mandatory) bits.push(`Mandatory pit stop: you must use two different dry compounds in ${laps} laps.`);
      else if (sprint) bits.push('Sprint rules: no mandatory pit stop, reduced points (8-7-6-5-4-3-2-1).');
      else if (this.state.weather === 'wet') bits.push('Wet race: no two-compound rule. Intermediates and wets are available.');
      bits.push(`FIA mode “${rules.label}”: ${rules.summary}`);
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
      const fiaChip = `<span class="sum-chip sum-fia">${RULES[this.state.strictness].label.toUpperCase()} FIA</span>`;
      summary.innerHTML = [circuitChip, driverChip, lapsChip, weatherChip, rulesChip, fiaChip].join('');
    }
    const label = this.page.querySelector<HTMLElement>('#start-session-label');
    if (label) {
      label.textContent = isWeekend ? (sprint ? 'START SPRINT' : 'START QUALIFYING') : (sprint ? 'START SPRINT' : isChamp ? 'ENTER ROUND' : 'START RACE');
    }

    if (userAction) this.drawPreviews();
    else requestAnimationFrame(() => this.drawPreviews());
  }

  private drawPreviews(): void {
    const driver = DRIVER_MAP[this.state.playerDriverId] ?? DRIVERS[0];
    const team = TEAM_MAP[driver.teamId];
    const canvases = this.page.querySelectorAll<HTMLCanvasElement>('.car-preview-canvas');
    canvases.forEach((canvas) => {
      const cid = canvas.dataset.previewDriver ?? driver.id;
      const d = DRIVER_MAP[cid] ?? driver;
      const t = TEAM_MAP[d.teamId] ?? team;
      drawCarPreview(canvas, t, d.helmet, d.number, {
        compoundColor: TYRES[validTyre(this.state.weather, this.state.startTyre)].color,
        angled: true,
        aero: true,
        wet: this.state.weather === 'wet',
      });
    });
  }
}
