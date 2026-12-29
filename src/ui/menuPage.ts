import type { SaveData } from '../core/storage';
import { DRIVER_MAP, TEAM_MAP } from '../data/teams';
import { getTrack } from '../data/tracks';
import { drawCarPreview } from '../game/carArt';
import { trackSvg } from './trackSvg';
import { icon } from './icons';
import { escapeHtml, flagBadge } from '../core/format';

export function menuMarkup(save: SaveData): string {
  const driver = DRIVER_MAP[save.favouriteDriverId] ?? DRIVER_MAP.antonelli;
  // The team is derived inside drawMenuPreview; the template only needs its colours via a helper lookup.
  const track = getTrack(save.favouriteTrackId);
  const champ = save.championship;
  const seasonSub = champ
    ? champ.roundIndex >= 24
      ? 'Season complete · view final standings'
      : `Round ${champ.roundIndex + 1} of 24 · ${DRIVER_MAP[champ.playerDriverId]?.lastName ?? 'Continue'}`
    : '24 rounds · become world champion';
  const ticker = [
    'ACTIVE AERO · STRAIGHT MODE + CORNER MODE',
    'OVERTAKE MODE · WITHIN 1.0s AT THE DETECTION LINE',
    '11 TEAMS · 22 DRIVERS · 24 CIRCUITS',
    'Q1 · Q2 · Q3 SHOOTOUT',
    'TWO-COMPOUND RULE · MANDATORY PIT STOP',
    'SELECTABLE FIA STRICTNESS · RELAXED TO ZERO TOLERANCE',
    'PLAY ON PC, TABLET OR PHONE',
  ];
  const tickerHtml = ticker.map((t) => `<span>${t}</span><i></i>`).join('');
  return `
  <section class="page page-menu" aria-label="Main menu">
    <div class="menu-bg" aria-hidden="true">
      <div class="menu-glow g1"></div>
      <div class="menu-glow g2"></div>
      <div class="menu-gridlines"></div>
      <div class="menu-watermark">${trackSvg(track.id, 'watermark-svg', true)}</div>
    </div>

    <header class="menu-top">
      <div class="brand">
        <span class="brand-mark"><i>SF</i></span>
        <div class="brand-text"><strong>SUPER <b>FORMULA</b></strong><small>TOP-DOWN RACING · 2026 SEASON</small></div>
      </div>
      <div class="menu-utils">
        <button class="icon-pill" id="menu-sound" type="button" title="${save.settings.sound ? 'Mute sound' : 'Enable sound'}" aria-label="Toggle sound">${icon(save.settings.sound ? 'sound' : 'mute')}</button>
        <button class="icon-pill" id="menu-fullscreen" type="button" title="Fullscreen" aria-label="Toggle fullscreen">${icon('fullscreen')}</button>
      </div>
    </header>

    <div class="menu-grid">
      <div class="menu-copy">
        <span class="menu-kicker"><i></i>OFFICIAL-STYLE 2026 WORLD CHAMPIONSHIP</span>
        <h1 class="menu-title"><span>OWN EVERY</span><span class="accent">APEX.</span></h1>
        <p class="menu-lede">Sit above the cockpit and race the 2026 season. 11 teams, 22 drivers, 24 real circuits, active aero, Overtake Mode and live FIA race control.</p>
        <div class="menu-cta">
          <button class="btn btn-primary btn-hero" id="btn-race" type="button">
            ${icon('play')}
            <span><b>START A GRAND PRIX</b><small>24 circuits · choose any of the 22 drivers</small></span>
          </button>
          <button class="btn btn-secondary btn-hero" id="btn-season" type="button">
            ${icon('trophy')}
            <span><b>2026 SEASON</b><small>${escapeHtml(seasonSub)}</small></span>
          </button>
        </div>
        <div class="menu-mini-actions">
          <button class="btn btn-ghost btn-sm" id="btn-settings" type="button">${icon('settings')}SETTINGS &amp; CONTROLS</button>
          <button class="btn btn-ghost btn-sm" id="btn-race-calendar" type="button">${icon('calendar')}RACE CALENDAR</button>
        </div>
        <div class="menu-stats">
          <div><b>24</b><span>CIRCUITS</span></div>
          <div><b>11</b><span>TEAMS</span></div>
          <div><b>22</b><span>DRIVERS</span></div>
          <div><b>2026</b><span>REGS</span></div>
        </div>
      </div>

      <div class="menu-showcase">
        <div class="showcase-card" id="menu-showcase-card">
          <div class="showcase-head">
            <span class="eyebrow">YOUR MACHINE</span>
            <span class="showcase-num" id="menu-showcase-num">#${driver.number}</span>
          </div>
          <canvas id="menu-car-preview" class="menu-car-canvas" aria-label="${escapeHtml(driver.name)}'s 2026 car seen from above"></canvas>
          <div class="showcase-foot">
            <div><b id="menu-showcase-driver">${flagBadge(driver.flag)} ${escapeHtml(driver.name)}</b><span id="menu-showcase-team"></span></div>
            <span class="showcase-tag">2026 GRID</span>
          </div>
          <div class="showcase-glow" aria-hidden="true"></div>
        </div>
        <div class="spotlight-card">
          <div class="spotlight-map">${trackSvg(track.id, 'spotlight-svg', true)}</div>
          <div class="spotlight-info">
            <span class="eyebrow">ROUND ${String(track.round).padStart(2, '0')} · CIRCUIT SPOTLIGHT</span>
            <b>${flagBadge(track.flag)} ${escapeHtml(track.gpName)}</b>
            <span>${escapeHtml(track.circuitName)} · ${(track.length / 1000).toFixed(3)} km · ${track.corners} turns</span>
          </div>
          ${track.sprint ? '<span class="spotlight-badge">SPRINT</span>' : track.night ? '<span class="spotlight-badge">NIGHT</span>' : ''}
        </div>
      </div>
    </div>

    <footer class="menu-ticker" aria-hidden="true">
      <div class="ticker-label">${icon('bolt')}2026 REGS</div>
      <div class="ticker-viewport"><div class="ticker-track">${tickerHtml}${tickerHtml}</div></div>
    </footer>
  </section>`;
}

export function drawMenuPreview(canvas: HTMLCanvasElement | null, driverId: string): void {
  if (!canvas) return;
  const driver = DRIVER_MAP[driverId] ?? DRIVER_MAP.antonelli;
  const team = TEAM_MAP[driver.teamId] ?? TEAM_MAP.mercedes;
  const card = canvas.closest<HTMLElement>('.showcase-card');
  if (card && team) {
    card.style.setProperty('--team', team.color);
    card.style.setProperty('--team2', team.color2);
    const teamEl = card.querySelector<HTMLElement>('#menu-showcase-team');
    if (teamEl && team) teamEl.textContent = `${team.name} · ${team.chassis} · ${team.powerUnit} PU`;
    const numEl = card.querySelector<HTMLElement>('#menu-showcase-num');
    if (numEl) numEl.textContent = `#${driver.number}`;
  }
  if (!team) return;
  drawCarPreview(canvas, team, driver.helmet, driver.number, { angled: true, aero: true, compoundColor: '#F0182B' });
}

