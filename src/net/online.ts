import {
  get,
  onDisconnect,
  onValue,
  ref,
  remove,
  set,
  update,
  type DataSnapshot,
  type Unsubscribe,
} from 'firebase/database';
import { dbError, firebaseAuth, firebaseDb } from './firebase';

export interface OnlineIdentity {
  userId: string;
  username: string;
  driverId: string;
}

export interface RoomMember {
  userId: string;
  username: string;
  driverId: string;
  joinedAt: number;
}

export interface RoomSnapshot {
  code: string;
  trackId: string;
  laps: number;
  hostId: string;
  members: RoomMember[];
}

export interface RaceStart {
  startAt: number;
  trackId: string;
  laps: number;
  players: { userId: string; username: string; driverId: string }[];
}

/** One live update from a rival car. */
export interface RivalState {
  userId: string;
  username: string;
  s: number;
  d: number;
  angle: number;
  lapsCompleted: number;
  bestLap: number | null;
  lastLap: number | null;
  finished: boolean;
  retired: boolean;
  finishedAt?: number | null;
  raceTime: number;
}

export interface RivalFinish {
  userId: string;
  username: string;
  raceTime: number;
  bestLap: number | null;
  retired: boolean;
}

export interface OnlineRoomHandlers {
  onStatus?: (status: 'connecting' | 'connected' | 'error' | 'left', detail?: string) => void;
  onRoom?: (room: RoomSnapshot) => void;
  onStart?: (start: RaceStart) => void;
  onState?: (state: RivalState) => void;
  onFinish?: (finish: RivalFinish) => void;
  onError?: (message: string) => void;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Short room code. Letters that look alike (I, O, 0, 1) are not used. */
export function newRoomCode(length = 5): string {
  let out = '';
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return out;
}

export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

interface RoomMeta {
  trackId?: string;
  laps?: number;
  hostId?: string;
  createdAt?: number;
}

interface RoomPlayer {
  userId?: string;
  username?: string;
  driverId?: string;
  joinedAt?: number;
}

interface RoomData {
  meta?: RoomMeta;
  players?: Record<string, RoomPlayer>;
  start?: { startAt?: number; trackId?: string; laps?: number; by?: string };
  states?: Record<string, RivalState>;
  finishes?: Record<string, RivalFinish>;
}

/**
 * One Firebase Realtime Database room. Player membership (with onDisconnect
 * cleanup) works as the lobby list; race start, car positions and finishes are
 * stored under the same room so every player gets live updates.
 *
 * Security rules in firebase/database.rules.json allow only logged-in players
 * with a verified email to read or change race rooms.
 */
export class OnlineRoom {
  readonly code: string;
  readonly me: OnlineIdentity;
  private handlers: OnlineRoomHandlers;
  private members: RoomMember[] = [];
  private hostId = '';
  private trackId = 'australia';
  private laps = 3;
  private left = false;
  private connectedOnce = false;
  private startHandled = false;
  private unsubscribe: Unsubscribe | null = null;
  private playerRef: ReturnType<typeof ref> | null = null;
  private stateSignatures = new Map<string, string>();
  private finishSeen = new Set<string>();

  constructor(code: string, me: OnlineIdentity, handlers: OnlineRoomHandlers, options: { trackId?: string; laps?: number } = {}) {
    this.code = normalizeRoomCode(code);
    this.me = me;
    this.handlers = handlers;
    if (options.trackId) this.trackId = options.trackId;
    if (options.laps) this.laps = options.laps;
  }

  setHandlers(handlers: OnlineRoomHandlers): void {
    this.handlers = handlers;
  }

  get isHost(): boolean {
    return this.hostId === this.me.userId;
  }

  get snapshot(): RoomSnapshot {
    return {
      code: this.code,
      trackId: this.trackId,
      laps: this.laps,
      hostId: this.hostId,
      members: this.members.map((m) => ({ ...m })),
    };
  }

  private playerEntry(): RoomMember {
    return {
      userId: this.me.userId,
      username: this.me.username,
      driverId: this.me.driverId,
      joinedAt: Date.now(),
    };
  }

