import type { SaveData } from '../core/storage';
import { TEAM_MAP } from '../data/teams';
import { getTrack } from '../data/tracks';
import { resolveTrackDef } from '../game/customTracks';
import { resolveDriver, resolveTeam, customTeam, isCustomDriverId } from '../game/customization';
import { drawCarPreview } from '../game/carArt';
import { trackSvg } from './trackSvg';
import { icon } from './icons';
import { escapeHtml, flagBadge } from '../core/format';
import { LEGAL_SHORT } from './legal';
import { logoSvg } from './logo';

export function menuMarkup(save: SaveData, account: { username: string | null; configured: boolean } = { username: null, configured: false }): string {
  const driver = resolveDriver(save.favouriteDriverId, save.customCar) ?? resolveDriver('antonelli', save.customCar)!;
  const driverTeam = resolveTeam(driver.teamId, save.customCar) ?? customTeam(save.customCar);
  const isCustom = isCustomDriverId(driver.id);
  const accountLabel = account.username ? escapeHtml(account.username) : 'LOG IN';
  const accountTitle = account.username ? 'Account' : account.configured ? 'Log in or create an account' : 'Not available right now';
  const accountIcon = account.username ? 'check' : 'lock';
  const track = resolveTrackDef(save.favouriteTrackId, save.customTracks) ?? getTrack(save.favouriteTrackId);
  const isPrivateSpot = !!track.isCustom;
  const champ = save.championship;
  const seasonSub = champ
    ? champ.roundIndex >= 24
      ? 'Season complete · view final standings'
      : `Round ${champ.roundIndex + 1} of 24 · ${(resolveDriver(champ.playerDriverId, champ.customCar ?? save.customCar)?.lastName) ?? 'Continue'}`
    : '24 rounds · become world champion';
  return `
  <section class="page page-menu" aria-label="Main menu">
    <header class="menu-top">
      <div class="brand">
        <span class="brand-mark">${logoSvg('brand-logo', 'sfm')}</span>
        <div class="brand-text"><strong>SUPER <b>FORMULA</b></strong><small>TOP-DOWN RACING · 2026 SEASON</small></div>
      </div>
      <div class="menu-utils">
        <button class="account-pill${account.username ? ' is-in' : ''}" id="btn-account" type="button" title="${accountTitle}" aria-label="${accountTitle}">${icon(accountIcon)}<span>${accountLabel}</span></button>
        <button class="icon-pill" id="menu-sound" type="button" title="${save.settings.sound ? 'Mute sound' : 'Enable sound'}" aria-label="Toggle sound">${icon(save.settings.sound ? 'sound' : 'mute')}</button>
        <button class="icon-pill" id="menu-fullscreen" type="button" title="Fullscreen" aria-label="Toggle fullscreen">${icon('fullscreen')}</button>
      </div>
    </header>

    <div class="menu-grid">
      <div class="menu-copy">
        <span class="menu-kicker"><i></i>REAL CIRCUITS · SIMPLE CONTROLS</span>
        <h1 class="menu-title"><span>SUPER</span><span class="accent">FORMULA.</span></h1>
        <p class="menu-lede">A simple top-down racer on 24 real circuits. Drive with WASD on a computer, or the on-screen joystick on a phone or tablet. Your pit wall mechanic talks you through every lap.</p>
        <div class="menu-cta">
          <button class="btn btn-primary btn-hero" id="btn-race" type="button">
            ${icon('play')}
            <span><b>Race</b><small>Pick a circuit, a driver and your pace</small></span>
          </button>
          <button class="btn btn-secondary btn-hero" id="btn-season" type="button">
            ${icon('trophy')}
            <span><b>2026 SEASON</b><small>${escapeHtml(seasonSub)}</small></span>
          </button>
          <div class="menu-cta-split">
            <button class="btn btn-secondary btn-hero" id="btn-tracktime" type="button">
              ${icon('clock')}
              <span><b>TRACK TIME</b><small>Free driving · lap leaderboard</small></span>
            </button>
            <button class="btn btn-secondary btn-hero" id="btn-online" type="button">
              ${icon('grid')}
              <span><b>ONLINE RACE</b><small>Private rooms · race friends</small></span>
            </button>
          </div>
          <div class="menu-cta-split">
            <button class="btn btn-secondary btn-hero btn-garage-entry" id="btn-garage" type="button">
              ${icon('steer')}
              <span><b>GARAGE</b><small>Customise your car · name, colours, helmet</small></span>
            </button>
            <button class="btn btn-secondary btn-hero btn-map-entry" id="btn-mapbuilder" type="button">
              ${icon('lock')}
              <span><b>MAP BUILDER</b><small>Build private maps on a PC · race or drive alone</small></span>
            </button>
          </div>
        </div>
        <div class="menu-mini-actions">
          <button class="btn btn-discord btn-sm" id="btn-discord" type="button" title="Join the Super Formula Discord server" aria-label="Open the Discord server widget">${icon('discord')}JOIN THE DISCORD SERVER</button>
          <button class="btn btn-ghost btn-sm" id="btn-settings" type="button">${icon('settings')}SETTINGS</button>
          <button class="btn btn-ghost btn-sm" id="btn-legal" type="button">${icon('info')}LEGAL &amp; PRIVACY</button>
        </div>
      </div>

      <div class="menu-showcase">
        <div class="showcase-card" id="menu-showcase-card" style="--team:${driverTeam.color};--team2:${driverTeam.color2}">
          <div class="showcase-head">
            <span class="eyebrow">${isCustom ? 'YOUR CUSTOM CAR' : 'YOUR CAR'}</span>
            <span class="showcase-num" id="menu-showcase-num">#${driver.number}</span>
          </div>
          <canvas id="menu-car-preview" class="menu-car-canvas" aria-label="${escapeHtml(driver.name)}'s 2026 car seen from above"></canvas>
          <div class="showcase-foot">
            <div><b id="menu-showcase-driver">${flagBadge(driver.flag)} ${escapeHtml(driver.name)}</b><span id="menu-showcase-team"></span></div>
            <span class="showcase-tag">${isCustom ? 'YOUR TEAM' : '2026 GRID'}</span>
          </div>
        </div>
        <div class="spotlight-card">
          <div class="spotlight-map">${trackSvg(track.id, 'spotlight-svg', true, save.customTracks)}</div>
          <div class="spotlight-info">
            <span class="eyebrow">${isPrivateSpot ? 'PRIVATE MAP · CIRCUIT SPOTLIGHT' : `ROUND ${String(track.round).padStart(2, '0')} · CIRCUIT SPOTLIGHT`}</span>
            <b>${flagBadge(track.flag)} ${escapeHtml(track.gpName)}</b>
            <span>${escapeHtml(track.circuitName)} · ${(track.length / 1000).toFixed(3)} km · ${track.corners} turns</span>
          </div>
          ${isPrivateSpot ? '<span class="spotlight-badge">YOUR MAP</span>' : track.sprint ? '<span class="spotlight-badge">SPRINT</span>' : track.night ? '<span class="spotlight-badge">NIGHT</span>' : ''}
        </div>
      </div>
    </div>

    <footer class="menu-footer">
      <span>${LEGAL_SHORT}</span>
      <span>24 real circuits + your maps · 22 drivers + you · 11 teams + yours</span>
    </footer>
  </section>`;
}

