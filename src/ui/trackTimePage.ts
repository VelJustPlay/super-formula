import { DRIVERS } from '../data/teams';
import { TRACKS, formatLapRecord, type TrackDef } from '../data/tracks';
import { customTrackDef, resolveTrackDef, isCustomTrackId } from '../game/customTracks';
import { customTeam, resolveDriver, resolveTeam, rosterDrivers, rosterTeams } from '../game/customization';
import { persistSave, type SaveData } from '../core/storage';
import { escapeHtml, formatLapTime, flagBadge } from '../core/format';
import type { AuthManager } from '../net/auth';
import { fetchTrackTimeLeaderboard, type LeaderboardRow } from '../net/leaderboard';
import { trackSvg } from './trackSvg';
import { icon } from './icons';
import { ASSIST_META } from './setupModel';

export interface TrackTimeCallbacks {
  onBack(): void;
  onStart(trackId: string, driverId: string): void;
  onLogin(): void;
}

/**
 * Track Time: solo free driving on one circuit with a best-lap leaderboard. This is the only page
 * that shows the global Track Time leaderboard.
 */
export class TrackTimePage {
  private trackId: string;
  private driverId: string;
  private rows: LeaderboardRow[] = [];
  private loading = false;
  private error = '';
  private token = 0;
  private page: HTMLElement | null = null;
  private unsub: (() => void) | null = null;

  constructor(
    private root: HTMLElement,
    private save: SaveData,
    private auth: AuthManager,
    private cb: TrackTimeCallbacks,
  ) {
    this.trackId = resolveTrackDef(save.favouriteTrackId, save.customTracks) ? save.favouriteTrackId : TRACKS[0].id;
    this.driverId = resolveDriver(save.favouriteDriverId, save.customCar) ? save.favouriteDriverId : DRIVERS[0].id;
    this.render();
    void this.loadBoard();
    this.unsub = auth.onChange(() => {
      if (this.page?.isConnected) this.render();
    });
  }

  destroy(): void {
    this.unsub?.();
    this.unsub = null;
  }

  private track(): TrackDef {
    return resolveTrackDef(this.trackId, this.save.customTracks) ?? TRACKS[0];
  }

  private async loadBoard(): Promise<void> {
    const token = ++this.token;
    this.loading = true;
    this.error = '';
    if (isCustomTrackId(this.trackId)) {
      // Private maps never go to the public leaderboard.
      this.rows = [];
      this.loading = false;
      if (this.page?.isConnected) this.renderBoard();
      return;
    }
    if (this.page?.isConnected) this.renderBoard();
    try {
      if (!this.auth.state.configured) {
        this.rows = [];
      } else {
        const rows = await fetchTrackTimeLeaderboard(this.trackId, 30, this.auth.state.user?.id ?? null);
        if (token !== this.token) return;
        this.rows = rows;
      }
    } catch (error) {
      if (token !== this.token) return;
      this.rows = [];
      this.error = error instanceof Error ? error.message : 'Could not load the leaderboard.';
    }
    this.loading = false;
    if (this.page?.isConnected) this.renderBoard();
  }

