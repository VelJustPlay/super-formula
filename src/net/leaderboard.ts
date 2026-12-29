import { get, limitToFirst, orderByChild, query, ref, runTransaction, type DataSnapshot } from 'firebase/database';
import { dbError, firebaseDb } from './firebase';
import { minimumLapTimeForCircuit } from '../game/antiCheat';

/** One row of the public Track Time leaderboard (best lap per player, per circuit). */
export interface LeaderboardRow {
  rank: number;
  userId: string;
  username: string;
  lapTimeMs: number;
  driverId: string | null;
  assists: string | null;
  achievedAt: string;
  isMe: boolean;
}

interface RawLap {
  username?: unknown;
  lapTimeMs?: unknown;
  driverId?: unknown;
  assists?: unknown;
  achievedAt?: unknown;
}

function longAgo(ms: unknown): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null;
  try {
    return new Date(ms).toISOString();
  } catch {
    return null;
  }
}

function mapSnapshot(snap: DataSnapshot, currentUserId?: string | null): LeaderboardRow[] {
  const rows: LeaderboardRow[] = [];
  snap.forEach((child) => {
    const v = (child.val() ?? {}) as RawLap;
    const ms = Number(v.lapTimeMs ?? 0);
    if (!Number.isFinite(ms) || ms <= 0) return;
    rows.push({
      rank: rows.length + 1,
      userId: child.key ?? '',
      username: typeof v.username === 'string' && v.username ? v.username : 'Player',
      lapTimeMs: ms,
      driverId: typeof v.driverId === 'string' ? v.driverId : null,
      assists: typeof v.assists === 'string' ? v.assists : null,
      achievedAt: longAgo(v.achievedAt) ?? '',
      isMe: !!currentUserId && child.key === currentUserId,
    });
  });
  return rows;
}

/** Best lap per player for one circuit, fastest first. The leaderboard is only used by Track Time. */
export async function fetchTrackTimeLeaderboard(trackId: string, limit = 30, currentUserId?: string | null): Promise<LeaderboardRow[]> {
  if (!firebaseDb) return [];
  try {
    const snap = await get(query(ref(firebaseDb, `trackTime/${trackId}`), orderByChild('lapTimeMs'), limitToFirst(limit)));
    return mapSnapshot(snap, currentUserId);
  } catch (error) {
    throw new Error(dbError(error, 'Could not load the leaderboard.'));
  }
}

/**
 * Save a Track Time lap for the logged-in player. The database keeps only the
 * player's fastest lap for each circuit. Security rules also reject slower laps,
 * other users' entries and unverified accounts.
 */
export async function submitTrackTimeLap(input: {
  userId: string;
  username: string;
  trackId: string;
  lapTimeMs: number;
  driverId: string;
  assists: string;
}): Promise<{ improved: boolean }> {
  if (!firebaseDb) throw new Error('Firebase is not configured.');
  const ms = Math.round(input.lapTimeMs);
  // Anti-cheat: refuse impossible times before they reach the public leaderboard.
  if (!Number.isFinite(ms) || ms <= 0 || ms > 30 * 60 * 1000) throw new Error('This lap time is not valid, so it was not saved.');
  let floorMs = Infinity;
  try {
    floorMs = minimumLapTimeForCircuit(input.trackId) * 1000;
  } catch {
    floorMs = Infinity;
  }
  if (!(ms >= floorMs - 1)) throw new Error('This lap time is not possible on this circuit, so it was not saved.');
  try {
    const result = await runTransaction(ref(firebaseDb, `trackTime/${input.trackId}/${input.userId}`), (current) => {
      const prev = current as { lapTimeMs?: unknown } | null;
      if (prev && typeof prev.lapTimeMs === 'number' && prev.lapTimeMs <= ms) return;
      return {
        username: input.username,
        driverId: input.driverId,
        assists: input.assists,
        lapTimeMs: ms,
        achievedAt: Date.now(),
        mode: 'track_time',
      };
    });
    return { improved: result.committed };
  } catch (error) {
    throw new Error(dbError(error, 'Could not save your lap.'));
  }
}

/** Find this player's place on a circuit's leaderboard. Returns null if no lap is saved yet. */
export async function fetchTrackTimeRank(trackId: string, userId: string): Promise<number | null> {
  const rows = await fetchTrackTimeLeaderboard(trackId, 500, userId);
  const row = rows.find((r) => r.userId === userId);
  return row ? row.rank : null;
}
