import { TRACKS } from '../data/tracks';
import { TEAMS, TEAM_MAP, DRIVERS, DRIVER_MAP, teamDrivers } from '../data/teams';
import { RULES } from '../game/rules';
import {
  computeDriverStandings,
  computeTeamStandings,
  championshipRecap,
} from '../game/championship';
import { pointsForPosition, type SaveData, type ChampionshipState } from '../core/storage';
import { distanceSummary, keyForFraction, lapsForDistance } from './setupModel';
import { trackSvg } from './trackSvg';
import { drawCarPreview } from '../game/carArt';
import { icon } from './icons';
import { escapeHtml, flagBadge } from '../core/format';

export interface SeasonPending {
  driverId: string;
  format: 'quick' | 'weekend';
  distance: number;
  weather: 'dry' | 'wet';
}

export interface SeasonCallbacks {
  onBack(): void;
  onEnterRound(): void;
  onCreateSeason(pending: SeasonPending): void;
  onResetSeason(): void;
  onOpenRaceForTrack(trackId: string): void;
}

const DISTANCE_CHOICES: { value: number; label: string }[] = [
  { value: 0.25, label: '25%' },
  { value: 0.5, label: '50%' },
  { value: 1, label: '100%' },
];

export class SeasonPage {
  private page: HTMLElement;
  private pending: SeasonPending;
  private confirmReset = false;
  private confirmTimer = 0;

  constructor(root: HTMLElement, private save: SaveData, private cb: SeasonCallbacks) {
    this.pending = {
      driverId: DRIVER_MAP[save.favouriteDriverId] ? save.favouriteDriverId : DRIVERS[0].id,
      format: 'weekend',
      distance: 0.25,
      weather: 'dry',
    };
    const champ = save.championship;
    root.innerHTML = `<section class="page page-season${champ ? ' is-hub' : ' is-start'}" aria-label="2026 Season">${champ ? this.hubTemplate(champ) : this.startTemplate()}</section>`;
    this.page = root.querySelector<HTMLElement>('.page-season')!;
    this.page.addEventListener('click', this.onClick);
    if (!champ) this.refreshStart(false);
    requestAnimationFrame(() => this.drawPreviews());
    window.addEventListener('resize', this.onResize);
  }

  destroy(): void {
    window.clearTimeout(this.confirmTimer);
    window.removeEventListener('resize', this.onResize);
  }

  private onResize = (): void => {
    this.drawPreviews();
  };

  private drawPreviews(): void {
    const champ = this.save.championship;
    const driverId = champ ? champ.playerDriverId : this.pending.driverId;
    const driver = DRIVER_MAP[driverId] ?? DRIVERS[0];
    const team = TEAM_MAP[driver.teamId];
    this.page.querySelectorAll<HTMLCanvasElement>('.car-preview-canvas').forEach((canvas) => {
      drawCarPreview(canvas, team, driver.helmet, driver.number, { angled: true, aero: true });
    });
  }

  // ───────────────────────────── New season start screen ─────────────────────────────