  private boardMarkup(): string {
    const state = this.auth.state;
    const track = this.track();
    let body: string;
    if (track.isCustom) {
      body = `<div class="tt-board-empty">${icon('lock')}<b>PRIVATE MAP · NO PUBLIC LEADERBOARD</b><span>This circuit is in your private gallery. Your best lap and ghost are still saved on this device.</span></div>`;
    } else if (!state.configured) {
      body = `<div class="tt-board-empty">${icon('info')}<b>LEADERBOARD NOT AVAILABLE RIGHT NOW</b><span>The Track Time leaderboard is not available right now. Free driving still works.</span></div>`;
    } else if (this.loading) {
      body = `<div class="tt-board-empty"><b>LOADING TIMES…</b><span>Reading the fastest laps for ${escapeHtml(track.shortName)}.</span></div>`;
    } else if (this.error) {
      body = `<div class="tt-board-empty is-error">${icon('warning')}<b>COULD NOT LOAD THE BOARD</b><span>${escapeHtml(this.error)}</span><button class="btn btn-ghost btn-sm" type="button" data-action="tt-retry">TRY AGAIN</button></div>`;
    } else if (!this.rows.length) {
      body = `<div class="tt-board-empty">${icon('clock')}<b>NO TIMES YET</b><span>Be the first player to set a clean lap at ${escapeHtml(track.shortName)}.</span></div>`;
    } else {
      body = `<div class="tt-board-rows">${this.rows.map((r) => {
        const d = r.driverId ? resolveDriver(r.driverId, this.save.customCar) : undefined;
        const when = r.achievedAt ? new Date(r.achievedAt).toLocaleDateString() : '';
        const assist = r.assists ? (ASSIST_META.find((a) => a.id === r.assists)?.label ?? r.assists) : '';
        return `
          <div class="tt-row${r.isMe ? ' is-me' : ''}${r.rank <= 3 ? ' is-podium' : ''}">
            <span class="tt-rank">${r.rank}</span>
            <span class="tt-user">${escapeHtml(r.username)}${r.isMe ? '<em>YOU</em>' : ''}<small>${d ? `${escapeHtml(d.lastName)}${assist ? ` · assists ${escapeHtml(assist.toLowerCase())}` : ''}` : ''}</small></span>
            <span class="tt-time">${formatLapTime(r.lapTimeMs / 1000)}</span>
            <span class="tt-date">${escapeHtml(when)}</span>
          </div>`;
      }).join('')}</div>`;
    }
    return `
      <div class="tt-board-head">
        <div><span class="eyebrow">GLOBAL · BEST CLEAN LAP</span><h3>${flagBadge(track.flag)} ${escapeHtml(track.shortName)} LEADERBOARD</h3></div>
        <span class="hint">${this.rows.length ? `TOP ${this.rows.length}` : 'TRACK TIME ONLY'}</span>
      </div>
      ${body}`;
  }

  private renderBoard(): void {
    const board = this.page?.querySelector<HTMLElement>('#tt-board');
    if (board) board.innerHTML = this.boardMarkup();
  }