export const DISCORD_WIDGET_URL = 'https://discord.com/widget?id=1587527124405854210&theme=dark';
export const DISCORD_WIDGET_API = 'https://discord.com/api/guilds/1587527124405854210/widget.json';

export interface DiscordWidgetData {
  name?: string;
  instant_invite?: string | null;
  members?: Array<{ id?: string; username?: string; avatar_url?: string | null }>;
  channels?: Array<{ id?: string; name?: string }>;
}

export function discordMarkup(): string {
  return `
    <div class="overlay-card discord-overlay" role="dialog" aria-modal="true" aria-label="Super Formula Discord server">
      <header class="overlay-head">
        <div>
          <span class="eyebrow">COMMUNITY · LIVE SERVER WIDGET</span>
          <h2>${icon('discord')} SUPER FORMULA DISCORD</h2>
          <p>See who is online and the voice channels, then press Join to enter the server. The widget updates live from Discord.</p>
        </div>
        <button class="overlay-close icon-btn" type="button" data-action="close-discord" aria-label="Close Discord widget">${icon('close')}</button>
      </header>
      <div class="discord-body">
        <div class="dw" id="discord-widget" aria-live="polite"><div class="dw-loading">Connecting to Discord…</div></div>
      </div>
    </div>`;
}

/** Fallback used when the live widget data cannot be loaded. */
export function discordFallbackMarkup(): string {
  return `<iframe class="discord-frame" src="${DISCORD_WIDGET_URL}" title="Super Formula Discord server widget" allowtransparency="true" frameborder="0" sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"></iframe>`;
}

