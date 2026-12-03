/**
 * Checks against docs/reference/example-readout.md, the report from the
 * commercial sensor in use today.
 */
import { analyzeCapture } from '../analyze';
import { synthCapture } from '../synth';
import { DEFAULT_LIMITS, type LocationKey } from '../types';
import { describeFinding, evaluate, summaryLine, type Corners } from '../warnings';

// Overview and per-location tables from the reference readout.
const REFERENCE: Record<LocationKey, { g: number; lateralG: number; stroke: number; rpm: number; hz: number; angle: number; gx: number; gy: number; gz: number; strokeZ: number }> = {
  feedLeft: { g: 1.6, lateralG: 0.2, stroke: 3.4, rpm: 891, hz: 14.9, angle: 46.1, gx: 1.1, gy: 1.2, gz: 0.2, strokeZ: 0.5 },
  feedRight: { g: 1.7, lateralG: 0.3, stroke: 3.6, rpm: 891, hz: 14.9, angle: 45.6, gx: 1.3, gy: 1.2, gz: 0.3, strokeZ: 0 },
  dischargeLeft: { g: 1.7, lateralG: 0.2, stroke: 3.8, rpm: 891, hz: 14.8, angle: 53.5, gx: 1.05, gy: 1.4, gz: 0.2, strokeZ: 0.5 },
  dischargeRight: { g: 1.7, lateralG: 0.3, stroke: 3.7, rpm: 891, hz: 14.9, angle: 56, gx: 1.0, gy: 1.4, gz: 0.25, strokeZ: 0.6 },
};

describe('reference readout: the math', () => {
  it('reproduces each location from a motion built to the reference stroke, angle and speed', () => {
    for (const key of Object.keys(REFERENCE) as LocationKey[]) {
      const ref = REFERENCE[key];
      const capture = synthCapture({ hz: ref.rpm / 60, strokeMm: ref.stroke, angleDeg: ref.angle, lateralMm: ref.strokeZ, sampleRateHz: 780.2, noiseG: 0.02 });
      const r = analyzeCapture(capture);
      expect(r.rpm).toBeCloseTo(ref.rpm, 0);
      // 891 rpm is 14.85 Hz; the readout shows it rounded to 14.9 or 14.8.
      expect(Math.abs(r.frequencyHz - ref.hz)).toBeLessThanOrEqual(0.06);
      expect(r.strokeMm).toBeCloseTo(ref.stroke, 1);
      expect(r.angleDeg).toBeCloseTo(ref.angle, 0);
      // The readout's own stroke and g-force differ by up to 6% from the formula
      // (Feed Left: 3.4 mm at 891 rpm is 1.51 g, printed as 1.6 g), so 0.15 g is the
      // closest agreement its rounding allows.
      expect(Math.abs(r.gForce - ref.g)).toBeLessThanOrEqual(0.15);
    }
  });
});

describe('reference readout: the warning rules', () => {
  const corners: Corners = {};
  for (const key of Object.keys(REFERENCE) as LocationKey[]) {
    const ref = REFERENCE[key];
    corners[key] = { strokeMm: ref.stroke, gForce: ref.g, rpm: ref.rpm, angleDeg: ref.angle, lateralMm: ref.strokeZ };
  }
  const result = evaluate(corners, DEFAULT_LIMITS);

  it('raises exactly the three cautions the build list expects, and no warnings', () => {
    expect(summaryLine(result)).toBe('3 cautions');
    expect(result.findings.map((f) => f.check).sort()).toEqual(['angleEnds', 'gForce', 'stroke']);
  });

  it('says Feed Left stroke is 6.2% under the average', () => {
    const f = result.findings.find((x) => x.check === 'stroke')!;
    expect(describeFinding(f, 'mm')).toBe('Feed Left stroke is 6.2% below the four-corner average. Limit 5%.');
  });

  it('says g-force is 1.6 to 1.7 g at every corner, under the typical range', () => {
    const f = result.findings.find((x) => x.check === 'gForce')!;
    expect(describeFinding(f, 'mm')).toBe('G-force is 1.6 to 1.7 g at every corner, under the typical range of 3 to 6 g.');
  });

  it('says the angle is about 46 at the feed end against 55 at the discharge end', () => {
    const f = result.findings.find((x) => x.check === 'angleEnds')!;
    expect(describeFinding(f, 'mm')).toBe('Stroke angle is about 46° at the feed end against 55° at the discharge end. Limit 5°.');
  });
});

describe('wireframe sample report', () => {
  // The sample numbers on the Report screen of the wireframe.
  const corners: Corners = {
    feedLeft: { strokeMm: 9.1, gForce: 4.12, rpm: 900, angleDeg: 45, lateralMm: 0.6 },
    feedRight: { strokeMm: 9.0, gForce: 4.07, rpm: 900, angleDeg: 44, lateralMm: 0.7 },
    dischargeLeft: { strokeMm: 8.9, gForce: 4.03, rpm: 900, angleDeg: 46, lateralMm: 0.8 },
    dischargeRight: { strokeMm: 7.8, gForce: 3.53, rpm: 900, angleDeg: 52, lateralMm: 2.4 },
  };
  const result = evaluate(corners, DEFAULT_LIMITS, 900);

  it('gives 2 warnings and 1 caution, all at Discharge Right', () => {
    expect(summaryLine(result)).toBe('2 warnings · 1 caution');
    expect(result.suspectCorner).toBe('dischargeRight');
    expect(result.findings.map((f) => describeFinding(f, 'mm'))).toEqual([
      'Discharge Right stroke is 10.3% below the four-corner average. Limit 10%.',
      'Discharge Right lateral movement is 2.4 mm, 31% of stroke. Limits 2.0 mm and 25%.',
      'Discharge Right stroke angle is 7° steeper than the other corners. Limit 5°.',
    ]);
  });

  it('writes lengths in inches when the units switch is on inches', () => {
    const lateral = result.findings.find((f) => f.check === 'lateral')!;
    expect(describeFinding(lateral, 'in')).toContain('0.094 in');
  });

  it('flags speed off the nameplate', () => {
    const r = evaluate(corners, DEFAULT_LIMITS, 950);
    const f = r.findings.find((x) => x.check === 'speed')!;
    expect(f.severity).toBe('warning');
    expect(describeFinding(f, 'mm')).toBe('Speed is 900 rpm, 5.3% below the nameplate 950 rpm. Limit 5%.');
  });
});