  private template(): string {
    const track = this.track();
    const driver = resolveDriver(this.driverId, this.save.customCar) ?? DRIVERS[0];
    const team = resolveTeam(driver.teamId, this.save.customCar) ?? customTeam(this.save.customCar);
    const state = this.auth.state;
    const best = this.save.bestLaps[track.id];
    const ghost = this.save.trackGhosts[track.id];
    const customTracks = this.save.customTracks ?? [];
    const realOptions = TRACKS.map((t) => `<option value="${t.id}">R${String(t.round).padStart(2, '0')} · ${escapeHtml(t.shortName)} — ${escapeHtml(t.circuitName)}</option>`).join('');
    const customOptions = customTracks.map((t) => `<option value="${t.id}">${escapeHtml(t.name)} — private map</option>`).join('');
    const trackOptions = (customOptions ? `<optgroup label="Your private maps">${customOptions}</optgroup>` : '') + realOptions;
    const allDrivers = rosterDrivers(this.save.customCar, true);
    const driverOptions = rosterTeams(this.save.customCar, true).map((t) => {
      const list = allDrivers.filter((d) => d.teamId === t.id);
      if (!list.length) return '';
      return `<optgroup label="${escapeHtml(t.name)}">${list.map((d) => `<option value="${d.id}">${escapeHtml(d.name)} · #${d.number}${d.id === 'custom' ? ' · YOUR CAR' : ''}</option>`).join('')}</optgroup>`;
    }).join('');
    let accountLine: string;
    if (!state.configured) {
      accountLine = `<span class="tt-account is-guest">${icon('info')}The leaderboard is not available right now.</span>`;
    } else if (state.user) {
      accountLine = `<span class="tt-account is-in">${icon('check')}Posting as <b>${escapeHtml(state.user.username)}</b></span>`;
    } else {
      accountLine = `<span class="tt-account is-guest">${icon('lock')}Log in to post your time. <button class="link-btn" type="button" data-action="tt-login">LOG IN</button></span>`;
    }
    return `
      <section class="page page-tracktime" aria-label="Track Time">
        <header class="topbar">
          <button class="btn btn-ghost btn-back" type="button" data-action="back">${icon('chevronLeft')}<span>MENU</span></button>
          <div class="topbar-title">
            <span class="eyebrow">SINGLE PLAYER · FREE DRIVING · CLEAN LAP COUNTS</span>
            <h1>TRACK TIME</h1>
          </div>
          <div class="topbar-side"><span class="ctx-chip">${icon('clock')} LEADERBOARD MODE</span></div>
        </header>

        <div class="tt-layout">
          <div class="tt-left">
            <div class="tt-hero card" style="--accent:${team.color}">
              <div class="tt-hero-head">
                <div>
                  <span class="eyebrow">${track.isCustom ? 'PRIVATE MAP · ONLY YOU CAN SEE IT' : `ROUND ${String(track.round).padStart(2, '0')} · ${escapeHtml(track.country)}`}</span>
                  <h2>${escapeHtml(track.gpName)}</h2>
                  <p>${escapeHtml(track.circuitName)} · ${(track.length / 1000).toFixed(3)} km · ${track.corners} turns</p>
                </div>
                <span class="tt-hero-lap">${track.isCustom ? 'PRIVATE<small>CUSTOM MAP</small>' : `${escapeHtml(formatLapRecord(track.lapRecord))}<small>LAP RECORD</small>`}</span>
              </div>
              <div class="tt-hero-map">${trackSvg(track.id, 'tt-track-svg', true, customTracks)}</div>
              <div class="tt-hero-foot">
                <span class="best-chip${best ? '' : ' is-empty'}">${icon('clock')} ${best ? `YOUR BEST ${formatLapTime(best.time)}` : 'NO PERSONAL BEST YET'}</span>
                <span class="tt-best-note">${best ? `Set with ${escapeHtml(resolveDriver(best.driverId, this.save.customCar)?.lastName ?? 'a car')}` : 'Laps with a cut are deleted.'}</span>
              </div>
            </div>

            <div class="tt-setup card">
              <div class="section-head">
                <div><span class="eyebrow">YOUR RUN</span><h3>PICK A CAR AND A CIRCUIT</h3></div>
                <span class="hint">Dry track · soft tyres · no lap limit</span>
              </div>
              <div class="tt-fields">
                <label class="field">
                  <span>Circuit</span>
                  <select class="field-select" id="tt-track" aria-label="Circuit">${trackOptions}</select>
                </label>
                <label class="field">
                  <span>Team and driver</span>
                  <select class="field-select" id="tt-driver" aria-label="Driver">${driverOptions}</select>
                </label>
              </div>
              ${customTracks.length ? `<div class="map-picks-wrap">
                <span class="map-picks-label">YOUR PRIVATE MAPS · PICK WITH ONE CLICK</span>
                <div class="map-picks" role="group" aria-label="Your private maps">
                  ${customTracks.map((t) => {
                    const d = customTrackDef(t);
                    const on = this.trackId === t.id;
                    return `<button class="map-pick${on ? ' is-selected' : ''}" type="button" data-action="tt-map-pick" data-id="${t.id}" aria-pressed="${on}"><b>${escapeHtml(t.name)}</b><small>${(d.length / 1000).toFixed(2)} km · ${d.corners} turns</small></button>`;
                  }).join('')}
                </div>
              </div>` : ''}
              <div class="tt-car-line">
                <span class="tt-team-bar" style="background:${team.color}"></span>
                <b>${flagBadge(driver.flag)} ${escapeHtml(driver.name)}</b>
                <span>${escapeHtml(team.shortName)} · #${driver.number}</span>
                <span class="tt-assists">Assists: ${escapeHtml((ASSIST_META.find((a) => a.id === this.save.settings.assists)?.label ?? 'Some').toUpperCase())}</span>
              </div>
              <ul class="tt-rules">
                <li>${icon('flag')}<span><b>Free driving:</b> no lap limit. Drive as many laps as you want on the circuit.</span></li>
                <li>${icon('tire')}<span><b>Soft tyres only.</b> They do not wear out in Track Time. The track is dry: no rain.</span></li>
                <li>${icon('warning')}<span><b>No penalties.</b> No cuts, no lap limits and no track-limit rules. It is just normal driving.</span></li>
                <li>${icon('check')}<span><b>Valid laps only.</b> A lap counts only if the car stays below 400 km/h and the lap time is possible for this circuit.</span></li>
                <li>${icon('trophy')}<span><b>Automatic save.</b> Every clean lap saves at once. Your fastest valid lap goes on the leaderboard as soon as you set it (when you are logged in). Cheated laps (too fast or impossible movement) never save.</span></li>
                <li>${icon('clock')}<span><b>Lap list.</b> Your lap times show on screen and on the result page. Press <b>End run</b> in the pause menu to finish.</span></li>
                <li>${icon('steer')}<span><b>Ghost car.</b> ${ghost ? `A faint ghost car races you every lap at your best clean lap on this device (${formatLapTime(ghost.time)}).` : 'Set a clean lap and a faint ghost car of your best clean lap races you on the next lap. The ghost is saved on this device.'}</span></li>
              </ul>
              ${accountLine}
              <button class="btn btn-primary btn-lg btn-block" type="button" data-action="tt-start">${icon('play')}START DRIVING</button>
            </div>
          </div>

          <div class="tt-right card">
            <div id="tt-board">${this.boardMarkup()}</div>
            <p class="tt-board-note">${icon('info')}<span>The leaderboard is only for Track Time. Race and online race results are not saved here.</span></p>
          </div>
        </div>
      </section>`;
  }

