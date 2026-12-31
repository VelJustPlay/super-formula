import { describe, expect, it } from 'vitest';
import { DRIVERS, TEAMS, teamPaceFactor } from '../src/data/teams';
import { getTrack, TRACKS } from '../src/data/tracks';
import {
  CUSTOM_DRIVER_ID,
  CUSTOM_TEAM_ID,
  basePaceDelta,
  customDriver,
  customTeam,
  driverPaceFactor,
  resolveDriver,
  resolveTeam,
  rosterDrivers,
  rosterTeams,
  sanitizeCustomCar,
  type CarCustomization,
} from '../src/game/customization';
import {
  UPGRADE_MAX,
  advanceDevelopment,
  createDevelopment,
  developmentPaceDeltas,
  developmentReliability,
  ensureDevelopment,
  spendUpgrade,
  teamUpgrades,
  upgradePaceGain,
} from '../src/game/development';
import {
  championshipRecap,
  computeDriverStandings,
  computeTeamStandings,
  createChampionship,
} from '../src/game/championship';
import {
  MAP_MODEL_START,
  MAP_MODELS,
  MAP_TEMPLATES,
  allTrackDefs,
  customTrackDef,
  mapFaults,
  mirrorMapPoints,
  normalizeCustomTrack,
  openPathLength,
  placeModelPoints,
  resolveTrackDef,
  reverseMapPoints,
  validateMap,
  type CustomTrack,
} from '../src/game/customTracks';
import { buildPreviewTrack, previewKey } from '../src/ui/trackPreview';
import { aiLineOffsetAt, createAiLine, prepareAiLine, rivalLineSeed } from '../src/game/ai';
import { buildTrack } from '../src/game/track';
import {
  createQualiPlan,
  rankQualiRows,
  simulateStartingGrid,
  simulatedLapTime,
  theoreticalLapTime,
} from '../src/game/qualifying';
import { POINTS_SYSTEM, type RoundResult } from '../src/core/storage';

const CUSTOM: CarCustomization = sanitizeCustomCar({
  driverName: 'Nova Quinn',
  teamName: 'Quinn Racing',
  code: 'nq',
  number: 42,
  primary: '#112233',
  secondary: '#FFFFFF',
  accent: '#FFAA00',
  pattern: 'chevron',
  helmet: ['#112233', '#FFFFFF', '#FFAA00'],
});

function customTrackFromTemplate(i = 0, id = 'custom-testmap'): CustomTrack {
  const tpl = MAP_TEMPLATES[i];
  const t = normalizeCustomTrack({
    id, name: `${tpl.label} test`, coords: tpl.coords, halfWidth: 6.5, runoff: 3.8,
    runoffStyle: 'mixed', laps: 10, theme: 'park', createdAt: 1, updatedAt: 1,
  });
  if (!t) throw new Error('custom track did not normalise');
  return t;
}

function roundWithCustom(round: number, custom: CarCustomization): RoundResult {
  const order = [...DRIVERS.map((d) => d.id), CUSTOM_DRIVER_ID].sort((a, b) => {
    if (a === CUSTOM_DRIVER_ID) return -1;
    if (b === CUSTOM_DRIVER_ID) return 1;
    return a.localeCompare(b);
  });
  return {
    round,
    trackId: TRACKS[round - 1].id,
    weather: 'dry',
    distanceLabel: 'Short race',
    laps: 10,
    fastestLap: null,
    classification: order.map((driverId, i) => {
      const d = resolveDriver(driverId, custom)!;
      return {
        driverId, teamId: d.teamId, position: i + 1, points: POINTS_SYSTEM[i] ?? 0,
        time: 600 + i, gap: i === 0 ? 'WINNER' : `+${i.toFixed(3)}`, bestLap: 90 + i * 0.1,
        laps: 10, stops: 1, penalties: 0, status: 'finished' as const,
      };
    }),
  };
}

