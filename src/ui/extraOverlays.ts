import type { TrackDef } from '../data/tracks';
import { DRIVERS, TEAM_MAP } from '../data/teams';
import { resolveDriver, resolveTeam, type CarCustomization } from '../game/customization';
import { formatLapTime, formatClock, escapeHtml, flagBadge } from '../core/format';
import type { LapLogEntry } from '../game/types';
import { icon } from './icons';

export interface TrackTimeResultArgs {
  track: TrackDef;
  driverId: string;
  bestLap: number | null;
  raceTime: number;
  newPersonalBest: boolean;
  /** How many laps the player completed before ending the free drive. */
  lapsCompleted?: number;
  /** Every lap in this run, with clean and rejected laps. */
  lapLog?: LapLogEntry[];
  loggedIn: boolean;
  configured: boolean;
  customCar?: CarCustomization;
}

/** Result of one Track Time run: the best clean lap and every lap time from the run. */
export function trackTimeResultMarkup(a: TrackTimeResultArgs): string {
  const customCar = a.customCar;
  const driver = resolveDriver(a.driverId, customCar) ?? DRIVERS[0];
  const team = resolveTeam(driver.teamId, customCar) ?? TEAM_MAP[driver.teamId];
  const color = team?.color ?? '#ff2d3f';
  const best = a.bestLap != null ? formatLapTime(a.bestLap) : 'NO CLEAN LAP';
  let status: string;
  if (a.track.isCustom) {
    status = `${icon('check')}<span>Private map: your best lap and ghost are saved on this device only. There is no public leaderboard for your own maps.</span>`;
  } else if (!a.configured) {
    status = `${icon('info')}<span>The leaderboard is not available right now. This time is saved only as your personal best on this device.</span>`;
  } else if (!a.loggedIn) {
    status = `${icon('lock')}<span>Log in to post this lap on the Track Time leaderboard.</span><button class="btn btn-ghost btn-sm" type="button" data-action="tt-login">LOG IN</button>`;
  } else if (a.bestLap == null) {
    status = `${icon('info')}<span>No clean lap to post. Every lap was not valid.</span>`;
  } else {
    status = `${icon('clock')}<span>Saving your best lap to the Track Time leaderboard…</span>`;
  }
  const log = a.lapLog ?? [];
  const cleanCount = log.filter((e) => e.valid && e.time != null).length;
  const lapList = log.length ? `
      <div class="tt-res-laps" aria-label="Lap times from this run">
        <h4>LAP TIMES · LAST ${log.length} LAPS OF THE RUN · CLEAN LAPS SAVE AUTOMATICALLY</h4>
        <div class="tt-res-lap-rows">
          ${log.map((e) => {
            if (!e.valid || e.time == null) {
              return `<div class="tt-res-lap is-invalid"><span class="lap-no">LAP ${e.lap}</span><span class="lap-time">NOT COUNTED</span><span class="lap-tag">${escapeHtml(e.note || 'INVALID')}</span></div>`;
            }
            const isBest = a.bestLap != null && Math.abs(e.time - a.bestLap) < 1e-6;
            return `<div class="tt-res-lap${isBest ? ' is-best' : ''}"><span class="lap-no">LAP ${e.lap}</span><span class="lap-time">${formatLapTime(e.time)}</span><span class="lap-tag">${isBest ? 'BEST' : 'CLEAN'}</span></div>`;
          }).join('')}
        </div>
      </div>` : '';
  return `
    <div class="overlay-card results-overlay tt-result-overlay" role="dialog" aria-modal="true" aria-label="Track Time result">
      <header class="overlay-head results-head">
        <div>
          <span class="eyebrow">TRACK TIME · FREE DRIVING · ${a.track.isCustom ? 'PRIVATE MAP' : escapeHtml(a.track.country.toUpperCase())}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)}</h2>
          <p>${escapeHtml(a.track.circuitName)} · Solo time attack</p>
        </div>
        <span class="overlay-round-badge">${icon('clock')}<small>TRACK TIME</small></span>
      </header>
      <div class="tt-res-hero" style="--team:${color}">
        <div class="tt-res-main">
          <span class="eyebrow">${driver ? `${escapeHtml(driver.name)} · ${escapeHtml(team?.shortName ?? '')}` : 'YOUR RUN'}</span>
          <b class="tt-res-time">${best}</b>
          <em>${a.bestLap != null ? (a.newPersonalBest ? 'NEW PERSONAL BEST · VALID LAP' : 'BEST VALID LAP') : 'NO VALID LAP'}</em>
        </div>
        <div class="tt-res-stats">
          <span>Laps driven <b>${log.length || (a.lapsCompleted ?? 0)}</b></span>
          <span>Clean laps <b>${log.length ? cleanCount : (a.bestLap != null ? 1 : 0)}</b></span>
          <span>Tyres <b>Soft · no wear</b></span>
        </div>
      </div>
      ${lapList}
      <p class="tt-submit-status" id="tt-submit-status">${status}</p>
      <div class="overlay-actions results-actions">
        <button class="btn btn-ghost" type="button" data-action="quit-menu">${icon('home')}MAIN MENU</button>
        <button class="btn btn-ghost" type="button" data-action="tracktime-back">${icon('clock')}TRACK TIME &amp; LEADERBOARD</button>
        <button class="btn btn-primary btn-lg" type="button" data-action="tracktime-again">${icon('restart')}DRIVE AGAIN</button>
      </div>
    </div>`;
}