  private render(): void {
    const scrollTop = this.root.scrollTop;
    this.root.innerHTML = this.template();
    this.root.scrollTop = scrollTop;
    this.page = this.root.querySelector<HTMLElement>('.page-tracktime');
    if (!this.page) return;
    const trackSel = this.page.querySelector<HTMLSelectElement>('#tt-track');
    if (trackSel) trackSel.value = this.trackId;
    const driverSel = this.page.querySelector<HTMLSelectElement>('#tt-driver');
    if (driverSel) driverSel.value = this.driverId;
    this.page.addEventListener('click', this.onClick);
    this.page.addEventListener('change', this.onChange);
  }

  private onClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    const actionEl = target?.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'back') { this.cb.onBack(); return; }
    if (action === 'tt-login') { this.cb.onLogin(); return; }
    if (action === 'tt-retry') { void this.loadBoard(); return; }
    if (action === 'tt-map-pick') {
      const id = actionEl.dataset.id ?? '';
      if (id && resolveTrackDef(id, this.save.customTracks)) this.pickTrack(id);
      return;
    }
    if (action === 'tt-start') {
      this.save.favouriteTrackId = this.trackId;
      this.save.favouriteDriverId = this.driverId;
      this.cb.onStart(this.trackId, this.driverId);
    }
  };

  private onChange = (e: Event): void => {
    const el = e.target as HTMLSelectElement | null;
    if (!el || el.tagName !== 'SELECT') return;
    if (el.id === 'tt-track') {
      this.pickTrack(resolveTrackDef(el.value, this.save.customTracks) ? el.value : TRACKS[0].id);
    } else if (el.id === 'tt-driver') {
      this.driverId = resolveDriver(el.value, this.save.customCar) ? el.value : DRIVERS[0].id;
      this.save.favouriteDriverId = this.driverId;
      persistSave(this.save);
      this.render();
    }
  };

  /** Switch to another circuit, keep the page scroll and remember the choice. */
  private pickTrack(id: string): void {
    this.trackId = id;
    this.save.favouriteTrackId = id;
    persistSave(this.save);
    this.rows = [];
    this.render();
    void this.loadBoard();
  }
}