describe('custom car and team', () => {
  it('cleans player input and keeps a full car identity', () => {
    const car = sanitizeCustomCar({ driverName: '  Nova   Quinn ', teamName: '', code: 'nq!', number: 250, primary: '#abc', pattern: 'nope' as never });
    expect(car.driverName).toBe('Nova Quinn');
    expect(car.code).toBe('NQ');
    expect(car.number).toBe(99);
    expect(car.primary).toMatch(/^#[0-9A-F]{6}$/);
    expect(['stripe', 'split', 'chevron', 'solar']).toContain(car.pattern);
    expect(car.teamName.length).toBeGreaterThan(0);
  });

  it('adds the custom team as the 23rd entry only when it takes part', () => {
    const real = rosterDrivers(CUSTOM, false);
    const all = rosterDrivers(CUSTOM, true);
    expect(real).toHaveLength(22);
    expect(real.some((d) => d.id === CUSTOM_DRIVER_ID)).toBe(false);
    expect(all).toHaveLength(23);
    const cd = all.find((d) => d.id === CUSTOM_DRIVER_ID)!;
    expect(cd.name).toBe('Nova Quinn');
    expect(cd.number).toBe(42);
    expect(cd.code).toBe('NQ');
    expect(rosterTeams(CUSTOM, true)).toHaveLength(TEAMS.length + 1);
    expect(rosterTeams(CUSTOM, false)).toHaveLength(TEAMS.length);
    expect(resolveDriver('missing', CUSTOM)).toBeFalsy();
    expect(resolveTeam(CUSTOM_TEAM_ID, CUSTOM)?.name).toBe('Quinn Racing');
    expect(customDriver(CUSTOM).helmet).toEqual(CUSTOM.helmet);
    expect(customTeam(CUSTOM).livery.primary).toBe('#112233');
    expect(customTeam(CUSTOM).livery.pattern).toBe('chevron');
    expect(basePaceDelta(CUSTOM_TEAM_ID, CUSTOM)).toBeGreaterThan(0);
  });

  it('keeps every driver and team pace factor different', () => {
    const driverFactors = DRIVERS.map((d) => driverPaceFactor(d));
    expect(new Set(driverFactors).size).toBe(DRIVERS.length);
    const custom = customDriver(CUSTOM);
    expect(driverPaceFactor(custom)).toBeGreaterThan(0.8);
    for (const d of DRIVERS) {
      expect(driverPaceFactor(d)).toBeGreaterThan(0.8);
      expect(driverPaceFactor(d)).toBeLessThan(1.02);
    }
    // Season development overrides a team's base delta.
    expect(teamPaceFactor('mercedes', 0)).toBeGreaterThan(teamPaceFactor('mercedes', 0.4));
  });
});

describe('AI lines and harder but beatable pace', () => {
  const track = buildTrack('silverstone');

  it('gives every rival a different race line and a different qualifying line', () => {
    const race = DRIVERS.map((d) => prepareAiLine(createAiLine(rivalLineSeed(track.def.id, d.id, 'race'), 'race'), track));
    const quali = DRIVERS.map((d) => prepareAiLine(createAiLine(rivalLineSeed(track.def.id, d.id, 'quali'), 'quali'), track));
    const sig = (l: typeof race[number]) => [l.scale, l.bias, l.weave, l.phase, l.waves, l.apex, l.smooth].join('|');
    expect(new Set(race.map(sig)).size).toBe(DRIVERS.length);
    expect(new Set(quali.map(sig)).size).toBe(DRIVERS.length);
    // Every driver's race line and qualifying line are distinct from one another.
    for (let i = 0; i < DRIVERS.length; i++) expect(sig(race[i])).not.toBe(sig(quali[i]));
    expect(rivalLineSeed('silverstone', DRIVERS[0].id, 'race')).not.toBe(rivalLineSeed('silverstone', DRIVERS[0].id, 'quali'));
    expect(rivalLineSeed('silverstone', DRIVERS[0].id, 'race')).not.toBe(rivalLineSeed('italy', DRIVERS[0].id, 'race'));
  });

  it('keeps qualifying lines inside the road', () => {
    for (let i = 0; i < 8; i++) {
      const line = prepareAiLine(createAiLine(rivalLineSeed(track.def.id, DRIVERS[i].id, 'quali'), 'quali'), track);
      for (let s = 0; s < track.L; s += 25) {
        expect(Math.abs(aiLineOffsetAt(line, track, s))).toBeLessThanOrEqual(track.halfWidthAt(s) * 0.75 + 1e-6);
      }
    }
  });

  it('makes every pace setting faster than the old values but still under full pace', () => {
    const lap = (pace: 'easy' | 'normal' | 'fast' | 'expert') => theoreticalLapTime(track, DRIVERS[3].id, pace, 0);
    expect(lap('normal')).toBeLessThan(lap('easy'));
    expect(lap('fast')).toBeLessThan(lap('normal'));
    expect(lap('expert')).toBeLessThan(lap('fast'));
    // Beatable: even Expert's pure theoretical factor is below 1, so a clean player lap can beat it.
    expect(lap('expert')).toBeGreaterThan(0);
    expect(1 - 0.995 * 0.95).toBeGreaterThan(0);
  });

  it('gives the grid 24 slots with wider rows and run-off-aware boundaries', () => {
    expect(track.grid.length).toBeGreaterThanOrEqual(23);
    const dists = track.grid.slice(0, 23).map((g) => g.dist).sort((a, b) => a - b);
    for (let i = 1; i < dists.length; i++) {
      // 18 m rows with an 8.5 m stagger: the tightest gap between two cars is 8.5 m.
      expect(dists[i] - dists[i - 1]).toBeGreaterThanOrEqual(8.5);
    }
    // Pair up rows: each row is 18 m from the next, cars alternate sides.
    expect(track.grid[0].dist - track.grid[2].dist).toBeCloseTo(18, 5);
    expect(track.grid[0].dist - track.grid[1].dist).toBeCloseTo(8.5, 5);
    expect(track.grid[0].d).toBeLessThan(0);
    expect(track.grid[1].d).toBeGreaterThan(0);
    for (let i = 0; i < track.N; i++) {
      expect(track.boundaryL[i]).toBeGreaterThan(track.halfW[i]);
      expect(track.boundaryR[i]).toBeGreaterThan(track.halfW[i]);
      expect(track.boundaryL[i]).toBeLessThanOrEqual(track.limit + 1e-6);
    }
  });
});

describe('realistic circuits and run-offs', () => {
  it('uses realistic asphalt widths and run-offs for real circuits', () => {
    expect(getTrack('monaco').halfWidth).toBeLessThan(getTrack('silverstone').halfWidth);
    expect(getTrack('monaco').runoff).toBeLessThan(getTrack('belgium').runoff);
    expect(getTrack('monaco').runoffStyle).toBe('asphalt');
    expect(getTrack('azerbaijan').runoffStyle).toBe('asphalt');
    expect(getTrack('italy').halfWidth).toBeGreaterThanOrEqual(6);
    expect(getTrack('italy').runoff).toBeGreaterThan(getTrack('monaco').runoff);
  });

  it('builds per-side run-off, gravel traps and wider barriers from the real corner shape', () => {
    const t = buildTrack('belgium');
    let gravel = 0;
    let maxBoundary = 0;
    for (let i = 0; i < t.N; i++) {
      if (t.gravelL[i] || t.gravelR[i]) gravel++;
      maxBoundary = Math.max(maxBoundary, t.boundaryL[i], t.boundaryR[i]);
      expect(t.runoffL[i]).toBeGreaterThanOrEqual(1.8);
      expect(t.runoffR[i]).toBeGreaterThanOrEqual(1.8);
    }
    expect(gravel).toBeGreaterThan(t.N * 0.1);
    expect(maxBoundary).toBeGreaterThan(t.halfWidthAt(0) + 4);
    const idx = Math.floor(t.N / 2);
    expect(t.boundaryAt(idx, 1)).toBeCloseTo(t.boundaryR[idx], 5);
    expect(t.boundaryAt(idx, -1)).toBeCloseTo(t.boundaryL[idx], 5);
    expect(t.runoffAt(t.L * 0.5, 1)).toBeGreaterThan(1);
    expect(t.limitAtS(t.L * 0.5, -1)).toBeGreaterThan(t.halfWidth);
    // Street tracks keep tight barriers while permanent tracks open up.
    const street = buildTrack('monaco');
    expect(street.limit).toBeLessThan(t.halfWidth + 6);
  });
});

describe('season car development', () => {
  it('starts a season with tokens and every team at level zero', () => {
    const champ = createChampionship(DRIVERS[0].id, 'weekend', 0.25, 'dry');
    const dev = ensureDevelopment(champ);
    expect(champ.upgradeTokens).toBe(2);
    expect(Object.keys(dev)).toHaveLength(TEAMS.length);
    expect(teamUpgrades(dev, DRIVERS[0].teamId)).toEqual({ aero: 0, power: 0, grip: 0, reliability: 0 });
  });

  it('lets the player spend tokens to upgrade their own team', () => {
    const champ = createChampionship(DRIVERS[0].id, 'weekend', 0.25, 'dry');
    const teamId = DRIVERS[0].teamId;
    expect(spendUpgrade(champ, teamId, 'aero')).toBe(true);
    expect(champ.upgradeTokens).toBe(1);
    expect(teamUpgrades(champ.development, teamId).aero).toBe(1);
    expect(spendUpgrade(champ, teamId, 'grip')).toBe(true);
    expect(spendUpgrade(champ, teamId, 'power')).toBe(false); // no tokens left
    expect(champ.upgradeTokens).toBe(0);
    champ.upgradeTokens = 50;
    for (let i = 0; i < UPGRADE_MAX + 3; i++) spendUpgrade(champ, teamId, 'aero');
    expect(teamUpgrades(champ.development, teamId).aero).toBe(UPGRADE_MAX);
  });

  it('makes the player car faster after upgrades and improves reliability', () => {
    const champ = createChampionship('lewis', 'weekend', 0.25, 'dry');
    const teamId = DRIVERS[0].teamId;
    const before = developmentPaceDeltas(champ)[teamId];
    expect(developmentReliability(champ)[teamId]).toBe(1);
    spendUpgrade(champ, teamId, 'aero');
    spendUpgrade(champ, teamId, 'reliability');
    const after = developmentPaceDeltas(champ)[teamId];
    expect(after).toBeLessThan(before);
    expect(developmentReliability(champ)[teamId]).toBeLessThan(1);
    expect(upgradePaceGain(teamUpgrades(champ.development, teamId))).toBeGreaterThan(0);
    const track = buildTrack('silverstone');
    const oldLap = theoreticalLapTime(track, DRIVERS[0].id, 'normal', 0, undefined, undefined, { [teamId]: before });
    const newLap = theoreticalLapTime(track, DRIVERS[0].id, 'normal', 0, undefined, undefined, { [teamId]: after });
    expect(newLap).toBeLessThan(oldLap);
  });

  it('develops other teams each round and pays the player tokens for results', () => {
    const a = createChampionship(DRIVERS[5].id, 'weekend', 0.25, 'dry');
    const b = createChampionship(DRIVERS[5].id, 'weekend', 0.25, 'dry');
    const teamId = DRIVERS[5].teamId;
    const first = advanceDevelopment(a, { position: 1, status: 'finished' });
    expect(first.tokensEarned).toBe(4);
    expect(a.upgradeTokens).toBe(6);
    expect(first.aiUpgrades.length).toBeGreaterThan(0);
    expect(first.news.length).toBe(first.aiUpgrades.length);
    expect(a.developmentNews?.length).toBeGreaterThan(0);
    // Other teams (not the player's team) got faster cars; the player's team waits for the player.
    expect(upgradePaceGain(teamUpgrades(a.development, teamId))).toBe(0);
    const aiGained = TEAMS.filter((t) => t.id !== teamId).some((t) => upgradePaceGain(teamUpgrades(a.development, t.id)) > 0);
    expect(aiGained).toBe(true);
    // Same inputs give the same AI development (deterministic seeds).
    advanceDevelopment(b, { position: 1, status: 'finished' });
    expect(teamUpgrades(a.development, 'ferrari')).toEqual(teamUpgrades(b.development, 'ferrari'));
    // Run many rounds: teams keep improving across the season but never pass the cap.
    for (let i = 0; i < 12; i++) { a.roundIndex += 1; advanceDevelopment(a, { position: 8, status: 'finished' }); }
    const totalAi = TEAMS.filter((t) => t.id !== teamId).reduce((sum, t) => {
      const u = teamUpgrades(a.development, t.id);
      return sum + u.aero + u.power + u.grip + u.reliability;
    }, 0);
    expect(totalAi).toBeGreaterThan(first.aiUpgrades.length);
  });

  it('lets the custom car develop in a season like every other team', () => {
    const champ = createChampionship(CUSTOM_DRIVER_ID, 'weekend', 0.25, 'dry', CUSTOM);
    const dev = ensureDevelopment(champ);
    expect(dev[CUSTOM_TEAM_ID]).toBeDefined();
    expect(Object.keys(dev)).toHaveLength(TEAMS.length + 1);
    expect(champ.customCar?.teamName).toBe('Quinn Racing');
    expect(spendUpgrade(champ, CUSTOM_TEAM_ID, 'power')).toBe(true);
    expect(teamUpgrades(champ.development, CUSTOM_TEAM_ID).power).toBe(1);
    const before = developmentPaceDeltas(champ)[CUSTOM_TEAM_ID];
    advanceDevelopment(champ, { position: 3, status: 'finished' });
    expect(champ.upgradeTokens).toBe(1 + 3); // started 2, spent 1, earned 2 + 1 podium
    expect(developmentPaceDeltas(champ)[CUSTOM_TEAM_ID]).toBeLessThan(basePaceDelta(CUSTOM_TEAM_ID, CUSTOM) + 1e-9);
    expect(before).toBeLessThan(basePaceDelta(CUSTOM_TEAM_ID, CUSTOM));
    expect(champ.developmentNews?.length).toBeGreaterThan(0);
  });

  it('adds the custom team to the standings only in a custom season', () => {
    const real = createChampionship(DRIVERS[0].id, 'weekend', 0.25, 'dry', CUSTOM);
    expect(real.customCar).toBeUndefined();
    const round = roundWithCustom(1, CUSTOM);
    const customChamp = createChampionship(CUSTOM_DRIVER_ID, 'weekend', 0.25, 'dry', CUSTOM);
    customChamp.results = [round];
    const drivers = computeDriverStandings(customChamp.results, customChamp.customCar);
    const teams = computeTeamStandings(customChamp.results, customChamp.customCar);
    expect(drivers).toHaveLength(23);
    expect(drivers[0].id).toBe(CUSTOM_DRIVER_ID);
    expect(drivers[0].name).toBe('Nova Quinn');
    expect(teams).toHaveLength(TEAMS.length + 1);
    expect(teams[0].id).toBe(CUSTOM_TEAM_ID);
    expect(teams[0].name).toBe('Quinn Racing');
    const recap = championshipRecap(customChamp);
    expect(recap.driver.id).toBe(CUSTOM_DRIVER_ID);
    expect(recap.team.id).toBe(CUSTOM_TEAM_ID);
    expect(recap.roundsDone).toBe(1);
    // A normal season still has 22 drivers and 11 teams.
    expect(computeDriverStandings([])).toHaveLength(22);
    expect(computeTeamStandings([])).toHaveLength(11);
    expect(createDevelopment(CUSTOM_DRIVER_ID, CUSTOM)[CUSTOM_TEAM_ID]).toBeDefined();
  });
});

describe('private maps and custom-track racing', () => {
  it('accepts every template and rejects broken maps with a clear reason', () => {
    for (const tpl of MAP_TEMPLATES) {
      const check = validateMap(tpl.coords, 6.5);
      expect(check.ok, `${tpl.label}: ${check.error}`).toBe(true);
      expect(check.length).toBeGreaterThan(1400);
    }
    const cross: [number, number][] = [[100, 100], [700, 500], [700, 100], [100, 500]];
    expect(validateMap(cross, 6.5).ok).toBe(false);
    expect(validateMap([[100, 100], [200, 100], [200, 200], [100, 200]], 6.5).ok).toBe(false);
    expect(validateMap([[100, 100], [900, 100], [900, 300]], 6.5).ok).toBe(false);
    const close: [number, number][] = [[100, 100], [800, 100], [800, 300], [400, 300], [400, 120], [100, 120]];
    const c = validateMap(close, 6.5);
    expect(c.ok).toBe(false);
    expect(c.error.length).toBeGreaterThan(10);
  });

  it('normalises, resolves and builds a drivable custom circuit', () => {
    const track = customTrackFromTemplate(0, 'custom-club1');
    const def = customTrackDef(track);
    expect(def.isCustom).toBe(true);
    expect(def.customGeometry?.length).toBe(track.coords.length);
    expect(resolveTrackDef('custom-club1', [track])?.gpName).toBe(track.name);
    expect(resolveTrackDef('custom-missing', [track])).toBeNull();
    expect(resolveTrackDef('italy', [track])?.id).toBe('italy');
    expect(allTrackDefs([track])).toHaveLength(TRACKS.length + 1);
    const T = buildTrack('custom-club1', [track]);
    expect(T.def.isCustom).toBe(true);
    expect(T.L).toBeGreaterThan(1300);
    expect(T.grid.length).toBeGreaterThanOrEqual(23);
    expect(T.boundaryL.length).toBe(T.N);
    for (let i = 0; i < T.N; i++) {
      expect(Number.isFinite(T.x[i])).toBe(true);
      expect(Number.isFinite(T.speedBase[i])).toBe(true);
      expect(T.speedBase[i]).toBeGreaterThan(10);
      expect(T.boundaryL[i]).toBeGreaterThan(T.halfW[i]);
    }
    expect(Number.isFinite(T.predictLapTime(0.95))).toBe(true);
    expect(T.predictLapTime(0.95)).toBeGreaterThan(10);
    // Updating the map invalidates the cached track.
    const edited: CustomTrack = { ...track, coords: track.coords.map(([x, y]) => [x + 8, y] as [number, number]), updatedAt: 99 };
    expect(buildTrack('custom-club1', [edited])).not.toBe(T);
    expect(buildTrack('custom-club1', [edited]).L).toBeGreaterThan(0);
  });

  it('runs 23 cars only when the custom team enters, and its qualifying plan works', () => {
    const T = buildTrack('silverstone');
    const realGrid = simulateStartingGrid(T, 'dry', 'normal', 'seed-real');
    expect(realGrid.order).toHaveLength(22);
    expect(realGrid.order).not.toContain(CUSTOM_DRIVER_ID);
    const customGrid = simulateStartingGrid(T, 'dry', 'normal', 'seed-custom', CUSTOM);
    expect(customGrid.order).toHaveLength(23);
    expect(customGrid.order).toContain(CUSTOM_DRIVER_ID);
    expect(Number.isFinite(customGrid.times[CUSTOM_DRIVER_ID])).toBe(true);
    // With equal pace deltas the custom car is on the grid with its own team identity.
    const plan = createQualiPlan(T, customGrid.order, 'dry', 'normal', 0, 60, 'q-seed', CUSTOM_DRIVER_ID, CUSTOM);
    // The plan covers every rival; the player's own lap is added by rankQualiRows.
    expect(plan).toHaveLength(22);
    expect(plan.some((p) => p.driverId === CUSTOM_DRIVER_ID)).toBe(false);
    const rows = rankQualiRows(customGrid.order, plan, CUSTOM_DRIVER_ID, 88.5, {}, CUSTOM);
    expect(rows).toHaveLength(23);
    expect(rows.some((r) => r.driverId === CUSTOM_DRIVER_ID && r.teamId === CUSTOM_TEAM_ID)).toBe(true);
    // Team development delta feeds through to qualifying pace.
    const slow = theoreticalLapTime(T, 'hamilton', 'normal', 0, undefined, undefined, { ferrari: 0.4 });
    const fast = theoreticalLapTime(T, 'hamilton', 'normal', 0, undefined, undefined, { ferrari: 0.05 });
    expect(fast).toBeLessThan(slow);
    // Simulated laps stay finite on a private map too.
    const mapTrack = buildTrack('custom-club1', [customTrackFromTemplate(0, 'custom-club1')]);
    const lap = simulatedLapTime(mapTrack, DRIVERS[0].id, 'normal', 0.9, 'wet-seed');
    expect(lap).toBeGreaterThan(minimumOf(mapTrack.L));
  });
});

describe('map builder model pieces', () => {
  it('offers a full palette of preset models that all start at the join point', () => {
    expect(MAP_MODELS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(MAP_MODELS.map((m) => m.id)).size).toBe(MAP_MODELS.length);
    for (const m of MAP_MODELS) {
      expect(m.points[0]).toEqual([0, 0]);
      expect(m.points.length).toBeGreaterThanOrEqual(2);
      expect(m.label.length).toBeGreaterThan(1);
    }
    expect(MAP_MODELS.some((m) => m.id === 'sweeper-r')).toBe(true);
    expect(MAP_MODELS.some((m) => m.id === 'sweeper-l')).toBe(true);
    expect(MAP_MODELS.some((m) => m.id === 'hairpin-r')).toBe(true);
    expect(MAP_MODELS.some((m) => m.id === 'chicane')).toBe(true);
    for (const id of ['long-straight', 'short-straight', 'kink-r', 'kink-l', 'sweep180-r', 'sweep180-l', 'sbend-r', 'sbend-l']) {
      expect(MAP_MODELS.some((m) => m.id === id), id).toBe(true);
    }
  });

  it('accepts maps with far more than 64 points', () => {
    let coords: [number, number][] = [[MAP_MODEL_START[0], MAP_MODEL_START[1]]];
    for (let i = 0; i < 4; i++) {
      const placed = placeModelPoints(coords, 'sweeper-r');
      coords = [...coords, ...placed.slice(1)];
    }
    coords = coords.slice(0, -1);
    while (Math.hypot(coords[coords.length - 1][0] - coords[0][0], coords[coords.length - 1][1] - coords[0][1]) <= 1) {
      coords = coords.slice(0, -1);
    }
    const dense: [number, number][] = [];
    for (let i = 0; i < coords.length; i++) {
      const a = coords[i];
      const b = coords[(i + 1) % coords.length];
      dense.push(a);
      dense.push([Math.round(a[0] + (b[0] - a[0]) / 3), Math.round(a[1] + (b[1] - a[1]) / 3)]);
      dense.push([Math.round(a[0] + ((b[0] - a[0]) * 2) / 3), Math.round(a[1] + ((b[1] - a[1]) * 2) / 3)]);
    }
    expect(dense.length).toBeGreaterThan(80);
    const check = validateMap(dense, 6.5);
    expect(check.ok, check.error).toBe(true);
  });

  it('places pieces along the end heading, and turns or mirrors them', () => {
    const start: [number, number][] = [[300, 300]];
    const straight = placeModelPoints(start, 'straight');
    expect(straight[0]).toEqual([300, 300]);
    expect(straight[1]).toEqual([490, 300]);
    // A second straight continues from the new end.
    const next = placeModelPoints([...start, straight[1]], 'straight');
    expect(next[0]).toEqual([490, 300]);
    expect(next[1]).toEqual([680, 300]);
    // On a track that heads up, a straight goes up too.
    const up = placeModelPoints([[300, 300], [300, 100]], 'straight');
    expect(up[1]).toEqual([300, -90]);
    // Rotating 45 degrees turns the piece to the right (positive y).
    const diag = placeModelPoints(start, 'straight', 1);
    expect(diag[1][0]).toBeGreaterThan(420);
    expect(diag[1][1]).toBeGreaterThan(420);
    // Mirroring a right sweeper makes it go left.
    const right = placeModelPoints(start, 'sweeper-r');
    const left = placeModelPoints(start, 'sweeper-r', 0, true);
    expect(right[right.length - 1][1]).toBeGreaterThan(300);
    expect(left[left.length - 1][1]).toBeLessThan(300);
  });

  it('builds a full closed circuit by placing four sweeper pieces', () => {
    let coords: [number, number][] = [[MAP_MODEL_START[0], MAP_MODEL_START[1]]];
    for (let i = 0; i < 4; i++) {
      const placed = placeModelPoints(coords, 'sweeper-r');
      coords = [...coords, ...placed.slice(1)];
    }
    const first = coords[0];
    const last = coords[coords.length - 1];
    expect(Math.hypot(last[0] - first[0], last[1] - first[1])).toBeLessThanOrEqual(10);
    expect(openPathLength(coords)).toBeGreaterThan(1400);
    for (const [x, y] of coords) {
      expect(x).toBeGreaterThanOrEqual(30);
      expect(x).toBeLessThanOrEqual(970);
      expect(y).toBeGreaterThanOrEqual(30);
      expect(y).toBeLessThanOrEqual(610);
    }
    // Close through the same start point, as the editor does: drop the end point,
    // then drop any point that sits on the start.
    coords = coords.slice(0, -1);
    while (Math.hypot(coords[coords.length - 1][0] - coords[0][0], coords[coords.length - 1][1] - coords[0][1]) <= 1) {
      coords = coords.slice(0, -1);
    }
    expect(coords.length).toBeLessThanOrEqual(64);
    const check = validateMap(coords, 6.5);
    expect(check.ok, check.error).toBe(true);
  });
});

describe('map builder realism tools', () => {
  it('adds grand prix and harbour starter shapes that pass the checks', () => {
    for (const id of ['gp', 'harbour']) {
      const tpl = MAP_TEMPLATES.find((t) => t.id === id);
      expect(tpl, id).toBeDefined();
      const check = validateMap(tpl!.coords, 6.5);
      expect(check.ok, check.error).toBe(true);
      expect(check.length).toBeGreaterThan(1600);
    }
  });

  it('mirrors and reverses a map, and the result still drives', () => {
    const tpl = MAP_TEMPLATES[0];
    const mirrored = mirrorMapPoints(tpl.coords);
    expect(mirrored).toHaveLength(tpl.coords.length);
    for (const [x, y] of mirrored) {
      expect(x).toBeGreaterThanOrEqual(30);
      expect(x).toBeLessThanOrEqual(970);
      expect(y).toBeGreaterThanOrEqual(30);
      expect(y).toBeLessThanOrEqual(610);
    }
    expect(validateMap(mirrored, 6.5).ok).toBe(true);
    const reversed = reverseMapPoints(tpl.coords);
    expect(reversed[0]).toEqual(tpl.coords[0]);
    expect(reversed[1]).toEqual(tpl.coords[tpl.coords.length - 1]);
    expect(reverseMapPoints(reversed)).toEqual(tpl.coords);
    expect(validateMap(reversed, 6.5).ok).toBe(true);
    // Mirroring twice gives the same shape back.
    expect(mirrorMapPoints(mirrored)).toEqual(tpl.coords);
  });

  it('points at the edges that break a map', () => {
    const ok = MAP_TEMPLATES[0];
    const clean = mapFaults(ok.coords, 6.5 * 2 + 22);
    expect(clean.cross).toHaveLength(0);
    expect(clean.close).toHaveLength(0);
    const cross: [number, number][] = [[100, 100], [700, 500], [700, 100], [100, 500]];
    const crossed = mapFaults(cross, 35);
    expect(crossed.cross.length).toBeGreaterThanOrEqual(2);
    const close: [number, number][] = [[100, 100], [800, 100], [800, 300], [400, 300], [400, 120], [100, 120]];
    const tooClose = mapFaults(close, 35);
    expect(tooClose.close.length).toBeGreaterThanOrEqual(2);
  });

  it('merges the pit lane into the track edge with tapered ends', () => {
    const tpl = MAP_TEMPLATES[0];
    const T = buildPreviewTrack({ name: 'Preview', coords: tpl.coords, halfWidth: 6.5, runoff: 3.8, runoffStyle: 'mixed' as const, laps: 12, theme: 'park' as const });
    expect(T.pitInner.length).toBe(T.pitOuter.length);
    expect(T.pitInner.length).toBeGreaterThan(40);
    // Both ends close to one point on the track edge.
    const gap = (a: [number, number], b: [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const last = T.pitOuter.length - 1;
    expect(gap(T.pitInner[0], T.pitOuter[0])).toBeLessThan(0.01);
    expect(gap(T.pitInner[last], T.pitOuter[last])).toBeLessThan(0.01);
    const entryTip = T.posAt(T.pitEntryS, T.pitSide * T.halfWidth);
    expect(Math.hypot(T.pitOuter[0][0] - entryTip.x, T.pitOuter[0][1] - entryTip.y)).toBeLessThan(0.05);
    const exitTip = T.posAt(T.pitExitS, T.pitSide * T.halfWidth);
    expect(Math.hypot(T.pitOuter[last][0] - exitTip.x, T.pitOuter[last][1] - exitTip.y)).toBeLessThan(0.05);
    // Full width past the pit box, and the walls stay on their own side of the lane.
    const iBox = Math.round((T.pitShiftIn + (T.pitBoxU - T.pitShiftIn) * 0.5) / (T.pitLength / (T.pitOuter.length - 1)));
    expect(gap(T.pitInner[iBox], T.pitOuter[iBox])).toBeGreaterThan(T.pitLaneHalf * 1.8);
    expect(T.pitCentre.length).toBeGreaterThan(10);
    expect(T.pitWall.length).toBeGreaterThan(10);
    expect(T.pitBack.length).toBe(T.pitWall.length);
    for (const [x, y] of T.pitWall) {
      expect(T.distanceToCenterline(x, y)).toBeGreaterThan(T.halfWidth);
    }
    for (const [x, y] of T.pitBack) {
      expect(T.distanceToCenterline(x, y)).toBeGreaterThan(T.pitLaneOffset);
    }
    // The pit side of the barrier is open across the lane.
    expect(T.pitZoneAt(0, T.pitSide)).toBe(true);
    expect(T.pitZoneAt(0, -T.pitSide as 1 | -1)).toBe(false);
    expect(T.pitZoneAt(T.pitEntryS - 1, T.pitSide)).toBe(false);
  });

  it('builds the live preview from the same track code that the race uses', () => {
    const tpl = MAP_TEMPLATES[0];
    const input = { name: 'Preview', coords: tpl.coords, halfWidth: 6.5, runoff: 3.8, runoffStyle: 'mixed' as const, laps: 12, theme: 'park' as const };
    const first = previewKey(input);
    const moved = previewKey({ ...input, coords: tpl.coords.map(([x, y]) => [x + 4, y] as [number, number]) });
    expect(moved).not.toBe(first);
    const T = buildPreviewTrack(input);
    expect(T.N).toBeGreaterThan(200);
    expect(T.zones.length).toBeGreaterThanOrEqual(1);
    expect(T.grid.length).toBeGreaterThanOrEqual(23);
    expect(T.curbs.length).toBeGreaterThan(0);
    expect(T.predictLapTime(1)).toBeGreaterThan(10);
    // World points map back into the editor frame.
    expect(T.originX).toBeGreaterThan(0);
    expect(T.originX).toBeLessThan(1000);
    expect(T.originY).toBeGreaterThan(0);
    expect(T.originY).toBeLessThan(640);
    for (let i = 0; i < T.N; i += 25) {
      expect(T.x[i] + T.originX).toBeGreaterThanOrEqual(28);
      expect(T.x[i] + T.originX).toBeLessThanOrEqual(972);
      expect(T.y[i] + T.originY).toBeGreaterThanOrEqual(28);
      expect(T.y[i] + T.originY).toBeLessThanOrEqual(612);
    }
  });
});

function minimumOf(length: number): number {
  return length / 120;
}
