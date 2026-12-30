import { describe, expect, it } from 'vitest';
import { TRACKS } from '../src/data/tracks';
import { DRIVERS, DRIVER_MAP, TEAMS, TEAM_MAP } from '../src/data/teams';
import { buildTrack } from '../src/game/track';
import { createQualiPlan, paceFactor, simulateStartingGrid } from '../src/game/qualifying';
import { DEFAULT_SETTINGS, pointsForPosition, type Pace } from '../src/core/storage';
import { INCIDENT_META } from '../src/ui/setupModel';
import { formatLapTime, mod } from '../src/core/format';
import { RULES, STRICTNESS_ORDER } from '../src/game/rules';
import { LEGAL_VERSION, legalMarkup } from '../src/ui/legal';

const PACES: Pace[] = ['easy', 'normal', 'fast', 'expert'];

describe('2026 grid data', () => {
  it('has 11 teams and 22 unique drivers', () => {
    expect(TEAMS).toHaveLength(11);
    expect(DRIVERS).toHaveLength(22);
    expect(new Set(DRIVERS.map((d) => d.id)).size).toBe(22);
    expect(new Set(DRIVERS.map((d) => d.number)).size).toBe(22);
    for (const d of DRIVERS) {
      expect(TEAM_MAP[d.teamId]).toBeDefined();
      expect(DRIVER_MAP[d.id]).toBe(d);
      expect(d.rating).toBeGreaterThan(60);
    }
  });
});

describe('24 circuit maps', () => {
  it('lists 24 rounds with unique ids and round numbers', () => {
    expect(TRACKS).toHaveLength(24);
    expect(new Set(TRACKS.map((t) => t.id)).size).toBe(24);
    expect(new Set(TRACKS.map((t) => t.round)).size).toBe(24);
    expect(TRACKS[0].round).toBe(1);
    expect(TRACKS[23].round).toBe(24);
  });

  it('builds every circuit with a valid layout, grid and pit lane', () => {
    for (const def of TRACKS) {
      const track = buildTrack(def.id);
      expect(track.L, def.id).toBeGreaterThan(1500);
      expect(track.grid.length, def.id).toBeGreaterThanOrEqual(20);
      expect(track.halfWidth, def.id).toBeGreaterThan(4);
      expect(track.pitLength, def.id).toBeGreaterThan(100);
      // Some corners are wider than the straights, and the road always stays inside the barrier.
      let wide = 0;
      let inZone = 0;
      for (let i = 0; i < track.N; i++) {
        expect(track.halfW[i], def.id).toBeGreaterThanOrEqual(track.halfWidth - 1e-6);
        expect(track.halfW[i], def.id).toBeLessThanOrEqual(track.limit - 1.5);
        if (track.halfW[i] > track.halfWidth + 0.1) wide++;
        if (track.limitZone[i]) inZone++;
      }
      expect(wide, def.id).toBeGreaterThan(5);
      expect(inZone, def.id).toBeGreaterThan(5);
      expect(inZone, def.id).toBeLessThan(track.N);
      for (let k = 0; k < 40; k++) {
        const s = (k / 40) * track.L;
        const p = track.posAt(s, 0);
        expect(Number.isFinite(p.x) && Number.isFinite(p.y), def.id).toBe(true);
        expect(track.speedAt(s), def.id).toBeGreaterThan(10);
      }
      // Grid slots sit behind the start line, alternating left and right.
      const slots = track.grid.slice(0, 4);
      expect(Math.sign(slots[0].d)).toBe(-Math.sign(slots[1].d));
      expect(Math.sign(slots[2].d)).toBe(-Math.sign(slots[3].d));
      expect(slots[0].dist).toBeLessThan(mod(slots[1].dist, track.L));
    }
  });

  it('puts every pit lane on the real side and keeps it short', () => {
    const realPitSide: Record<string, 1 | -1> = {
      australia: 1, china: 1, japan: 1, bahrain: 1, saudi: -1, miami: 1, canada: -1, monaco: 1,
      barcelona: 1, austria: 1, britain: 1, belgium: 1, hungary: 1, netherlands: 1, italy: 1,
      madrid: 1, azerbaijan: -1, singapore: 1, austin: -1, mexico: 1, brazil: -1, lasvegas: -1,
      qatar: 1, abudhabi: 1,
    };
    for (const def of TRACKS) {
      const track = buildTrack(def.id);
      expect(track.pitSide, def.id).toBe(realPitSide[def.id]);
      // A short pit lane, but with room before and after the pit box.
      expect(track.pitLength, def.id).toBeGreaterThanOrEqual(200);
      expect(track.pitLength, def.id).toBeLessThanOrEqual(310);
      expect(track.pitBoxU, def.id).toBeGreaterThan(track.pitShiftIn + 40);
      expect(track.pitBoxU, def.id).toBeLessThan(track.pitLength - track.pitShiftOut - 20);
      // The lane stays on its side from the track edge at entry to the exit merge.
      expect(track.pitLaneOffsetAtU(0) * track.pitSide, def.id).toBeCloseTo(track.halfWidth, 5);
      expect(track.pitLaneOffsetAtU(track.pitBoxU) * track.pitSide, def.id).toBeGreaterThan(track.halfWidth + 4);
      expect(track.pitLaneOffsetAtU(track.pitLength) * track.pitSide, def.id).toBeCloseTo(track.halfWidth * 0.72, 5);
    }
  });
});

