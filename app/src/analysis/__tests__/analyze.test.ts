import { analyzeCapture, gFromStrokeMm, strokeMmFromG } from '../analyze';
import { synthCapture } from '../synth';

describe('stroke and g-force formula', () => {
  it('matches the worked check in the build list: 3.6 mm at 14.9 Hz is 1.6 g', () => {
    expect(gFromStrokeMm(3.6, 14.9)).toBeCloseTo(1.6, 1);
    expect(strokeMmFromG(gFromStrokeMm(3.6, 14.9), 14.9)).toBeCloseTo(3.6, 6);
  });
});

describe('analyzeCapture', () => {
  it('recovers speed, stroke, angle, g-force and lateral from a clean linear motion', () => {
    const r = analyzeCapture(synthCapture({ hz: 15, strokeMm: 9.1, angleDeg: 45, lateralMm: 0.6, noiseG: 0.02 }));
    expect(r.rpm).toBeCloseTo(900, 0);
    expect(r.frequencyHz).toBeCloseTo(15, 2);
    expect(r.strokeMm).toBeCloseTo(9.1, 1);
    expect(r.angleDeg).toBeCloseTo(45, 0);
    expect(r.gForce).toBeCloseTo(gFromStrokeMm(9.1, 15), 2);
    expect(r.lateralMm).toBeCloseTo(0.6, 1);
    expect(r.minorStrokeMm).toBeLessThan(0.1);
    expect(r.quality).toMatchObject({ clipped: false, unsteady: false, rough: false, noSignal: false });
    // Per-axis values add up to the total for a straight line.
    expect(Math.hypot(r.x.peakG, r.y.peakG)).toBeCloseTo(r.gForce, 2);
    expect(Math.hypot(r.x.strokeMm, r.y.strokeMm)).toBeCloseTo(r.strokeMm, 1);
    expect(r.x.maxG).toBeCloseTo(r.x.peakG, 1);
    expect(r.x.minG).toBeCloseTo(-r.x.peakG, 1);
  });

  it('is within 1% across the speed range, including a speed between FFT bins', () => {
    for (const [hz, strokeMm] of [[8.37, 12], [14.9, 3.6], [24.63, 5], [59.2, 1.2]]) {
      const r = analyzeCapture(synthCapture({ hz, strokeMm, angleDeg: 40, noiseG: 0.02 }));
      expect(Math.abs(r.frequencyHz - hz) / hz).toBeLessThan(0.001);
      expect(Math.abs(r.strokeMm - strokeMm) / strokeMm).toBeLessThan(0.01);
    }
  });

  it('measures a circular motion as a round orbit', () => {
    const r = analyzeCapture(synthCapture({ hz: 16, strokeMm: 8, minorStrokeMm: 8, angleDeg: 0 }));
    expect(r.strokeMm).toBeCloseTo(8, 1);
    expect(r.minorStrokeMm).toBeCloseTo(8, 1);
  });

  it('measures an elliptical motion', () => {
    const r = analyzeCapture(synthCapture({ hz: 16, strokeMm: 10, minorStrokeMm: 4, angleDeg: 30 }));
    expect(r.strokeMm).toBeCloseTo(10, 1);
    expect(r.minorStrokeMm).toBeCloseTo(4, 1);
    expect(r.angleDeg).toBeCloseTo(30, 0);
  });

  it('is not fooled by a strong second harmonic', () => {
    const r = analyzeCapture(synthCapture({ hz: 15, strokeMm: 9, angleDeg: 45, harmonic: 0.6 }));
    expect(r.rpm).toBeCloseTo(900, 0);
    expect(r.strokeMm).toBeCloseTo(9, 1);
  });

  it('gives the same answer however the sensor is turned on the plate, on either side', () => {
    const motion = { hz: 15, strokeMm: 9, angleDeg: 40, lateralMm: 1, noiseG: 0.02 };
    for (const leftSide of [false, true]) {
      for (const rotationDeg of [0, 37, 90, 180, -120]) {
        const r = analyzeCapture(synthCapture({ ...motion, rotationDeg, leftSide }), { side: leftSide ? 'left' : 'right' });
        expect(r.angleDeg).toBeCloseTo(40, 0);
        expect(r.strokeMm).toBeCloseTo(9, 1);
        expect(r.x.strokeMm).toBeCloseTo(9 * Math.cos((40 * Math.PI) / 180), 1);
        expect(r.lateralMm).toBeCloseTo(1, 1);
        expect(r.quality.notOnSidePlate).toBe(false);
      }
    }
  });

  it('mirrors the orbit if the wrong side is picked, which the angle check then catches', () => {
    const r = analyzeCapture(synthCapture({ hz: 15, strokeMm: 9, angleDeg: 40, leftSide: true }), { side: 'right' });
    expect(r.angleDeg).toBeCloseTo(-40, 0);
  });

  it('flags a sensor that was not on an upright side plate', () => {
    const r = analyzeCapture(synthCapture({ hz: 15, strokeMm: 9, angleDeg: 40, leanDeg: 80 }));
    expect(r.quality.notOnSidePlate).toBe(true);
    expect(analyzeCapture(synthCapture({ hz: 15, strokeMm: 9, angleDeg: 40, leanDeg: 8 })).quality.notOnSidePlate).toBe(false);
  });

  it('uses the sample rate the sensor measured, not the nominal one', () => {
    const r = analyzeCapture(synthCapture({ hz: 14.9, strokeMm: 3.6, angleDeg: 46, sampleRateHz: 780.2 }));
    expect(r.frequencyHz).toBeCloseTo(14.9, 2);
    expect(r.strokeMm).toBeCloseTo(3.6, 1);
  });

  it('flags a capture that hit the 16 g ceiling', () => {
    const r = analyzeCapture(synthCapture({ hz: 60, strokeMm: 3, angleDeg: 45 }));
    expect(gFromStrokeMm(3, 60)).toBeGreaterThan(16);
    expect(r.quality.clipped).toBe(true);
  });

  it('flags a rough orbit for a re-read', () => {
    const r = analyzeCapture(synthCapture({ hz: 14.9, strokeMm: 3.6, angleDeg: 46, wanderMm: 0.5 }));
    expect(r.quality.rough).toBe(true);
    expect(r.strokeMm).toBeCloseTo(3.6, 0);
  });

  it('flags a stopped machine as no signal', () => {
    const r = analyzeCapture(synthCapture({ hz: 15, strokeMm: 0, angleDeg: 0, noiseG: 0.005 }));
    expect(r.quality.noSignal).toBe(true);
  });

  it('flags a signal that changes size during the capture', () => {
    const a = synthCapture({ hz: 15, strokeMm: 9, angleDeg: 45, durationS: 5 });
    const b = synthCapture({ hz: 15, strokeMm: 6, angleDeg: 45, durationS: 5 });
    const samples = new Int16Array(a.samples.length + b.samples.length);
    samples.set(a.samples); samples.set(b.samples, a.samples.length);
    const r = analyzeCapture({ ...a, samples });
    expect(r.quality.unsteady).toBe(true);
  });

  it('keeps chart data small enough to store with the reading', () => {
    const r = analyzeCapture(synthCapture({ hz: 15, strokeMm: 9, angleDeg: 45 }));
    expect(r.charts.orbit.x.length).toBeLessThanOrEqual(600);
    expect(r.charts.spectrum.g.length).toBe(401);
    const peakBin = r.charts.spectrum.g.indexOf(Math.max(...r.charts.spectrum.g));
    expect(peakBin * r.charts.spectrum.stepHz).toBeCloseTo(15, 0);
    expect(JSON.stringify(r).length).toBeLessThan(40000);
  });
});
