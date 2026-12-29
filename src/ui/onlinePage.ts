import { DRIVERS, DRIVER_MAP, TEAMS, TEAM_MAP, teamDrivers } from '../data/teams';
import { TRACKS, TRACK_MAP } from '../data/tracks';
import type { SaveData } from '../core/storage';
import { escapeHtml } from '../core/format';
import type { AuthManager } from '../net/auth';
import {
  newRoomCode,
  normalizeRoomCode,
  OnlineRoom,
  type OnlineIdentity,
  type RaceStart,
  type RoomSnapshot,
} from '../net/online';
import { icon } from './icons';
import { trackSvg } from './trackSvg';

export interface OnlineCallbacks {
  onBack(): void;
  onLogin(): void;
  onRaceStart(start: RaceStart, room: OnlineRoom): void;
}

const LAP_CHOICES = [3, 5];

/**
 * Online lobby. Create a private room or join one with a 5-letter code.
 * The room uses Firebase Realtime Database for player presence, the start
 * signal and live car positions during the race.
 */
export class OnlinePage {
  private page: HTMLElement | null = null;
  private unsub: (() => void) | null = null;
  private view: 'home' | 'lobby' = 'home';
  private room: OnlineRoom | null = null;
  private roomSnap: RoomSnapshot | null = null;
  private started = false;
  private trackId: string;
  private driverId: string;
  private laps = 3;
  private joinCode = '';
  private status: 'idle' | 'connecting' | 'connected' | 'error' | 'left' = 'idle';
  private error = '';
  private notice = '';

  constructor(
    private root: HTMLElement,
    private save: SaveData,
    private auth: AuthManager,
    private cb: OnlineCallbacks,
  ) {
    this.trackId = TRACK_MAP[save.favouriteTrackId] ? save.favouriteTrackId : TRACKS[0].id;
    this.driverId = DRIVER_MAP[save.favouriteDriverId] ? save.favouriteDriverId : DRIVERS[0].id;
    this.render();
    this.unsub = auth.onChange((state) => {
      if (!state.user && this.room && !this.started) {
        this.room.leave();
        this.room = null;
        this.view = 'home';
      }
      if (this.page?.isConnected) this.render();
    });
  }

  destroy(): void {
    this.unsub?.();
    this.unsub = null;
    if (this.room && !this.started) {
      this.room.leave();
      this.room = null;
    }
  }

  private handlers = {
    onStatus: (status: 'connecting' | 'connected' | 'error' | 'left', detail?: string): void => {
      this.status = status;
      if (status === 'error') this.error = detail ?? 'Could not connect to the race room. Check firebase/database.rules.json in Firebase.';
      if (status === 'connected') this.error = '';
      if (this.page?.isConnected && this.view === 'lobby') this.render();
    },
    onRoom: (snap: RoomSnapshot): void => {
      this.roomSnap = snap;
      if (this.page?.isConnected && this.view === 'lobby') this.render();
    },
    onStart: (start: RaceStart): void => {
      if (!this.room || this.started) return;
      this.started = true;
      this.cb.onRaceStart(start, this.room);
    },
    onError: (message: string): void => {
      this.error = message;
      if (this.page?.isConnected) this.render();
    },
  };

  private startRoom(codeInput: string, create: boolean): void {
    const me = this.auth.state.user;
    if (!me) return;
    const code = normalizeRoomCode(codeInput);
    if (code.length !== 5) {
      this.error = 'A room code has 5 letters or numbers.';
      this.render();
      return;
    }
    this.room?.leave();
    this.error = '';
    this.notice = '';
    this.roomSnap = null;
    this.status = 'connecting';
    this.view = 'lobby';
    this.started = false;
    const identity: OnlineIdentity = { userId: me.id, username: me.username, driverId: this.driverId };
    this.room = new OnlineRoom(code, identity, this.handlers, { trackId: this.trackId, laps: this.laps });
    void this.room.join(create);
    this.render();
  }

  private leaveLobby(): void {
    this.room?.leave();
    this.room = null;
    this.roomSnap = null;
    this.started = false;
    this.view = 'home';
    this.status = 'idle';
    this.error = '';
    this.notice = '';
    this.render();
  }

