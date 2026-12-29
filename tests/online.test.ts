import { describe, it, expect } from 'vitest';
import { newRoomCode, normalizeRoomCode } from '../src/net/online';
import { VERIFY_MINUTES, verificationSecondsLeft } from '../src/net/auth';
import { trackTimeResultMarkup, onlineResultsMarkup } from '../src/ui/extraOverlays';
import { menuMarkup } from '../src/ui/menuPage';
import { DEFAULT_SAVE } from '../src/core/storage';
import { TRACK_MAP } from '../src/data/tracks';
import { preRaceMarkup, pauseMarkup } from '../src/ui/overlays';

describe('online room codes', () => {
  it('makes 5-letter codes without look-alike letters', () => {
    for (let i = 0; i < 50; i++) {
      const code = newRoomCode();
      expect(code).toHaveLength(5);
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
      expect(code).not.toMatch(/[IO01]/);
    }
  });
  it('normalizes typed codes and keeps the first 5 characters', () => {
    expect(normalizeRoomCode('ab-c 12xyz')).toBe('ABC12');
    expect(normalizeRoomCode('  hello  ')).toBe('HELLO');
  });
});

describe('email verification window', () => {
  it('lasts 10 minutes and reaches zero after it', () => {
    expect(VERIFY_MINUTES).toBe(10);
    const start = Date.now();
    expect(verificationSecondsLeft({ email: 'a@b.c', sentAt: start })).toBeGreaterThan(597);
    expect(verificationSecondsLeft({ email: 'a@b.c', sentAt: start })).toBeLessThanOrEqual(600);
    expect(verificationSecondsLeft({ email: 'a@b.c', sentAt: start - 599_500 })).toBeLessThanOrEqual(1);
    expect(verificationSecondsLeft({ email: 'a@b.c', sentAt: start - 610_000 })).toBe(0);
  });
});

describe('menu and new result screens', () => {
  it('shows login or the username, plus Track Time and Online Race buttons', () => {
    const guest = menuMarkup(DEFAULT_SAVE, { username: null, configured: true });
    expect(guest).toContain('btn-tracktime');
    expect(guest).toContain('btn-online');
    expect(guest).toContain('btn-account');
    expect(guest).toContain('LOG IN');
    const user = menuMarkup(DEFAULT_SAVE, { username: 'Max_99', configured: true });
    expect(user).toContain('Max_99');
    expect(user).not.toContain('>LOG IN<');
  });
  it('Track Time result names the leaderboard and shows lap or empty state', () => {
    const track = TRACK_MAP.australia;
    const saved = trackTimeResultMarkup({
      track, driverId: 'antonelli', bestLap: 81.234, raceTime: 250, newPersonalBest: true, loggedIn: true, configured: true,
      lapLog: [
        { lap: 1, time: 81.234, valid: true, note: '' },
        { lap: 2, time: null, valid: false, note: 'LAP TIME NOT POSSIBLE' },
      ],
    });
    expect(saved).toContain('1:21.234');
    expect(saved).toContain('Saving your best lap to the Track Time leaderboard');
    expect(saved).toContain('LAP TIMES');
    expect(saved).toContain('LAP 2');
    expect(saved).toContain('NOT COUNTED');
    expect(saved).toContain('LAP TIME NOT POSSIBLE');
    expect(saved).not.toContain('Total run time');
    const empty = trackTimeResultMarkup({ track, driverId: 'antonelli', bestLap: null, raceTime: 250, newPersonalBest: false, loggedIn: true, configured: true });
    expect(empty).toContain('No clean lap to post');
    const guest = trackTimeResultMarkup({ track, driverId: 'antonelli', bestLap: 81.234, raceTime: 250, newPersonalBest: false, loggedIn: false, configured: true });
    expect(guest).toContain('data-action="tt-login"');
  });
  it('Track Time free driving uses soft tyres, no lap limit and an end-run button', () => {
    const track = TRACK_MAP.australia;
    const pre = preRaceMarkup({
      track, sessionLabel: 'TRACK TIME', grid: ['antonelli'], playerDriverId: 'antonelli', weather: 'dry',
      laps: 0, sprint: true, mandatoryPit: false, startTyre: 'S',
      strictness: DEFAULT_SAVE.settings.strictness, pace: DEFAULT_SAVE.settings.pace, assists: DEFAULT_SAVE.settings.assists,
      context: 'standalone', gridSource: 'simulated qualifying', freeDrive: true,
    });
    expect(pre).toContain('Free driving');
    expect(pre).not.toContain('3 laps');
    expect(pre).toContain('Soft tyres only');
    expect(pre).not.toContain('data-tyre="M"');
    expect(pre).not.toContain('data-tyre="H"');

    const pause = pauseMarkup({
      track, mode: 'race', sessionLabel: 'TRACK TIME', position: 1, lap: 2, lapsTotal: 0,
      remainingTime: 0, phase: 'racing', settings: DEFAULT_SAVE.settings, context: 'standalone',
      allowRestart: true, freeDrive: true,
    });
    expect(pause).toContain('data-action="finish-free-drive"');
    expect(pause).toContain('End run');
    expect(pause).not.toContain('End run &amp; save lap');
    expect(pause).not.toContain('Retire from race');
    expect(pause).not.toContain('data-action="restart-session"');
  });
  it('online results show usernames and keep the Track Time leaderboard separate', () => {
    const html = onlineResultsMarkup({
      track: TRACK_MAP.italy,
      laps: 3,
      myBest: 82.1,
      myPosition: 2,
      rows: [
        { rank: 1, userId: 'u1', username: 'Alice', driverId: 'leclerc', bestLap: 81.5, finishTime: 250.2, lapsCompleted: 3, retired: false, finished: true, isMe: false },
        { rank: 2, userId: 'u2', username: '<Bob>', driverId: 'antonelli', bestLap: 82.1, finishTime: 251.4, lapsCompleted: 3, retired: false, finished: true, isMe: true },
        { rank: 3, userId: 'u3', username: 'Cara', driverId: 'verstappen', bestLap: null, finishTime: null, lapsCompleted: 1, retired: true, finished: false, isMe: false },
      ],
    });
    expect(html).toContain('Alice');
    expect(html).toContain('&lt;Bob&gt;');
    expect(html).toContain('DNF');
    expect(html).toContain('not added to the Track Time leaderboard');
    expect(html).not.toContain('<Bob>');
  });
});
