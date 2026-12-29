import { supabase } from './supabase';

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

interface RawRow {
  user_id?: string;
  username?: string;
  lap_time_ms?: number;
  driver_id?: string | null;
  assists?: string | null;
  achieved_at?: string;
}

function mapRows(data: RawRow[] | null, currentUserId?: string | null): LeaderboardRow[] {
  return (data ?? []).map((r, i) => ({
    rank: i + 1,
    userId: String(r.user_id ?? ''),
    username: String(r.username ?? 'Player'),
    lapTimeMs: Number(r.lap_time_ms ?? 0),
    driverId: r.driver_id ?? null,
    assists: r.assists ?? null,
    achievedAt: String(r.achieved_at ?? ''),
    isMe: !!currentUserId && r.user_id === currentUserId,
  }));
}

/** Best lap per player for one circuit, fastest first. The leaderboard is only used by Track Time. */
export async function fetchTrackTimeLeaderboard(trackId: string, limit = 30, currentUserId?: string | null): Promise<LeaderboardRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('track_time_leaderboard')
    .select('user_id, username, lap_time_ms, driver_id, assists, achieved_at')
    .eq('track_id', trackId)
    .order('lap_time_ms', { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);
  return mapRows(data as RawRow[] | null, currentUserId);
}

/** Save a Track Time lap for the logged-in player. RLS on the table only allows your own user id. */
export async function submitTrackTimeLap(input: {
  userId: string;
  trackId: string;
  lapTimeMs: number;
  driverId: string;
  assists: string;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase.from('track_time_laps').insert({
    user_id: input.userId,
    track_id: input.trackId,
    lap_time_ms: Math.round(input.lapTimeMs),
    driver_id: input.driverId,
    assists: input.assists,
    mode: 'track_time',
  });
  if (error) throw new Error(error.message);
}

/** Find this player's place on a circuit's leaderboard. Returns null if no lap is saved yet. */
export async function fetchTrackTimeRank(trackId: string, userId: string): Promise<number | null> {
  const rows = await fetchTrackTimeLeaderboard(trackId, 500, userId);
  const row = rows.find((r) => r.userId === userId);
  return row ? row.rank : null;
}