  private startTemplate(): string {
    const teamRows = TEAMS.map((t) => {
      const drivers = teamDrivers(t.id).map((d) => `
        <button class="s-driver" type="button" data-season-driver="${d.id}" aria-pressed="false" style="--team:${t.color}">
          <span class="sd-num">${d.number}</span>
          <span class="sd-helmet" style="background:linear-gradient(135deg, ${d.helmet[0]} 0 42%, ${d.helmet[1]} 42% 68%, ${d.helmet[2]} 68% 100%)"></span>
          <span class="sd-info"><b>${escapeHtml(d.name)}</b><small>${flagBadge(d.flag)} ${escapeHtml(d.country)} · OVR ${d.rating}</small></span>
          <span class="sd-check">${icon('check')}</span>
        </button>`).join('');
      return `
        <div class="s-team" style="--team:${t.color};--team2:${t.color2}">
          <div class="s-team-head"><i></i><b>${escapeHtml(t.shortName)}</b><span>${escapeHtml(t.chassis)} · ${escapeHtml(t.powerUnit)} PU</span></div>
          <div class="s-team-drivers">${drivers}</div>
        </div>`;
    }).join('');

    const distancePills = DISTANCE_CHOICES.map((c) => `
      <button class="pill pill-distance" type="button" data-sdistance="${c.value}" aria-pressed="false"><b>${c.label}</b><small>${c.value === 1 ? 'Full season' : c.value === 0.5 ? 'Half distance' : 'Sprint-length GP'}</small></button>`).join('');

    return `
      <header class="topbar">
        <button class="btn btn-ghost btn-back" type="button" data-action="back">${icon('chevronLeft')}<span>BACK</span></button>
        <div class="topbar-title"><span class="eyebrow">2026 SEASON</span><h1>WORLD CHAMPIONSHIP</h1></div>
        <div class="topbar-side"><span class="ctx-chip">${icon('trophy')} 24 ROUNDS</span></div>
      </header>

      <div class="season-start-layout">
        <div class="season-intro card">
          <div class="season-intro-art" aria-hidden="true"><i></i><i></i><i></i></div>
          <span class="eyebrow">2026 FIA FORMULA ONE WORLD CHAMPIONSHIP</span>
          <h1 class="season-intro-title">TWENTY-FOUR ROUNDS.<br><span>ONE CHAMPION.</span></h1>
          <p class="season-intro-copy">Pick your seat on the 2026 grid and take on every circuit on the calendar. Real points, real rivals, real pressure — from Melbourne in March to Abu Dhabi in December.</p>
          <div class="season-pillars">
            <div><span>01</span><b>CHOOSE YOUR SEAT</b><p>All 11 teams and 22 drivers are available. Your driver and team stay locked for the whole campaign.</p></div>
            <div><span>02</span><b>RACE EVERY ROUND</b><p>Every Grand Prix weekend has Q1, Q2 and Q3 qualifying followed by the race. You can also pick a quick race format.</p></div>
            <div><span>03</span><b>WIN THE TITLE</b><p>Points go to the top ten and count for both the Drivers' and Constructors' Championships.</p></div>
          </div>
          <div class="season-points"><span>POINTS</span><b>25</b>·<b>18</b>·<b>15</b>·<b>12</b>·<b>10</b>·<b>8</b>·<b>6</b>·<b>4</b>·<b>2</b>·<b>1</b><small>Fastest lap point abolished since 2025.</small></div>
        </div>

        <div class="season-config card">
          <div class="section-head">
            <div><span class="eyebrow">NEW CAMPAIGN</span><h3>CHOOSE YOUR SEAT</h3></div>
            <span class="hint">All 11 teams · 22 drivers</span>
          </div>
          <div class="season-teams" id="season-teams">${teamRows}</div>
          <div class="option-label">ROUND FORMAT</div>
          <div class="pill-row" id="season-format-row">
            <button class="pill pill-distance" type="button" data-sformat="weekend" aria-pressed="false"><b>GRAND PRIX WEEKEND</b><small>Qualifying + race</small></button>
            <button class="pill pill-distance" type="button" data-sformat="quick" aria-pressed="false"><b>QUICK RACE</b><small>Simulated grid + race</small></button>
          </div>
          <div class="option-grid">
            <div>
              <div class="option-label">RACE DISTANCE</div>
              <div class="pill-row" id="season-distance-row">${distancePills}</div>
            </div>
            <div>
              <div class="option-label">WEATHER</div>
              <div class="pill-row" id="season-weather-row">
                <button class="pill pill-icon" type="button" data-sweather="dry">${icon('sun')}<span><b>DRY</b><small>All 24 rounds</small></span></button>
                <button class="pill pill-icon" type="button" data-sweather="wet">${icon('rain')}<span><b>WET</b><small>All 24 rounds</small></span></button>
              </div>
            </div>
          </div>
          <button class="btn btn-primary btn-lg btn-block" type="button" id="season-create-btn">${icon('flag')}START 2026 SEASON</button>
          <p class="season-config-note">${icon('info')}You can change format, distance and weather in each round's setup. Distance changes never change points.</p>
        </div>
      </div>`;
  }

