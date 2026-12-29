import { describe, expect, it } from 'vitest';
import { GHOST_HZ, ghostPoseAt, isUsableGhost, packLapGhost } from '../src/game/ghost';

describe('Track Time ghost lap', () => {
  it('packs samples in a compact form and rejects bad ghosts', () => {
    const s = Array.from({ length: 11 }, (_, i) => i * 100);
    const d = Array.from({ length: 11 }, (_, i) => Math.sin(i) * 2);
    const g = packLapGhost(10.0004, GHOST_HZ, s, d);
    expect(g.time).toBe(10);
    expect(g.hz).toBe(10);
    expect(g.s[0]).toBe(0);
    expect(g.s[10]).toBe(1000);
    expect(isUsableGhost(g)).toBe(true);
    expect(isUsableGhost({ time: 0.5, hz: 10, s: [0, 10], d: [0, 0] })).toBe(false);
    expect(isUsableGhost({ time: 80, hz: 10, s: [0], d: [0] })).toBe(false);
    expect(isUsableGhost({ time: 80, hz: 10, s: [0, 10], d: [0] })).toBe(false);
    expect(isUsableGhost(null)).toBe(false);
  });

  it('replays the ghost on the track and waits at the line after its lap time', () => {
    const s = Array.from({ length: 21 }, (_, i) => i * 50);
    const d = Array.from({ length: 21 }, (_, i) => (i === 10 ? 1.5 : 0));
    const g = packLapGhost(2, 10, s, d);
    expect(ghostPoseAt(g, 0)).toEqual({ s: 0, d: 0 });
    const half = ghostPoseAt(g, 1);
    expect(half.s).toBe(500);
    expect(half.d).toBe(1.5);
    const quarter = ghostPoseAt(g, 0.25);
    expect(quarter.s).toBeGreaterThan(100);
    expect(quarter.s).toBeLessThan(160);
    expect(ghostPoseAt(g, 2).s).toBe(1000);
    expect(ghostPoseAt(g, 9).s).toBe(1000);
  });
});
