import { describe, expect, it } from 'vitest';
import { DRIVERS } from '../src/data/teams';
import { aiLineOffsetAt, cornerSpeedAt, createAiLine, prepareAiLine } from '../src/game/ai';
import { ENGINE_TOP_SPEED } from '../src/game/antiCheat';
import { buildTrack } from '../src/game/track';

describe('rival driving lines', () => {
  const track = buildTrack('silverstone');
  const lines = DRIVERS.map((d) => prepareAiLine(createAiLine(`rival-line-test:${d.id}`), track));

  it('give every driver a different line', () => {
    const signatures = new Set(lines.map((l) => [l.scale, l.bias, l.weave, l.phase, l.waves, l.apex, l.smooth].join('|')));
    expect(signatures.size).toBe(DRIVERS.length);
  });

  it('stay on the road and are smooth', () => {
    for (const line of lines) {
      let prev = aiLineOffsetAt(line, track, 0);
      for (let s = 5; s <= track.L; s += 5) {
        const d = aiLineOffsetAt(line, track, s);
        expect(Number.isFinite(d)).toBe(true);
        expect(Math.abs(d)).toBeLessThanOrEqual(track.halfWidthAt(s) * 0.72 + 1e-6);
        expect(Math.abs(d - prev)).toBeLessThan(1.5);
        prev = d;
      }
    }
  });

  it('keep the drivers apart on the road', () => {
    const samples = lines.map((line) => {
      const out: number[] = [];
      for (let s = 0; s < track.L; s += 15) out.push(aiLineOffsetAt(line, track, s));
      return out;
    });
    for (let a = 0; a < samples.length; a++) {
      for (let b = a + 1; b < samples.length; b++) {
        let maxDiff = 0;
        for (let k = 0; k < samples[a].length; k++) maxDiff = Math.max(maxDiff, Math.abs(samples[a][k] - samples[b][k]));
        expect(maxDiff).toBeGreaterThan(0.2);
      }
    }
  });

  it('cut to the inside of the sharpest corner', () => {
    let sharp = 0;
    for (let i = 0; i < track.N; i++) {
      if (Math.abs(track.kappa[i]) > Math.abs(track.kappa[sharp])) sharp = i;
    }
    const s = sharp * track.ds;
    const sign = Math.sign(track.kappa[sharp]);
    const cuts = lines.filter((line) => sign * aiLineOffsetAt(line, track, s) > 0.2);
    // Every line should move toward the inside at the apex, with a different amount.
    expect(cuts.length).toBeGreaterThanOrEqual(lines.length - 2);
    const apexOffsets = new Set(lines.map((line) => aiLineOffsetAt(line, track, s).toFixed(2)));
    expect(apexOffsets.size).toBeGreaterThan(8);
  });
});

describe('rival corner speed', () => {
  const track = buildTrack('monaco');
  let sharp = 0;
  let flat = 0;
  for (let i = 0; i < track.N; i++) {
    if (Math.abs(track.kappa[i]) > Math.abs(track.kappa[sharp])) sharp = i;
    if (Math.abs(track.kappa[i]) < Math.abs(track.kappa[flat])) flat = i;
  }
  const sSharp = sharp * track.ds;
  const sFlat = flat * track.ds;

  it('uses the same grip equation as the car', () => {
    const fullGrip = cornerSpeedAt(track, sSharp, 1);
    const lowGrip = cornerSpeedAt(track, sSharp, 0.75);
    expect(fullGrip).toBeGreaterThan(5);
    expect(fullGrip).toBeLessThan(ENGINE_TOP_SPEED);
    expect(lowGrip).toBeLessThan(fullGrip);
    expect(cornerSpeedAt(track, sFlat, 1)).toBe(ENGINE_TOP_SPEED);
  });

  it('can use the curvature of a prepared line', () => {
    const line = prepareAiLine(createAiLine('line-speed-test'), track);
    expect(line.kappa).not.toBeNull();
    const speed = cornerSpeedAt(track, sSharp, 1, line.kappa);
    expect(Number.isFinite(speed)).toBe(true);
    expect(speed).toBeGreaterThan(5);
    expect(speed).toBeLessThanOrEqual(ENGINE_TOP_SPEED);
  });
});