  private refreshStart(scroll = true): void {
    this.page.querySelectorAll<HTMLElement>('[data-season-driver]').forEach((el) => {
      const sel = el.dataset.seasonDriver === this.pending.driverId;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
      if (sel && scroll) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    this.page.querySelectorAll<HTMLElement>('[data-sformat]').forEach((el) => {
      const sel = el.dataset.sformat === this.pending.format;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });
    this.page.querySelectorAll<HTMLElement>('[data-sdistance]').forEach((el) => {
      const sel = Number(el.dataset.sdistance) === this.pending.distance;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });
    this.page.querySelectorAll<HTMLElement>('[data-sweather]').forEach((el) => {
      const sel = el.dataset.sweather === this.pending.weather;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-pressed', String(sel));
    });
  }

  // ───────────────────────────── Championship hub ─────────────────────────────

  private hubTemplate(state: ChampionshipState): string {
    const drivers = computeDriverStandings(state.results);
    const teams = computeTeamStandings(state.results);
    const recap = championshipRecap(state);
    const driverDef = DRIVER_MAP[state.playerDriverId] ?? DRIVERS[0];
    const teamDef = TEAM_MAP[driverDef.teamId];
    const playerRow = drivers.find((d) => d.id === driverDef.id) ?? drivers[0];
    const playerPos = drivers.findIndex((d) => d.id === driverDef.id) + 1;
    const teamPos = teams.findIndex((t) => t.id === teamDef.id) + 1;
    const playerTeamRow = teams.find((t) => t.id === teamDef.id) ?? teams[0];
    const complete = state.roundIndex >= TRACKS.length;
    const doneCount = state.results.length;
    const nextTrack = TRACKS[Math.min(state.roundIndex, TRACKS.length - 1)];
    const distKey = keyForFraction(state.distance);
    const distLaps = lapsForDistance(nextTrack, distKey);
    const weatherMode = state.weatherMode;
    const weatherLabel = weatherMode === 'wet' ? 'WET' : weatherMode === 'dynamic' ? 'DYNAMIC' : 'DRY';

    let heroCard: string;
    if (complete) {
      const championDriver = drivers[0];
      const championTeam = TEAM_MAP[DRIVER_MAP[championDriver.id]?.teamId ?? 'mercedes'];
      const top3 = drivers.slice(0, 3).map((d, i) => `
        <div class="champ-podium-row p${i + 1}"><span class="cp-pos">${i + 1}</span><i style="background:${d.color}"></i><b>${escapeHtml(d.name)}</b><span>${d.points} PTS</span></div>`).join('');
      heroCard = `
        <div class="next-round complete card">
          <div class="champion-art" aria-hidden="true">${icon('trophy')}</div>
          <span class="eyebrow">2026 SEASON COMPLETE · ${doneCount} ROUNDS RACED</span>
          <h2 class="champion-title">${escapeHtml(championDriver.name)} <span>IS WORLD CHAMPION</span></h2>
          <p class="champion-sub">${escapeHtml(championTeam.name)} win the 2026 Constructors' Championship.</p>
          <div class="champ-podium">${top3}</div>
          <div class="champion-actions">
            <button class="btn btn-primary btn-lg" type="button" data-action="new-season">${icon('restart')}START A NEW SEASON</button>
            <button class="btn btn-ghost" type="button" data-action="reset-season">RESET SEASON</button>
          </div>
        </div>`;
    } else {
      heroCard = `
        <div class="next-round card">
          <div class="next-map" style="--accent:${teamDef.color}">
            ${trackSvg(nextTrack.id, 'next-round-svg', true)}
            <span class="next-round-no">ROUND ${String(nextTrack.round).padStart(2, '0')}</span>
            <span class="next-map-date">${escapeHtml(nextTrack.date)}</span>
          </div>
          <div class="next-info">
            <span class="eyebrow">NEXT RACE · ${state.roundIndex + 1} OF 24</span>
            <h2>${flagBadge(nextTrack.flag)} ${escapeHtml(nextTrack.gpName)}</h2>
            <p>${escapeHtml(nextTrack.circuitName)} · ${escapeHtml(nextTrack.city)}, ${escapeHtml(nextTrack.country)}</p>
            <div class="next-chips">
              <span>${escapeHtml(distanceSummary(distKey, distLaps, false))}</span>
              <span>${state.format === 'weekend' ? 'QUALIFYING + RACE' : 'QUICK RACE'}</span>
              <span>${weatherLabel} WEATHER</span>
              <span>${RULES[this.save.settings.strictness].label.toUpperCase()} FIA</span>
            </div>
            <button class="btn btn-primary btn-lg" type="button" data-action="enter-round">${icon('play')}ENTER ROUND ${state.roundIndex + 1}</button>
          </div>
        </div>`;
    }

    const driverRows = drivers.map((d, i) => {
      const isPlayer = d.id === driverDef.id;
      const gap = i === 0 ? '—' : `-${drivers[0].points - d.points}`;
      return `
        <div class="standing-row${isPlayer ? ' is-player' : ''}">
          <span class="sr-pos">${i + 1}</span>
          <i class="sr-bar" style="background:${d.color}"></i>
          <span class="sr-code">${d.code}</span>
          <span class="sr-name">${escapeHtml(d.name)}${isPlayer ? '<em>YOU</em>' : ''}</span>
          <span class="sr-extra">${d.wins}W · ${d.podiums}P</span>
          <span class="sr-gap">${gap}</span>
          <b class="sr-pts">${d.points}<small>PTS</small></b>
        </div>`;
    }).join('');

    const teamRows = teams.map((t, i) => {
      const isPlayer = t.id === teamDef.id;
      return `
        <div class="standing-row team-row${isPlayer ? ' is-player' : ''}">
          <span class="sr-pos">${i + 1}</span>
          <i class="sr-bar" style="background:${t.color}"></i>
          <span class="sr-name">${escapeHtml(t.name)}${isPlayer ? '<em>YOUR TEAM</em>' : ''}</span>
          <span class="sr-extra">${t.wins}W · ${t.podiums}P</span>
          <b class="sr-pts">${t.points}<small>PTS</small></b>
        </div>`;
    }).join('');

    const calCards = TRACKS.map((t) => {
      const result = state.results.find((r) => r.round === t.round);
      const isNext = !complete && t.round - 1 === state.roundIndex;
      const playerRes = result?.classification.find((c) => c.driverId === driverDef.id);
      let foot: string;
      if (result) {
        if (playerRes) foot = playerRes.status === 'dsq' ? 'DSQ' : `P${playerRes.position} · ${playerRes.points} PTS`;
        else foot = 'DONE';
      } else if (isNext) foot = 'NEXT ROUND';
      else foot = t.date;
      return `
        <div class="cal-card${result ? ' is-done' : ''}${isNext ? ' is-next' : ''}" title="${escapeHtml(t.gpName)} · ${escapeHtml(t.date)}">
          <div class="cal-top"><span class="cal-round">R${String(t.round).padStart(2, '0')}</span><span class="cal-flag">${flagBadge(t.flag)}</span></div>
          <div class="cal-map">${trackSvg(t.id)}</div>
          <b class="cal-name">${escapeHtml(t.shortName)}</b>
          <span class="cal-foot">${foot}</span>
        </div>`;
    }).join('');

    const statCards = `
      <div class="stat-card"><span>YOUR POSITION</span><b>P${playerPos || 22}<small>/22</small></b><em>${playerRow.wins} wins · ${playerRow.podiums} podiums</em></div>
      <div class="stat-card"><span>POINTS</span><b>${playerRow.points}</b><em>${recap.roundsDone}/24 rounds scored</em></div>
      <div class="stat-card"><span>YOUR TEAM</span><b>P${teamPos || 11}<small> · ${playerTeamRow.points} pts</small></b><em>${escapeHtml(teamDef.shortName)}</em></div>
      <div class="stat-card"><span>SEASON PROGRESS</span><b>${doneCount}<small>/24</small></b><em>${complete ? 'Season complete' : `Next: ${nextTrack.country}`}</em></div>`;

    return `
      <header class="topbar">
        <button class="btn btn-ghost btn-back" type="button" data-action="back">${icon('chevronLeft')}<span>MENU</span></button>
        <div class="topbar-title"><span class="eyebrow">2026 FIA FORMULA ONE WORLD CHAMPIONSHIP</span><h1>SEASON HUB</h1></div>
        <div class="topbar-side"><span class="ctx-chip">${flagBadge(driverDef.flag)} ${escapeHtml(driverDef.name)} · ${escapeHtml(teamDef.shortName)}</span></div>
      </header>

      <div class="season-hub">
        <div class="season-main">
          ${heroCard}
          <div class="season-stats-row">${statCards}</div>
          <div class="standings-grid">
            <div class="card standings-card">
              <div class="section-head"><div><span class="eyebrow">CHAMPIONSHIP</span><h3>DRIVERS' STANDINGS</h3></div><span class="hint">${doneCount}/24 rounds</span></div>
              <div class="standings-table">${driverRows}</div>
            </div>
            <div class="card standings-card">
              <div class="section-head"><div><span class="eyebrow">CHAMPIONSHIP</span><h3>CONSTRUCTORS' STANDINGS</h3></div><span class="hint">11 teams</span></div>
              <div class="standings-table">${teamRows}</div>
              <div class="team-card-preview">
                <canvas class="car-preview-canvas" aria-label="Your championship car"></canvas>
                <div><span class="eyebrow">YOUR CAR</span><b>${escapeHtml(teamDef.chassis)} · #${driverDef.number}</b><small>${escapeHtml(teamDef.powerUnit)} power unit</small></div>
              </div>
            </div>
          </div>
          <div class="card calendar-card">
            <div class="section-head"><div><span class="eyebrow">2026 CALENDAR</span><h3>24 ROUNDS</h3></div><span class="hint">S = sprint weekend · N = night race</span></div>
            <div class="calendar-grid">${calCards}</div>
          </div>
        </div>

        <aside class="season-side">
          <div class="card campaign-card" style="--team:${teamDef.color};--team2:${teamDef.color2}">
            <span class="eyebrow">YOUR CAMPAIGN</span>
            <div class="campaign-driver">
              <span class="campaign-num">${driverDef.number}</span>
              <div><b>${flagBadge(driverDef.flag)} ${escapeHtml(driverDef.name)}</b><span>${escapeHtml(teamDef.name)}</span></div>
            </div>
            <div class="campaign-meta">
              <div><span>FORMAT</span><b>${state.format === 'weekend' ? 'Qualifying + Race' : 'Quick Race'}</b></div>
              <div><span>DISTANCE</span><b>${state.distance === 1 ? '100%' : state.distance === 0.5 ? '50%' : '25%'}</b></div>
              <div><span>WEATHER</span><b>${weatherLabel}</b></div>
              <div><span>FIA MODE</span><b>${RULES[this.save.settings.strictness].label}</b></div>
            </div>
            <div class="campaign-progress">
              <div class="cp-head"><span>SEASON PROGRESS</span><b>${doneCount}/24</b></div>
              <div class="cp-track"><i style="width:${Math.round((doneCount / 24) * 100)}%"></i></div>
            </div>
            ${complete ? '' : `<button class="btn btn-primary btn-block" type="button" data-action="enter-round">${icon('play')}ENTER ROUND ${state.roundIndex + 1}</button>`}
            <button class="btn btn-ghost btn-block btn-danger-ghost" type="button" data-action="reset-season" id="reset-season-btn">RESET SEASON</button>
            <p class="campaign-note">${icon('lock')} Seat locked · points: ${pointsForPosition(1)}-${pointsForPosition(2)}-${pointsForPosition(3)}-${pointsForPosition(4)}-${pointsForPosition(5)}-${pointsForPosition(6)}-${pointsForPosition(7)}-${pointsForPosition(8)}-${pointsForPosition(9)}-${pointsForPosition(10)}</p>
          </div>
        </aside>
      </div>`;
  }

  // ───────────────────────────── Events ─────────────────────────────

  private onClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const actionEl = target.closest<HTMLElement>('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      if (action === 'back') { this.cb.onBack(); return; }
      if (action === 'enter-round') { this.cb.onEnterRound(); return; }
      if (action === 'new-season') {
        // Keep the reset confirmation pattern for the completed season as well.
        this.resetWithConfirm(actionEl, () => this.cb.onResetSeason());
        return;
      }
      if (action === 'reset-season') {
        this.resetWithConfirm(actionEl, () => this.cb.onResetSeason());
        return;
      }
    }
    if (target.closest('#season-create-btn')) {
      this.cb.onCreateSeason({ ...this.pending });
      return;
    }
    const drv = target.closest<HTMLElement>('[data-season-driver]');
    if (drv) { this.pending.driverId = drv.dataset.seasonDriver!; this.refreshStart(); return; }
    const fmt = target.closest<HTMLElement>('[data-sformat]');
    if (fmt) { this.pending.format = fmt.dataset.sformat as 'quick' | 'weekend'; this.refreshStart(); return; }
    const dist = target.closest<HTMLElement>('[data-sdistance]');
    if (dist) { this.pending.distance = Number(dist.dataset.sdistance); this.refreshStart(); return; }
    const weather = target.closest<HTMLElement>('[data-sweather]');
    if (weather) { this.pending.weather = weather.dataset.sweather as 'dry' | 'wet'; this.refreshStart(); return; }
  };

  private resetWithConfirm(button: HTMLElement, run: () => void): void {
    if (this.confirmReset) {
      window.clearTimeout(this.confirmTimer);
      this.confirmReset = false;
      run();
      return;
    }
    this.confirmReset = true;
    const previous = button.textContent;
    button.textContent = 'CLICK AGAIN TO CONFIRM RESET';
    button.classList.add('is-confirming');
    this.confirmTimer = window.setTimeout(() => {
      this.confirmReset = false;
      if (button.isConnected) {
        button.textContent = previous;
        button.classList.remove('is-confirming');
      }
    }, 3200);
  }
}
