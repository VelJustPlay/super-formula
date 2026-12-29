import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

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

/** One live update from a rival car, sent over Supabase Realtime broadcast. */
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

interface PresenceEntry {
  user_id?: string;
  username?: string;
  driver_id?: string;
  joined_at?: number;
}

/**
 * One Supabase Realtime channel per race room. Lobby state is shared with Presence,
 * race start / car positions / results are Broadcast messages.
 *
 * The channel is private, so the SQL policies in supabase/schema.sql allow only
 * logged-in users to read and write topics that start with "race:".
 */
export class OnlineRoom {
  readonly code: string;
  readonly me: OnlineIdentity;
  private channel: RealtimeChannel | null = null;
  private handlers: OnlineRoomHandlers;
  private tabId = Math.random().toString(36).slice(2, 8);
  private members: RoomMember[] = [];
  private hostId = '';
  private trackId = 'australia';
  private laps = 3;
  private left = false;
  private roomBroadcastTimer = 0;
  private startedAt = 0;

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

  join(): void {
    if (!supabase || this.left) return;
    this.handlers.onStatus?.('connecting');
    const channel = supabase.channel(`race:${this.code}`, {
      config: {
        private: true,
        broadcast: { self: false },
        presence: { key: `${this.me.userId}:${this.tabId}` },
      },
    });
    this.channel = channel;

    channel.on('presence', { event: 'sync' }, () => this.handlePresence());
    channel.on('presence', { event: 'join' }, () => this.handlePresence());
    channel.on('presence', { event: 'leave' }, () => this.handlePresence());

    channel.on('broadcast', { event: 'room' }, ({ payload }) => {
      const p = payload as { from?: string; trackId?: string; laps?: number; track?: string } | null;
      if (!p) return;
      // Once a room has two or more players, only the host can change its settings.
      // A brand-new joiner may send its default settings before it knows who the
      // host is; the host ignores that and sends the real settings a moment later.
      if (this.members.length >= 2 && p.from) {
        if (this.hostId === this.me.userId && p.from !== this.me.userId) return;
        if (this.hostId !== this.me.userId && p.from !== this.hostId) return;
      }
      const nextTrack = p.trackId ?? p.track;
      if (nextTrack) this.trackId = nextTrack;
      if (typeof p.laps === 'number') this.laps = p.laps;
      this.handlers.onRoom?.(this.snapshot);
    });

    channel.on('broadcast', { event: 'start' }, ({ payload }) => {
      const start = payload as RaceStart | null;
      if (!start || typeof start.startAt !== 'number' || !start.trackId) return;
      this.startedAt = start.startAt;
      this.handlers.onStart?.(start);
    });

    channel.on('broadcast', { event: 'state' }, ({ payload }) => {
      const state = payload as (RivalState & { from?: string }) | null;
      if (!state || state.userId === this.me.userId) return;
      if (this.hostId && (state as { from?: string }).from && (state as { from?: string }).from !== state.userId) return;
      this.handlers.onState?.(state);
    });

    channel.on('broadcast', { event: 'finish' }, ({ payload }) => {
      const finish = payload as RivalFinish | null;
      if (!finish || finish.userId === this.me.userId) return;
      this.handlers.onFinish?.(finish);
    });

    channel.subscribe((status, err) => {
      if (this.left) return;
      if (status === 'SUBSCRIBED') {
        this.handlers.onStatus?.('connected');
        void channel.track({
          user_id: this.me.userId,
          username: this.me.username,
          driver_id: this.me.driverId,
          joined_at: Date.now(),
        });
        this.handlePresence();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        this.handlers.onStatus?.('error', err?.message ?? 'Could not connect to the race room.');
      }
    });
  }