  private setupRequired(): string {
    return `
      <div class="online-card card">
        <span class="eyebrow">ONLINE RACES</span>
        <h2>NOT AVAILABLE RIGHT NOW</h2>
        <p class="account-copy">Online races are not available right now. The rest of the game works normally.</p>
        <ol class="account-steps">
          <li>Follow <b>FIREBASE_SETUP.md</b> in the game folder.</li>
          <li>Turn on Email/Password sign-in, create a Realtime Database and publish <code>firebase/database.rules.json</code>.</li>
          <li>Put the five <code>VITE_FIREBASE_*</code> values in <code>.env</code>, then run <code>npm run build</code> and publish.</li>
        </ol>
      </div>`;
  }

  private loginRequired(): string {
    return `
      <div class="online-card card">
        <span class="eyebrow">ONLINE RACES</span>
        <h2>LOG IN TO RACE ONLINE</h2>
        <p class="account-copy">Every player in an online room needs an account so other players can see their username. Create one with your email and a username; verify the email, then come back here.</p>
        <div class="online-actions">
          <button class="btn btn-primary btn-lg btn-block" type="button" data-action="online-login">${icon('lock')}LOG IN OR CREATE ACCOUNT</button>
        </div>
      </div>`;
  }

  private homeView(): string {
    const track = TRACK_MAP[this.trackId] ?? TRACKS[0];
    const driver = DRIVER_MAP[this.driverId] ?? DRIVERS[0];
    const trackOptions = TRACKS.map((t) => `<option value="${t.id}">R${String(t.round).padStart(2, '0')} · ${escapeHtml(t.shortName)} — ${escapeHtml(t.circuitName)}</option>`).join('');
    const driverOptions = TEAMS.map((t) => `<optgroup label="${escapeHtml(t.name)}">${teamDrivers(t.id).map((d) => `<option value="${d.id}">${escapeHtml(d.name)} · #${d.number}</option>`).join('')}</optgroup>`).join('');
    const lapOptions = LAP_CHOICES.map((n) => `<option value="${n}"${n === this.laps ? ' selected' : ''}>${n} laps</option>`).join('');
    const err = this.error ? `<p class="account-msg is-error" role="alert">${icon('warning')}<span>${escapeHtml(this.error)}</span></p>` : '';
    return `
      <div class="online-grid">
        <div class="online-card card">
          <span class="eyebrow">HOST A ROOM</span>
          <h2>CREATE A ROOM</h2>
          <p class="account-copy">Pick the circuit and your car. We give you a 5-letter room code. Share it with your friends. You are the host and you start the race.</p>
          <div class="online-fields">
            <label class="field">
              <span>Circuit</span>
              <select class="field-select" id="online-track" aria-label="Circuit">${trackOptions}</select>
            </label>
            <label class="field">
              <span>Your car</span>
              <select class="field-select" id="online-driver" aria-label="Your car">${driverOptions}</select>
            </label>
            <label class="field">
              <span>Race distance</span>
              <select class="field-select" id="online-laps" aria-label="Race distance">${lapOptions}</select>
            </label>
          </div>
          <div class="online-preview">
            <div class="online-map">${trackSvg(track.id, 'online-track-svg', true)}</div>
            <div class="online-preview-info">
              <b>${escapeHtml(track.gpName)}</b>
              <span>${(track.length / 1000).toFixed(3)} km · ${track.corners} turns</span>
              <small>${driver.flag} ${escapeHtml(driver.name)} · ${escapeHtml(TEAM_MAP[driver.teamId]?.shortName ?? '')}</small>
            </div>
          </div>
          ${err}
          <button class="btn btn-primary btn-lg btn-block" type="button" data-action="create-room">${icon('grid')}CREATE ROOM</button>
        </div>

        <div class="online-card card">
          <span class="eyebrow">JOIN A FRIEND</span>
          <h2>JOIN A ROOM</h2>
          <p class="account-copy">Type the 5-letter code from the host. You join the lobby first. The race starts when the host presses start.</p>
          <form id="join-form" class="online-join-form" novalidate>
            <label class="field">
              <span>Room code</span>
              <input class="field-input room-code-input" id="online-code" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="5" placeholder="ABC12" value="${escapeHtml(this.joinCode)}" aria-label="Room code" />
            </label>
            <button class="btn btn-secondary btn-lg btn-block" type="submit">${icon('chevronRight')}JOIN ROOM</button>
          </form>
          <ul class="online-steps">
            <li>${icon('grid')}<span><b>Same circuit, same start.</b> Every player gets lights out at the same moment.</span></li>
            <li>${icon('steer')}<span><b>Names on track.</b> Other players appear as ghost cars with their username above the car and in the race order.</span></li>
            <li>${icon('trophy')}<span><b>3 laps by default.</b> Online race results are not added to the Track Time leaderboard.</span></li>
          </ul>
          ${err}
        </div>
      </div>`;
  }

  private lobbyView(): string {
    const snap = this.roomSnap;
    const me = this.auth.state.user;
    const room = this.room;
    if (!snap || !room || !me) {
      const err = this.error ? `<p class="account-msg is-error" role="alert">${icon('warning')}<span>${escapeHtml(this.error)}</span></p>` : '';
      return `
        <div class="online-lobby card">
          <span class="eyebrow">ROOM ${escapeHtml(room?.code ?? '')}</span>
          <h2>${this.status === 'error' ? 'COULD NOT CONNECT' : 'JOINING THE ROOM…'}</h2>
          <p class="account-copy">${this.status === 'error' ? 'Check the room code, your connection, and that your email is verified. The host must also publish firebase/database.rules.json in Firebase.' : 'Looking for the host and the other players.'}</p>
          ${err}
          <div class="online-actions">
            <button class="btn btn-ghost" type="button" data-action="leave-lobby">${icon('chevronLeft')}BACK</button>
          </div>
        </div>`;
    }
    const isHost = snap.hostId === me.id;
    const track = TRACK_MAP[snap.trackId] ?? TRACKS[0];
    const driver = DRIVER_MAP[this.driverId] ?? DRIVERS[0];
    const trackOptions = TRACKS.map((t) => `<option value="${t.id}">R${String(t.round).padStart(2, '0')} · ${escapeHtml(t.shortName)} — ${escapeHtml(t.circuitName)}</option>`).join('');
    const driverOptions = TEAMS.map((t) => `<optgroup label="${escapeHtml(t.name)}">${teamDrivers(t.id).map((d) => `<option value="${d.id}">${escapeHtml(d.name)} · #${d.number}</option>`).join('')}</optgroup>`).join('');
    const lapOptions = LAP_CHOICES.map((n) => `<option value="${n}"${n === snap.laps ? ' selected' : ''}>${n} laps</option>`).join('');
    const players = snap.members.map((m) => {
      const d = DRIVER_MAP[m.driverId] ?? DRIVERS[0];
      const team = TEAM_MAP[d.teamId];
      return `
        <div class="online-player${m.userId === me.id ? ' is-me' : ''}">
          <span class="op-pos">${m.userId === snap.hostId ? '★' : ''}</span>
          <i class="op-team" style="background:${team.color}"></i>
          <span class="op-name">${escapeHtml(m.username)}${m.userId === me.id ? '<em>YOU</em>' : ''}${m.userId === snap.hostId ? '<small>HOST</small>' : ''}</span>
          <span class="op-car">${escapeHtml(d.lastName)} · #${d.number}</span>
        </div>`;
    }).join('');
    const err = this.error ? `<p class="account-msg is-error" role="alert">${icon('warning')}<span>${escapeHtml(this.error)}</span></p>` : '';
    const notice = this.notice ? `<p class="account-msg is-ok" role="status">${icon('check')}<span>${escapeHtml(this.notice)}</span></p>` : '';
    const canStart = snap.members.length >= 2;
    return `
      <div class="online-lobby-grid">
        <div class="online-lobby-main card">
          <div class="online-lobby-head">
            <div>
              <span class="eyebrow">${isHost ? 'YOU ARE THE HOST' : `HOST: ${escapeHtml(snap.members.find((m) => m.userId === snap.hostId)?.username ?? 'Waiting')}`}</span>
              <div class="online-room-code"><span>ROOM CODE</span><b id="room-code">${escapeHtml(snap.code)}</b><button class="btn btn-ghost btn-sm" type="button" data-action="copy-code">${icon('grid')}COPY</button></div>
            </div>
            <button class="btn btn-ghost btn-sm btn-danger-ghost" type="button" data-action="leave-lobby">${icon('close')}LEAVE</button>
          </div>
          <div class="online-lobby-map">
            ${trackSvg(track.id, 'online-track-svg', true)}
            <div class="online-map-meta">
              <b>${escapeHtml(track.gpName)}</b>
              <span>${(track.length / 1000).toFixed(3)} km · ${snap.laps} laps · dry</span>
            </div>
          </div>
          ${isHost ? `
          <div class="online-fields online-fields-row">
            <label class="field">
              <span>Circuit <em>· host sets this</em></span>
              <select class="field-select" id="lobby-track" aria-label="Room circuit">${trackOptions}</select>
            </label>
            <label class="field">
              <span>Distance <em>· host sets this</em></span>
              <select class="field-select" id="lobby-laps" aria-label="Room distance">${lapOptions}</select>
            </label>
          </div>` : `
          <div class="online-locked-row">
            <span>${icon('flag')} Circuit: <b>${escapeHtml(track.shortName)}</b></span>
            <span>${icon('clock')} Distance: <b>${snap.laps} laps</b></span>
            <span>${icon('info')} The host picks the circuit and starts the race.</span>
          </div>`}
          <label class="field online-driver-pick">
            <span>Your car <em>· shown in the lobby and on the grid</em></span>
            <select class="field-select" id="lobby-driver" aria-label="Your car">${driverOptions}</select>
          </label>
          ${err}${notice}
          <div class="online-lobby-actions">
            ${isHost
              ? `<button class="btn btn-primary btn-lg btn-block" type="button" data-action="start-online"${canStart ? '' : ' disabled'}>${icon('play')}${canStart ? `START ${snap.laps}-LAP RACE` : 'WAITING FOR ANOTHER PLAYER'}</button>
                 <p class="online-hint">${icon('info')}<span>${canStart ? 'The race begins 6.5 seconds after you press start. Everyone starts together.' : 'Share the room code. At least 2 players are needed to start.'}</span></p>`
              : `<p class="online-waiting">${icon('clock')}<span><b>Waiting for the host to start.</b> The race begins 6.5 seconds after the host presses start. Keep this tab open.</span></p>`}
          </div>
        </div>

        <aside class="online-lobby-side card">
          <div class="online-players-head">
            <div><span class="eyebrow">IN THIS ROOM</span><h3>PLAYERS · ${snap.members.length}</h3></div>
            <span class="online-live"><i></i>LIVE</span>
          </div>
          <div class="online-players">${players}</div>
          <p class="online-side-note">${icon('steer')}<span>You drive your own car. Rivals are ghost cars: they cannot hit you, but you see their position and lap progress live.</span></p>
          <div class="online-me-car">
            <span class="tt-team-bar" style="background:${TEAM_MAP[driver.teamId]?.color ?? '#fff'}"></span>
            <span>Your car: <b>${escapeHtml(driver.name)}</b></span>
          </div>
        </aside>
      </div>`;
  }

  private template(): string {
    const state = this.auth.state;
    let body: string;
    if (!state.configured) body = this.setupRequired();
    else if (!state.user) body = this.loginRequired();
    else if (this.view === 'lobby') body = this.lobbyView();
    else body = this.homeView();
    return `
      <section class="page page-online" aria-label="Online race">
        <header class="topbar">
          <button class="btn btn-ghost btn-back" type="button" data-action="${this.view === 'lobby' ? 'leave-lobby' : 'back'}">${icon('chevronLeft')}<span>${this.view === 'lobby' ? 'LEAVE ROOM' : 'MENU'}</span></button>
          <div class="topbar-title">
            <span class="eyebrow">SUPER FORMULA ONLINE · PRIVATE ROOMS</span>
            <h1>ONLINE RACE</h1>
          </div>
          <div class="topbar-side"><span class="ctx-chip">${icon('grid')} ${state.user ? escapeHtml(state.user.username.toUpperCase()) : 'LOG IN TO PLAY'}</span></div>
        </header>
        ${body}
      </section>`;
  }

  private render(): void {
    const root = this.root;
    root.innerHTML = this.template();
    this.page = root.querySelector<HTMLElement>('.page-online');
    if (!this.page) return;
    this.page.addEventListener('click', this.onClick);
    this.page.addEventListener('change', this.onChange);
    this.page.addEventListener('submit', this.onSubmit);
    this.page.addEventListener('input', this.onInput);
    // Keep the selects in sync with local state after a re-render.
    const trackSel = this.page.querySelector<HTMLSelectElement>('#online-track');
    if (trackSel) trackSel.value = this.trackId;
    const driverSel = this.page.querySelector<HTMLSelectElement>('#online-driver');
    if (driverSel) driverSel.value = this.driverId;
    const lobbyTrack = this.page.querySelector<HTMLSelectElement>('#lobby-track');
    if (lobbyTrack && this.roomSnap) lobbyTrack.value = this.roomSnap.trackId;
    const lobbyLaps = this.page.querySelector<HTMLSelectElement>('#lobby-laps');
    if (lobbyLaps && this.roomSnap) lobbyLaps.value = String(this.roomSnap.laps);
    const lobbyDriver = this.page.querySelector<HTMLSelectElement>('#lobby-driver');
    if (lobbyDriver) lobbyDriver.value = this.driverId;
  }

  private onClick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    const actionEl = target?.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'back') { this.cb.onBack(); return; }
    if (action === 'online-login') { this.cb.onLogin(); return; }
    if (action === 'create-room') {
      this.save.favouriteTrackId = TRACK_MAP[this.trackId] ? this.trackId : this.save.favouriteTrackId;
      this.save.favouriteDriverId = this.driverId;
      this.startRoom(newRoomCode(), true);
      return;
    }
    if (action === 'leave-lobby') { this.leaveLobby(); return; }
    if (action === 'copy-code') {
      const code = this.room?.code ?? '';
      if (navigator.clipboard && code) {
        void navigator.clipboard.writeText(code).then(() => {
          this.notice = `Room code ${code} copied.`;
          if (this.page?.isConnected) this.render();
        }).catch(() => { /* Clipboard may be blocked; the code is on screen. */ });
      }
      return;
    }
    if (action === 'start-online') {
      if (!this.room) return;
      this.error = '';
      this.room.startRace();
      if (this.page?.isConnected) this.render();
    }
  };