describe('driver pace and driving assists', () => {
  it('offers four driver paces from Easy to Expert', () => {
    expect(PACES.map((p) => paceFactor(p))).toEqual([0.9, 0.945, 0.975, 0.995]);
  });

  it('starts new players on Easy pace with full assists', () => {
    expect(DEFAULT_SETTINGS.pace).toBe('easy');
    expect(DEFAULT_SETTINGS.assists).toBe('full');
    for (const p of PACES) expect(paceFactor(p)).toBeLessThan(1);
  });

  it('lets the player choose how often race incidents happen', () => {
    expect(DEFAULT_SETTINGS.incidents).toBe('normal');
    expect(INCIDENT_META.map((d) => d.id)).toEqual(['low', 'normal', 'high', 'chaos']);
    for (const d of INCIDENT_META) expect(d.desc.length).toBeGreaterThan(10);
  });

  it('builds a full 22-car grid on every pace, deterministic per seed', () => {
    const track = buildTrack(TRACKS[0].id);
    for (const p of PACES) {
      const a = simulateStartingGrid(track, 'dry', p, 'seed-1');
      const b = simulateStartingGrid(track, 'dry', p, 'seed-1');
      expect(a.order).toHaveLength(22);
      expect(new Set(a.order).size).toBe(22);
      expect(a.order).toEqual(b.order);
      for (const id of a.order) expect(Number.isFinite(a.times[id])).toBe(true);
    }
  });
});

describe('qualifying plan', () => {
  it('plans laps for the 21 AI cars and skips the player', () => {
    const track = buildTrack(TRACKS[0].id);
    const ids = DRIVERS.map((d) => d.id);
    const plan = createQualiPlan(track, ids, 'dry', 'easy', 0, 150, 'seed-1', ids[0]);
    expect(plan).toHaveLength(21);
    expect(plan.some((p) => p.driverId === ids[0])).toBe(false);
    for (const p of plan) {
      expect(p.attempts.length).toBeGreaterThanOrEqual(2);
      expect(Number.isFinite(p.best)).toBe(true);
    }
  });
});

describe('points and formatting', () => {
  it('scores the top ten and the sprint top eight', () => {
    expect(Array.from({ length: 11 }, (_, i) => pointsForPosition(i + 1))).toEqual([25, 18, 15, 12, 10, 8, 6, 4, 2, 1, 0]);
    expect(Array.from({ length: 9 }, (_, i) => pointsForPosition(i + 1, true))).toEqual([8, 7, 6, 5, 4, 3, 2, 1, 0]);
  });

  it('formats lap times', () => {
    expect(formatLapTime(83.456)).toBe('1:23.456');
    expect(formatLapTime(null)).toBe('—');
  });
});

describe('jump-start rulebook', () => {
  it('gives a time penalty for an early start under every rule set', () => {
    for (const id of STRICTNESS_ORDER) {
      expect(RULES[id].falseStartPenalty).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('legal notice', () => {
  it('covers trademarks, privacy, storage and online data rules', () => {
    const html = legalMarkup();
    expect(LEGAL_VERSION).toBeTruthy();
    for (const needle of ['not affiliated', 'Privacy', 'Firebase', 'superformula.save.v1', 'superformula.verify.v1', '10-minute', 'Cookies']) {
      expect(html.toLowerCase()).toContain(needle.toLowerCase());
    }
  });
});