  /**
   * Create a new room (create = true) or join an existing one by code.
   * A joiner never creates a room by accident.
   */
  async join(create = false): Promise<void> {
    if (!firebaseDb || this.left) return;
    // A joiner needs a verified email in the database token to read and write the room.
    const db = firebaseDb;
    this.handlers.onStatus?.('connecting');
    // Make sure the login token carries the current email_verified value.
    // A token from sign-up can still say false after the player verified the email.
    try {
      const authUser = firebaseAuth?.currentUser;
      if (authUser) await authUser.getIdToken(true);
    } catch {
      // Offline: the request below shows the connection error.
    }
    const roomRef = ref(db, `rooms/${this.code}`);
    try {
      const existing = await get(roomRef);
      if (this.left) return;
      const data = (existing.val() ?? null) as RoomData | null;
      if (create) {
        if (data) {
          this.handlers.onStatus?.('error', 'That room code is already in use. Go back and press CREATE ROOM again.');
          return;
        }
        await set(roomRef, {
          meta: { trackId: this.trackId, laps: this.laps, hostId: this.me.userId, createdAt: Date.now() },
          players: { [this.me.userId]: this.playerEntry() },
        });
      } else {
        if (!data || !data.meta) {
          this.handlers.onStatus?.('error', 'Room not found. Check the 5-letter code and try again.');
          return;
        }
        if (data.start && typeof data.start.startAt === 'number') {
          this.handlers.onStatus?.('error', 'This race has already started. Ask the host to make a new room.');
          return;
        }
        if (typeof data.meta.trackId === 'string') this.trackId = data.meta.trackId;
        if (typeof data.meta.laps === 'number') this.laps = data.meta.laps;
        const pRef = ref(db, `rooms/${this.code}/players/${this.me.userId}`);
        try {
          await set(pRef, this.playerEntry());
        } catch (writeError) {
          // Retry once with a fresh token in case the old token was not verified yet.
          const authUser = firebaseAuth?.currentUser;
          if (!authUser) throw writeError;
          await authUser.getIdToken(true);
          await set(pRef, this.playerEntry());
        }
      }
      if (this.left) {
        await this.cleanupOnline();
        return;
      }
      this.playerRef = ref(db, `rooms/${this.code}/players/${this.me.userId}`);
      void onDisconnect(this.playerRef).remove();
      this.unsubscribe = onValue(
        roomRef,
        (snap) => this.handleRoomSnapshot(snap),
        (error) => {
          if (!this.left) this.handlers.onStatus?.('error', dbError(error, 'Could not read the race room.'));
        },
      );
      this.handlers.onStatus?.('connected');
    } catch (error) {
      if (this.left) return;
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.handlers.onStatus?.('error', dbError(error, 'Could not connect to the race room.'));
    }
  }

  private handleRoomSnapshot(snap: DataSnapshot): void {
    if (this.left) return;
    const data = (snap.val() ?? null) as RoomData | null;
    if (!data || !data.meta) {
      if (this.connectedOnce) this.handlers.onStatus?.('error', 'The race room was closed.');
      return;
    }
    this.connectedOnce = true;
    const meta = data.meta;
    const playersMap = data.players ?? {};
    const members: RoomMember[] = Object.keys(playersMap)
      .map((key) => {
        const p = playersMap[key] ?? {};
        return {
          userId: typeof p.userId === 'string' ? p.userId : key,
          username: typeof p.username === 'string' && p.username ? p.username : 'Player',
          driverId: typeof p.driverId === 'string' && p.driverId ? p.driverId : 'antonelli',
          joinedAt: typeof p.joinedAt === 'number' ? p.joinedAt : Date.now(),
        };
      })
      .sort((a, b) => a.joinedAt - b.joinedAt || a.userId.localeCompare(b.userId));

    // The local player should always be visible, even before the server echoes our write.
    if (!members.some((m) => m.userId === this.me.userId)) {
      members.push({ userId: this.me.userId, username: this.me.username, driverId: this.me.driverId, joinedAt: Date.now() });
      members.sort((a, b) => a.joinedAt - b.joinedAt || a.userId.localeCompare(b.userId));
    }

    // Host = the player saved in meta while still in the room; otherwise the
    // earliest player who is left. The new host writes itself into meta.
    let nextHost = members[0]?.userId ?? this.me.userId;
    if (typeof meta.hostId === 'string' && members.some((m) => m.userId === meta.hostId)) nextHost = meta.hostId;
    if (meta.hostId !== nextHost && nextHost === this.me.userId && firebaseDb) {
      void update(ref(firebaseDb, `rooms/${this.code}/meta`), { hostId: this.me.userId }).catch(() => { /* next sync retries */ });
    }

    const oldTrack = this.trackId;
    const oldLaps = this.laps;
    const oldHost = this.hostId;
    const membersChanged = JSON.stringify(members) !== JSON.stringify(this.members);
    if (typeof meta.trackId === 'string') this.trackId = meta.trackId;
    if (typeof meta.laps === 'number') this.laps = meta.laps;
    this.hostId = nextHost;
    this.members = members;
    if (membersChanged || oldTrack !== this.trackId || oldLaps !== this.laps || oldHost !== this.hostId) {
      this.handlers.onRoom?.(this.snapshot);
    }

    const startRaw = data.start;
    if (!this.startHandled && startRaw && typeof startRaw.startAt === 'number' && typeof startRaw.trackId === 'string') {
      this.startHandled = true;
      this.handlers.onStart?.({
        startAt: startRaw.startAt,
        trackId: startRaw.trackId,
        laps: typeof startRaw.laps === 'number' ? startRaw.laps : this.laps,
        players: members.map((m) => ({ userId: m.userId, username: m.username, driverId: m.driverId })),
      });
    }

    const states = data.states ?? {};
    for (const uid of Object.keys(states)) {
      if (uid === this.me.userId) continue;
      const raw = states[uid];
      if (!raw || typeof raw !== 'object') continue;
      const signature = JSON.stringify(raw);
      if (this.stateSignatures.get(uid) === signature) continue;
      this.stateSignatures.set(uid, signature);
      this.handlers.onState?.({
        ...raw,
        userId: raw.userId ?? uid,
        username: raw.username || playersMap[uid]?.username || 'Player',
      });
    }

    const finishes = data.finishes ?? {};
    for (const uid of Object.keys(finishes)) {
      if (uid === this.me.userId || this.finishSeen.has(uid)) continue;
      const raw = finishes[uid];
      if (!raw || typeof raw !== 'object') continue;
      this.finishSeen.add(uid);
      this.handlers.onFinish?.({
        ...raw,
        userId: raw.userId ?? uid,
        username: raw.username || playersMap[uid]?.username || 'Player',
      });
    }
  }

