import { TRACKS } from '../data/tracks';
import { DRIVERS, type Team } from '../data/teams';
import { RULES } from '../game/rules';
import { customTeam, resolveDriver, resolveTeam, rosterDrivers, rosterTeams } from '../game/customization';
import {
  UPGRADE_INFO,
  UPGRADE_MAX,
  ensureDevelopment,
  teamUpgrades,
  upgradePaceGain,
  effectivePaceDelta,
  teamIdsForSeason,
  teamNameFor,
  latestDevelopmentNews,
  type UpgradeKey,
} from '../game/development';
import { isCustomDriverId } from '../game/customization';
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
  onUpgrade(key: UpgradeKey): void;
}


export class SeasonPage {
  private page: HTMLElement;
  private pending: SeasonPending;
  private confirmReset = false;
  private confirmTimer = 0;

  constructor(root: HTMLElement, private save: SaveData, private cb: SeasonCallbacks) {
    this.pending = {
      driverId: resolveDriver(save.favouriteDriverId, save.customCar) ? save.favouriteDriverId : DRIVERS[0].id,
      format: 'weekend',
      distance: 0.25,
      weather: 'dry',
    };
    const champ = save.championship;
    root.innerHTML = `<section class="page page-season${champ ? ' is-hub' : ' is-start'}" aria-label="2026 Season">${champ ? this.hubTemplate(champ) : this.startTemplate()}</section>`;
    this.page = root.querySelector<HTMLElement>('.page-season')!;
    this.page.addEventListener('click', this.onClick);
    this.page.addEventListener('change', this.onChange);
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
    const customCar = champ?.customCar ?? this.save.customCar;
    const driver = resolveDriver(driverId, customCar) ?? DRIVERS[0];
    const team = resolveTeam(driver.teamId, customCar) ?? customTeam(customCar);
    this.page.querySelectorAll<HTMLCanvasElement>('.car-preview-canvas').forEach((canvas) => {
      drawCarPreview(canvas, team, driver.helmet, driver.number, { angled: true, aero: true });
    });
  }

  // ───────────────────────────── New season start screen ─────────────────────────────

  private startTemplate(): string {
    const allDrivers = rosterDrivers(this.save.customCar, true);
    const driverOptions = rosterTeams(this.save.customCar, true).map((t) => {
      const list = allDrivers.filter((d) => d.teamId === t.id);
      if (!list.length) return '';
      return `<optgroup label="${escapeHtml(t.name)}">${list.map((d) => `<option value="${d.id}">${escapeHtml(d.name)} · #${d.number} · OVR ${d.rating}${d.id === 'custom' ? ' · YOUR CAR' : ''}</option>`).join('')}</optgroup>`;
    }).join('');
    return `
      <header class="topbar">
        <button class="btn btn-ghost btn-back" type="button" data-action="back">${icon('chevronLeft')}<span>BACK</span></button>
        <div class="topbar-title"><span class="eyebrow">2026 SEASON</span><h1>WORLD CHAMPIONSHIP</h1></div>
        <div class="topbar-side"><span class="ctx-chip">${icon('trophy')} 24 ROUNDS</span></div>
      </header>

      <div class="season-start-layout">
        <div class="season-intro card">
          <span class="eyebrow">2026 CHAMPIONSHIP</span>
          <h1 class="season-intro-title">TWENTY-FOUR ROUNDS.<br><span>ONE CHAMPION.</span></h1>
          <p class="season-intro-copy">Pick your driver and race all 24 real circuits, from Melbourne in March to Abu Dhabi in December. Your points count for the Drivers' and Constructors' Championships.</p>
          <div class="season-pillars">
            <div><span>01</span><b>PICK YOUR SEAT</b><p>Choose one of the 22 drivers, or your own custom team and car. Your seat stays locked for the season.</p></div>
            <div><span>02</span><b>RACE &amp; DEVELOP</b><p>Each round is a Grand Prix weekend or a quick race. Earn upgrade tokens and make your car faster. Other teams bring upgrades too.</p></div>
            <div><span>03</span><b>WIN THE TITLE</b><p>Points go to the top ten: 25-18-15-12-10-8-6-4-2-1.</p></div>
          </div>
        </div>

        <div class="season-config card">
          <div class="section-head">
            <div><span class="eyebrow">NEW SEASON</span><h3>YOUR SEASON</h3></div>
            <span class="hint">Change each round later</span>
          </div>
          <div class="field-grid">
            <label class="field field-wide">
              <span>Team and driver</span>
              <select class="field-select" id="season-driver-select" aria-label="Driver">${driverOptions}</select>
            </label>
            <label class="field">
              <span>Round format</span>
              <select class="field-select" id="season-format-select" aria-label="Round format">
                <option value="weekend">GP weekend — qualifying + race</option>
                <option value="quick">Quick race — simulated grid + race</option>
              </select>
            </label>
            <label class="field">
              <span>Race distance</span>
              <select class="field-select" id="season-distance-select" aria-label="Race distance">
                <option value="0.25">25% — sprint-length GP</option>
                <option value="0.5">50% — half distance</option>
                <option value="1">100% — full distance</option>
              </select>
            </label>
            <label class="field field-wide">
              <span>Weather</span>
              <select class="field-select" id="season-weather-select" aria-label="Weather">
                <option value="dry">Dry — normal grip</option>
                <option value="wet">Wet — rain, low grip</option>
              </select>
            </label>
          </div>
          <button class="btn btn-primary btn-lg btn-block" type="button" id="season-create-btn">${icon('flag')}START 2026 SEASON</button>
          <p class="season-config-note">${icon('info')}You can change format, distance, weather, driver pace and driving assists in each round's setup.</p>
        </div>
      </div>`;
  }