function discordAvatar(member: { username?: string; avatar_url?: string | null }): string {
  const url = member.avatar_url && /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//.test(member.avatar_url) ? member.avatar_url : '';
  if (url) return `<img class="dw-avatar" src="${escapeHtml(url)}" alt="" loading="lazy">`;
  const letter = (member.username ?? '?').trim().charAt(0).toUpperCase() || '?';
  return `<span class="dw-avatar" aria-hidden="true">${escapeHtml(letter)}</span>`;
}

/** Draw the Discord server widget in the game style from Discord's widget data. */
export function renderDiscordWidget(root: HTMLElement, data: DiscordWidgetData): void {
  const members = (data.members ?? []).filter((m) => m.username);
  const channels = (data.channels ?? []).filter((c) => c.name);
  const shown = members.slice(0, 12);
  const memberRows = shown.map((m) => `<div class="dw-member">${discordAvatar(m)}<span>${escapeHtml(m.username!)}</span></div>`).join('')
    + (members.length > shown.length ? `<div class="dw-member dw-member-more"><span>+${members.length - shown.length} more</span></div>` : '');
  const channelRows = channels.length
    ? channels.map((c) => {
      const clean = c.name!.replace(/^[^A-Za-z0-9]+/, '').trim() || c.name!;
      return `<div class="dw-channel">${icon('sound')}<span>${escapeHtml(clean)}</span></div>`;
    }).join('')
    : '<div class="dw-empty">No voice channels open right now.</div>';
  const invite = data.instant_invite && /^https:\/\/(discord\.com|discord\.gg)\//.test(data.instant_invite) ? data.instant_invite : '';
  root.innerHTML = `
    <header class="dw-head">
      <span class="dw-logo">${icon('discord')}</span>
      <div class="dw-head-text"><b>SUPER FORMULA</b><small>OFFICIAL DISCORD SERVER</small></div>
      <span class="dw-online"><i></i>${members.length} ONLINE</span>
    </header>
    <div class="dw-body">
      <div class="dw-section">
        <span class="dw-label">VOICE CHANNELS</span>
        <div class="dw-channels">${channelRows}</div>
      </div>
      <div class="dw-section">
        <span class="dw-label">MEMBERS ONLINE</span>
        ${members.length ? `<div class="dw-members">${memberRows}</div>` : '<div class="dw-empty">No members online right now.</div>'}
      </div>
    </div>
    <footer class="dw-foot">
      <small>LIVE FROM DISCORD</small>
      ${invite ? `<a class="btn btn-discord btn-sm dw-join" href="${escapeHtml(invite)}" target="_blank" rel="noopener noreferrer">${icon('discord')}JOIN SERVER</a>` : ''}
    </footer>`;
  root.dataset.state = 'ready';
}

export function drawMenuPreview(canvas: HTMLCanvasElement | null, driverId: string, customCar?: SaveData['customCar']): void {
  if (!canvas) return;
  const driver = resolveDriver(driverId, customCar) ?? resolveDriver('antonelli', customCar) ?? null;
  if (!driver) return;
  const team = resolveTeam(driver.teamId, customCar) ?? TEAM_MAP[driver.teamId] ?? customTeam(customCar);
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
