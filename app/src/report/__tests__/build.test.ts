import { analyzeCapture } from '../../analysis/analyze';
import { synthCapture } from '../../analysis/synth';
import { DEFAULT_LIMITS, type LocationKey } from '../../analysis/types';
import type { Corners } from '../../analysis/warnings';
import type { Reading } from '../../storage/types';
import { buildReport, changeSince, cornersOf } from '../build';
import { orbitSvg, pickGridStep, spectrumSvg, trendSvg, waveSvg } from '../charts';
import { buildReportHtml } from '../pdf';

const corner = (strokeMm: number, lateralMm = 0.6) => ({ strokeMm, gForce: 4, rpm: 900, angleDeg: 45, lateralMm });

describe('change since the last report', () => {
  const when = new Date(2026, 8, 14).getTime();
  it('names the corner that moved and sums up the rest, as on the wireframe', () => {
    const before: Corners = { feedLeft: corner(9.2), feedRight: corner(9.1), dischargeLeft: corner(9.0), dischargeRight: corner(8.8) };
    const now: Corners = { feedLeft: corner(9.1), feedRight: corner(9.0), dischargeLeft: corner(8.9), dischargeRight: corner(7.8) };
    expect(changeSince(now, before, when, 'mm')).toEqual({
      title: 'Change since Sep 14, 2026',
      text: 'Discharge Right stroke down 1.0 mm. Other locations within 0.1 mm. Speed unchanged.',
    });
  });

  it('reports a speed change and uses the units showing', () => {
    const before: Corners = { feedLeft: corner(9.0) };
    const now: Corners = { feedLeft: { ...corner(9.0), rpm: 880 } };
    expect(changeSince(now, before, when, 'in')!.text).toBe('Stroke at every location within 0.000 in. Speed down 20 rpm.');
  });

  it('says nothing when no location was measured both times', () => {
    expect(changeSince({ feedLeft: corner(9) }, { feedRight: corner(9) }, when, 'mm')).toBeNull();
  });
});

describe('report from real analysis results', () => {
  const motion: Record<LocationKey, [number, number, number]> = {
    feedLeft: [9.1, 45, 0.6], feedRight: [9.0, 44, 0.7], dischargeLeft: [8.9, 46, 0.8], dischargeRight: [7.8, 52, 2.4],
  };
  const readings: Partial<Record<LocationKey, Reading>> = {};
  for (const k of Object.keys(motion) as LocationKey[]) {
    const [strokeMm, angleDeg, lateralMm] = motion[k];
    const result = analyzeCapture(synthCapture({ hz: 15, strokeMm, angleDeg, lateralMm, durationS: 4 }));
    readings[k] = {
      id: k, testId: 't', location: k, capturedAt: 0, sensorName: 'SB-01', firmware: '1.0.0', result,
      summary: { strokeMm: result.strokeMm, gForce: result.gForce, rpm: result.rpm, angleDeg: result.angleDeg, lateralMm: result.lateralMm, minorStrokeMm: result.minorStrokeMm },
    };
  }

  it('flags the Discharge Right cells the findings point at', () => {
    const report = buildReport(readings, DEFAULT_LIMITS, 900, 'mm');
    expect(report.summary).toBe('2 warnings · 1 caution');
    expect([...report.flaggedLocations]).toEqual(['dischargeRight']);
    const row = (label: string) => report.rows.find((r) => r.label === label)!;
    expect(row('Stroke (mm)').cells).toEqual(['9.1', '9.0', '8.9', '7.8']);
    expect(row('Stroke (mm)').flagged).toEqual([false, false, false, true]);
    expect(row('Vs average').cells[3]).toBe('−10.3%');
    expect(row('Lateral / stroke').cells[3]).toBe('31%');
    expect(row('Speed (rpm)').flagged).toEqual([false, false, false, false]);
    expect(buildReport(readings, DEFAULT_LIMITS, 900, 'in').rows.find((r) => r.label === 'Stroke (in)')!.cells[0]).toBe('0.358');
  });

  it('builds a PDF page per location with every chart', () => {
    const report = buildReport(readings, DEFAULT_LIMITS, 900, 'in');
    const html = buildReportHtml({
      test: { id: 't', machineId: null, name: 'Check <1>', description: 'a & b', testedBy: '', loadCondition: 'underLoad', createdAt: 0, limits: null, nameplateRpm: null },
      machine: null, path: null, readings, report, change: null, units: 'in',
    });
    expect(html.match(/class="page"/g)).toHaveLength(4);
    expect(html).toContain('Check &lt;1&gt;');
    expect(html).toContain('a &amp; b');
    expect(html).toContain('Lengths are in inches');
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
  });

  it('draws charts without bad numbers', () => {
    const r = readings.dischargeRight!.result;
    const grid = pickGridStep(9.1, 'mm');
    expect(grid).toEqual({ stepMm: 3, label: '3 mm' });
    expect(pickGridStep(9.1, 'in').label).toBe('0.15 in');
    for (const svg of [orbitSvg(r, { grid, label: 'x' }), spectrumSvg(r), waveSvg(r), trendSvg([{ label: 'Jun 2', valueMm: 9 }, { label: 'Dec 3', valueMm: 7.8, flagged: true }], 'mm'), trendSvg([{ label: 'Dec 3', valueMm: 7.8 }], 'in')]) {
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    }
    expect(cornersOf(readings).feedLeft!.strokeMm).toBeCloseTo(9.1, 1);
  });
});