  private refreshStart(scroll = true): void {
    const setVal = (id: string, value: string): void => {
      const el = this.page.querySelector<HTMLSelectElement>(id);
      if (el) el.value = value;
    };
    setVal('#season-driver-select', this.pending.driverId);
    setVal('#season-format-select', this.pending.format);
    setVal('#season-distance-select', String(this.pending.distance));
    setVal('#season-weather-select', this.pending.weather);
    void scroll;
  }

  // ───────────────────────────── Championship hub ─────────────────────────────

  private hubTemplate(state: ChampionshipState): string {
    const dev = ensureDevelopment(state);
    const drivers = computeDriverStandings(state.results, state.customCar);
    const teams = computeTeamStandings(state.results, state.customCar);
    const recap = championshipRecap(state);
    const driverDef = resolveDriver(state.playerDriverId, state.customCar) ?? DRIVERS[0];
    const teamDef = resolveTeam(driverDef.teamId, state.customCar) ?? customTeam(state.customCar);
    const isCustomSeat = isCustomDriverId(driverDef.id);
    const driverCount = drivers.length || 22;
    const teamCount = teams.length || 11;
    const tokens = state.upgradeTokens ?? 0;
    const myUpgrades = teamUpgrades(dev, teamDef.id);
    const news = latestDevelopmentNews(state);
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
      const championDef = resolveDriver(championDriver.id, state.customCar);
      const championTeam: Team = resolveTeam(championDef?.teamId ?? 'mercedes', state.customCar) ?? customTeam(state.customCar) ?? teams[0] as unknown as Team;
      const championTeamName = championTeam?.name ?? teamNameFor(championDef?.teamId ?? 'mercedes', state.customCar);
      const top3 = drivers.slice(0, 3).map((d, i) => `
        <div class="champ-podium-row p${i + 1}"><span class="cp-pos">${i + 1}</span><i style="background:${d.color}"></i><b>${escapeHtml(d.name)}</b><span>${d.points} PTS</span></div>`).join('');
      heroCard = `
        <div class="next-round complete card">
          <div class="champion-art" aria-hidden="true">${icon('trophy')}</div>
          <span class="eyebrow">2026 SEASON COMPLETE · ${doneCount} ROUNDS RACED</span>
          <h2 class="champion-title">${escapeHtml(championDriver.name)} <span>IS WORLD CHAMPION</span></h2>
          <p class="champion-sub">${escapeHtml(championTeamName)} win the 2026 Constructors' Championship.</p>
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
        if (playerRes) foot = playerRes.status === 'dsq' ? 'DSQ' : playerRes.status === 'dnf' ? 'DNF' : `P${playerRes.position} · ${playerRes.points} PTS`;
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
      <div class="stat-card"><span>YOUR POSITION</span><b>P${playerPos || driverCount}<small>/${driverCount}</small></b><em>${playerRow.wins} wins · ${playerRow.podiums} podiums</em></div>
      <div class="stat-card"><span>POINTS</span><b>${playerRow.points}</b><em>${recap.roundsDone}/24 rounds scored</em></div>
      <div class="stat-card"><span>YOUR TEAM</span><b>P${teamPos || teamCount}<small> · ${playerTeamRow.points} pts</small></b><em>${escapeHtml(teamDef.shortName)}</em></div>
      <div class="stat-card"><span>SEASON PROGRESS</span><b>${doneCount}<small>/24</small></b><em>${complete ? 'Season complete' : `Next: ${nextTrack.round ? nextTrack.country : nextTrack.shortName}`}</em></div>`;

    // Car development: the player's upgrade garage, the news feed and the grid's pace order.
    const devTeamIds = teamIdsForSeason(state.playerDriverId, state.customCar);
    const devRows = devTeamIds.map((id) => {
      const u = teamUpgrades(dev, id);
      return {
        id,
        name: teamNameFor(id, state.customCar),
        color: (resolveTeam(id, state.customCar) ?? customTeam(state.customCar))?.color ?? '#9aa7ba',
        levels: u.aero + u.power + u.grip + u.reliability,
        gain: upgradePaceGain(u),
        delta: effectivePaceDelta(id, dev, state.customCar),
        isMine: id === teamDef.id,
      };
    }).sort((a, b) => a.delta - b.delta);
    const upgradeRows = UPGRADE_INFO.map((u) => {
      const level = myUpgrades[u.key];
      const maxed = level >= UPGRADE_MAX;
      const canBuy = !maxed && tokens >= 1;
      const pips = Array.from({ length: UPGRADE_MAX }, (_, i) => `<i class="${i < level ? 'is-on' : ''}" style="--c:${u.color}"></i>`).join('');
      return `
        <div class="dev-upgrade" style="--c:${u.color}">
          <div class="dev-up-head"><b>${escapeHtml(u.label)}</b><span>LV ${level}/${UPGRADE_MAX}</span></div>
          <div class="dev-pips">${pips}</div>
          <p>${escapeHtml(u.desc)} <em>+${u.gain.toFixed(3)} s/lap per level</em></p>
          <button class="btn btn-sm ${canBuy ? 'btn-secondary' : 'btn-ghost'} dev-up-btn" type="button" data-action="upgrade" data-upgrade="${u.key}" ${canBuy ? '' : 'disabled'}>${maxed ? 'MAXED OUT' : icon('bolt') + 'UPGRADE · 1 TOKEN'}</button>
        </div>`;
    }).join('');
    const devPanel = `
      <div class="card dev-card">
        <div class="section-head">
          <div><span class="eyebrow">IN-SEASON DEVELOPMENT</span><h3>CAR UPGRADES</h3></div>
          <span class="dev-token-chip">${icon('bolt')}<b>${tokens}</b> TOKEN${tokens === 1 ? '' : 'S'}</span>
        </div>
        <div class="dev-layout">
          <div class="dev-upgrades">
            <p class="dev-intro">Make your car faster for the next rounds. Each upgrade costs <b>1 token</b>. You earn <b>2 tokens</b> every round, <b>+1</b> for a podium and <b>+1</b> for a win.</p>
            <div class="dev-upgrade-grid">${upgradeRows}</div>
          </div>
          <div class="dev-side">
            <div class="dev-news">
              <span class="eyebrow">PADDOCK NEWS · OTHER TEAMS</span>
              ${news.length
                ? `<ul>${news.slice(0, 5).map((n) => `<li>${icon('arrowUp')}<span>${escapeHtml(n)}</span></li>`).join('')}</ul>`
                : `<p class="dev-empty">No team has brought an upgrade yet. Other teams develop their cars after every round, like in real life.</p>`}
            </div>
            <div class="dev-order">
              <span class="eyebrow">CAR PACE ORDER · AFTER ROUND ${doneCount}</span>
              <div class="dev-order-rows">${devRows.map((r, i) => `
                <div class="dev-order-row${r.isMine ? ' is-mine' : ''}">
                  <span>${i + 1}</span><i style="background:${r.color}"></i>
                  <b>${escapeHtml(r.name)}${r.isMine ? '<em>YOUR CAR</em>' : ''}</b>
                  <small>${r.gain > 0 ? `+${r.gain.toFixed(3)}s` : 'BASE'} · L${r.levels}</small>
                </div>`).join('')}</div>
            </div>
          </div>
        </div>
      </div>`;

    return `
      <header class="topbar">
        <button class="btn btn-ghost btn-back" type="button" data-action="back">${icon('chevronLeft')}<span>MENU</span></button>
        <div class="topbar-title"><span class="eyebrow">2026 WORLD CHAMPIONSHIP</span><h1>SEASON HUB</h1></div>
        <div class="topbar-side"><span class="ctx-chip">${flagBadge(driverDef.flag)} ${escapeHtml(driverDef.name)} · ${escapeHtml(teamDef.shortName)}</span></div>
      </header>

      <div class="season-hub">
        <div class="season-main">
          ${heroCard}
          <div class="season-stats-row">${statCards}</div>
          ${devPanel}
          <div class="standings-grid">
            <div class="card standings-card">
              <div class="section-head"><div><span class="eyebrow">CHAMPIONSHIP</span><h3>DRIVERS' STANDINGS</h3></div><span class="hint">${doneCount}/24 rounds</span></div>
              <div class="standings-table">${driverRows}</div>
            </div>
            <div class="card standings-card">
              <div class="section-head"><div><span class="eyebrow">CHAMPIONSHIP</span><h3>CONSTRUCTORS' STANDINGS</h3></div><span class="hint">${teamCount} teams</span></div>
              <div class="standings-table">${teamRows}</div>
              <div class="team-card-preview">
                <canvas class="car-preview-canvas" aria-label="Your championship car"></canvas>
                <div><span class="eyebrow">${isCustomSeat ? 'YOUR CUSTOM CAR' : 'YOUR CAR'}</span><b>${escapeHtml(teamDef.chassis)} · #${driverDef.number}</b><small>${isCustomSeat ? 'Private team · upgraded in your garage' : `${escapeHtml(teamDef.powerUnit)} power unit`}</small></div>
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
      if (action === 'upgrade') {
        const key = actionEl.dataset.upgrade as UpgradeKey | undefined;
        if (key) this.cb.onUpgrade(key);
        return;
      }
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
  };

  private onChange = (e: Event): void => {
    const el = e.target as HTMLSelectElement | null;
    if (!el || el.tagName !== 'SELECT') return;
    if (el.id === 'season-driver-select') {
      this.pending.driverId = resolveDriver(el.value, this.save.customCar) ? el.value : DRIVERS[0].id;
      this.drawPreviews();
    }
    else if (el.id === 'season-format-select') this.pending.format = el.value as 'quick' | 'weekend';
    else if (el.id === 'season-distance-select') this.pending.distance = Number(el.value);
    else if (el.id === 'season-weather-select') this.pending.weather = el.value as 'dry' | 'wet';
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