  private handlePresence(): void {
    if (!this.channel || this.left) return;
    const raw = this.channel.presenceState() as unknown as Record<string, PresenceEntry[]>;
    const byUser = new Map<string, RoomMember>();
    for (const key of Object.keys(raw)) {
      for (const entry of raw[key] ?? []) {
        if (!entry || typeof entry.user_id !== 'string') continue;
        const member: RoomMember = {
          userId: entry.user_id,
          username: typeof entry.username === 'string' && entry.username ? entry.username : 'Player',
          driverId: typeof entry.driver_id === 'string' && entry.driver_id ? entry.driver_id : 'antonelli',
          joinedAt: typeof entry.joined_at === 'number' ? entry.joined_at : Date.now(),
        };
        const prev = byUser.get(member.userId);
        if (!prev || member.userId === this.me.userId) byUser.set(member.userId, member);
      }
    }
    if (!byUser.has(this.me.userId)) {
      byUser.set(this.me.userId, {
        userId: this.me.userId,
        username: this.me.username,
        driverId: this.me.driverId,
        joinedAt: Date.now(),
      });
    }
    // Keep the local driver choice fresh while the player is in the lobby.
    if (this.startedAt === 0) {
      const mine = byUser.get(this.me.userId);
      if (mine) mine.driverId = this.me.driverId;
    }
    this.members = [...byUser.values()].sort((a, b) => a.joinedAt - b.joinedAt || a.userId.localeCompare(b.userId));
    const nextHost = this.members[0]?.userId ?? this.me.userId;
    this.hostId = nextHost;
    this.handlers.onRoom?.(this.snapshot);
    // The host shares the circuit and laps on every player-list change, so late
    // joiners get the right circuit and a new host takes over cleanly. Wait a
    // moment first: a new joiner starts with only itself in Presence and must
    // not send its own default circuit before it learns who the real host is.
    window.clearTimeout(this.roomBroadcastTimer);
    if (this.hostId === this.me.userId) {
      this.roomBroadcastTimer = window.setTimeout(() => {
        if (!this.left && this.hostId === this.me.userId) this.broadcastRoom();
      }, 180);
    }
  }

  private broadcastRoom(): void {
    if (!this.channel || this.left) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'room',
      payload: { from: this.me.userId, trackId: this.trackId, laps: this.laps },
    });
  }

  /** Host only: pick the circuit and lap count for the room. */
  setRoomConfig(trackId: string, laps: number): void {
    if (!this.isHost) return;
    this.trackId = trackId;
    this.laps = laps;
    this.broadcastRoom();
    this.handlers.onRoom?.(this.snapshot);
  }

  /** Host only: change the local driver choice (sent with Presence on the next track call). */
  setMyDriver(driverId: string): void {
    this.me.driverId = driverId;
    void this.channel?.track({
      user_id: this.me.userId,
      username: this.me.username,
      driver_id: driverId,
      joined_at: this.members.find((m) => m.userId === this.me.userId)?.joinedAt ?? Date.now(),
    });
    this.handlePresence();
  }

  /** Host only: start the race for everyone in the room. At least two players are needed. */
  startRace(): void {
    if (!this.isHost || !this.channel || this.left) return;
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
    void this.channel.send({ type: 'broadcast', event: 'start', payload: start });
    this.startedAt = start.startAt;
    this.handlers.onStart?.(start);
  }

  sendState(state: Omit<RivalState, 'username'> & { username?: string }): void {
    if (!this.channel || this.left) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'state',
      payload: { ...state, username: this.me.username, from: this.me.userId },
    });
  }

  sendFinish(finish: Omit<RivalFinish, 'username' | 'userId'>): void {
    if (!this.channel || this.left) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'finish',
      payload: { ...finish, userId: this.me.userId, username: this.me.username },
    });
  }

  leave(): void {
    if (this.left) return;
    this.left = true;
    window.clearTimeout(this.roomBroadcastTimer);
    const channel = this.channel;
    this.channel = null;
    if (channel && supabase) {
      try {
        void channel.untrack();
      } catch {
        // Ignore if the socket is already closed.
      }
      void supabase.removeChannel(channel);
    }
    this.handlers.onStatus?.('left');
  }
}