  /** Host only: pick the circuit and lap count for the room. */
  setRoomConfig(trackId: string, laps: number): void {
    if (!this.isHost || !firebaseDb || this.left) return;
    this.trackId = trackId;
    this.laps = laps;
    void update(ref(firebaseDb, `rooms/${this.code}/meta`), { trackId, laps })
      .catch((error) => this.handlers.onError?.(dbError(error, 'Could not change the room circuit.')));
    this.handlers.onRoom?.(this.snapshot);
  }

  /** Change your own car in the lobby. */
  setMyDriver(driverId: string): void {
    if (this.left) return;
    this.me.driverId = driverId;
    const mine = this.members.find((m) => m.userId === this.me.userId);
    if (mine) mine.driverId = driverId;
    if (firebaseDb) {
      void update(ref(firebaseDb, `rooms/${this.code}/players/${this.me.userId}`), { driverId })
        .catch((error) => this.handlers.onError?.(dbError(error, 'Could not change your car.')));
    }
    this.handlers.onRoom?.(this.snapshot);
  }

  /** Host only: start the race for everyone in the room. At least two players are needed. */
  async startRace(): Promise<void> {
    if (!this.isHost || !firebaseDb || this.left) return;
    if (this.members.length < 2) {
      this.handlers.onError?.('Wait for at least one more player to join. Share the room code.');
      return;
    }
    const start: RaceStart = {
      // A short countdown so every player's lights go out at the same moment.
      startAt: Date.now() + 6500,
      trackId: this.trackId,
      laps: this.laps,
      players: this.members.map((m) => ({ userId: m.userId, username: m.username, driverId: m.driverId })),
    };
    this.startHandled = true;
    try {
      await set(ref(firebaseDb, `rooms/${this.code}/start`), {
        startAt: start.startAt,
        trackId: start.trackId,
        laps: start.laps,
        by: this.me.userId,
      });
    } catch (error) {
      this.startHandled = false;
      this.handlers.onError?.(dbError(error, 'Could not start the race.'));
      return;
    }
    if (this.left) return;
    this.handlers.onStart?.(start);
  }

  sendState(state: Omit<RivalState, 'username'> & { username?: string }): void {
    if (!firebaseDb || this.left) return;
    void set(ref(firebaseDb, `rooms/${this.code}/states/${this.me.userId}`), {
      ...state,
      userId: this.me.userId,
      username: this.me.username,
    }).catch(() => { /* Drop a late position message while offline. */ });
  }

  sendFinish(finish: Omit<RivalFinish, 'username' | 'userId'>): void {
    if (!firebaseDb || this.left) return;
    void set(ref(firebaseDb, `rooms/${this.code}/finishes/${this.me.userId}`), {
      ...finish,
      userId: this.me.userId,
      username: this.me.username,
    }).catch(() => { /* Results overlay still shows the local finish. */ });
  }

  private async cleanupOnline(): Promise<void> {
    const db = firebaseDb;
    if (!db) return;
    const pRef = this.playerRef ?? ref(db, `rooms/${this.code}/players/${this.me.userId}`);
    try { await onDisconnect(pRef).cancel(); } catch { /* ignore */ }
    // Remove the live position first: the database rules only let a player remove
    // their state while they are listed as a player in the room.
    try { await remove(ref(db, `rooms/${this.code}/states/${this.me.userId}`)); } catch { /* ignore */ }
    try { await remove(pRef); } catch { /* ignore */ }
    try {
      const players = await get(ref(db, `rooms/${this.code}/players`));
      let count = 0;
      players.forEach(() => { count += 1; });
      if (!players.exists() || count === 0) {
        await remove(ref(db, `rooms/${this.code}`));
      }
    } catch {
      // A stale empty room does no harm; the next host creates a new room.
    }
  }

  leave(): void {
    if (this.left) return;
    this.left = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    void this.cleanupOnline();
    this.handlers.onStatus?.('left');
  }
}