  private onChange = (e: Event): void => {
    const el = e.target as HTMLSelectElement | null;
    if (!el || el.tagName !== 'SELECT') return;
    if (el.id === 'online-track') {
      this.trackId = TRACK_MAP[el.value] ? el.value : TRACKS[0].id;
      this.error = '';
      this.render();
    } else if (el.id === 'online-driver') {
      this.driverId = DRIVER_MAP[el.value] ? el.value : DRIVERS[0].id;
      this.render();
    } else if (el.id === 'online-laps') {
      const n = Number(el.value);
      this.laps = LAP_CHOICES.includes(n) ? n : 3;
    } else if (el.id === 'lobby-track') {
      if (this.room && this.room.isHost && TRACK_MAP[el.value]) this.room.setRoomConfig(el.value, this.roomSnap?.laps ?? this.laps);
    } else if (el.id === 'lobby-laps') {
      const n = Number(el.value);
      if (this.room && this.room.isHost && LAP_CHOICES.includes(n)) this.room.setRoomConfig(this.roomSnap?.trackId ?? this.trackId, n);
    } else if (el.id === 'lobby-driver') {
      if (DRIVER_MAP[el.value]) {
        this.driverId = el.value;
        this.save.favouriteDriverId = el.value;
        this.room?.setMyDriver(el.value);
        this.roomSnap = this.room?.snapshot ?? this.roomSnap;
        this.render();
      }
    }
  };

  private onInput = (e: Event): void => {
    const el = e.target as HTMLInputElement | null;
    if (el?.id === 'online-code') {
      const next = normalizeRoomCode(el.value);
      this.joinCode = next;
      if (el.value !== next) el.value = next;
    }
  };

  private onSubmit = (e: SubmitEvent): void => {
    e.preventDefault();
    if (!(e.target instanceof HTMLFormElement) || e.target.id !== 'join-form') return;
    const input = e.target.querySelector<HTMLInputElement>('#online-code');
    const code = normalizeRoomCode(input?.value ?? this.joinCode);
    this.joinCode = code;
    if (code.length !== 5) {
      this.error = 'Enter the 5-letter room code from the host.';
      this.render();
      return;
    }
    this.save.favouriteDriverId = this.driverId;
    this.startRoom(code, false);
  };
}