export interface OnlineResultRow {
  rank: number;
  userId: string;
  username: string;
  driverId: string;
  bestLap: number | null;
  finishTime: number | null;
  lapsCompleted: number;
  retired: boolean;
  finished: boolean;
  isMe: boolean;
}

export interface OnlineResultArgs {
  track: TrackDef;
  laps: number;
  rows: OnlineResultRow[];
  myBest: number | null;
  myPosition: number;
}

/** Final order of an online room race, with every player's username. */
function customCarOf(a: unknown): CarCustomization | undefined {
  return (a as { customCar?: CarCustomization }).customCar;
}

export function onlineResultsMarkup(a: OnlineResultArgs): string {
  const winnerTime = a.rows.find((r) => r.finished && !r.retired && r.finishTime != null)?.finishTime ?? null;
  const rows = a.rows.map((r) => {
    const d = resolveDriver(r.driverId, customCarOf(a)) ?? null;
    const team = d ? resolveTeam(d.teamId, customCarOf(a)) : null;
    let result: string;
    if (r.retired) result = 'DNF';
    else if (r.finished && r.finishTime != null) {
      if (winnerTime == null || r.rank === 1) result = formatClock(Math.floor(r.finishTime));
      else result = `+${Math.max(0, r.finishTime - winnerTime).toFixed(2)}s`;
    } else result = `LAP ${Math.min(a.laps, r.lapsCompleted + 1)}/${a.laps}`;
    return `
      <div class="online-res-row${r.isMe ? ' is-me' : ''}${r.rank === 1 ? ' is-winner' : ''}" style="--team:${team?.color ?? '#888'}">
        <span class="or-pos">${r.rank}</span>
        <i class="or-bar"></i>
        <span class="or-name">${escapeHtml(r.username)}${r.isMe ? '<em>YOU</em>' : ''}<small>${d ? `${escapeHtml(d.lastName)} · #${d.number}` : 'Online racer'}</small></span>
        <span class="or-best">${r.bestLap != null ? formatLapTime(r.bestLap) : '—'}</span>
        <span class="or-result">${escapeHtml(result)}</span>
      </div>`;
  }).join('');
  return `
    <div class="overlay-card results-overlay online-res-overlay" role="dialog" aria-modal="true" aria-label="Online race results">
      <header class="overlay-head results-head">
        <div>
          <span class="eyebrow">ONLINE RACE · ${a.laps} LAPS · ${escapeHtml(a.track.country.toUpperCase())}</span>
          <h2>${flagBadge(a.track.flag)} ${escapeHtml(a.track.gpName)}</h2>
          <p>${escapeHtml(a.track.circuitName)} · Room results</p>
        </div>
        <span class="overlay-round-badge">${icon('grid')}<small>ONLINE</small></span>
      </header>
      <div class="online-res-hero">
        <div><span class="eyebrow">YOUR FINISH</span><b>P${a.myPosition}</b><em>of ${a.rows.length} players</em></div>
        <div><span class="eyebrow">YOUR BEST LAP</span><b class="online-res-best">${a.myBest != null ? formatLapTime(a.myBest) : '—'}</b><em>clean laps only</em></div>
      </div>
      <div class="online-res-table">
        <div class="online-res-head"><span>POS</span><span>PLAYER</span><span>BEST LAP</span><span>TIME / STATUS</span></div>
        ${rows}
      </div>
      <p class="tt-board-note">${icon('info')}<span>Online race results are not added to the Track Time leaderboard.</span></p>
      <div class="overlay-actions results-actions">
        <button class="btn btn-ghost" type="button" data-action="quit-menu">${icon('home')}MAIN MENU</button>
        <button class="btn btn-primary btn-lg" type="button" data-action="online-again">${icon('grid')}BACK TO ONLINE RACE</button>
      </div>
    </div>`;
}
