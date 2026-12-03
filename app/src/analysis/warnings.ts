/**
 * Corner-to-corner comparison and warnings. Pure functions.
 * Works on the handful of numbers the checks need, so it can be run on a
 * full ReadingResult or on values typed in from another sensor's report.
 */
import { formatLength, type Units } from './units';
import { LOCATIONS, LOCATION_NAMES, type LocationKey, type WarningLimits } from './types';

export type Severity = 'warning' | 'caution';

export interface CornerValues {
  strokeMm: number;
  gForce: number;
  rpm: number;
  angleDeg: number;
  lateralMm: number;
  /** Width of the orbit across its long axis. Used to skip the angle check on circular motion. */
  minorStrokeMm?: number;
  clipped?: boolean;
  unsteady?: boolean;
  rough?: boolean;
  noSignal?: boolean;
  notOnSidePlate?: boolean;
}

export type Corners = Partial<Record<LocationKey, CornerValues>>;

export type Finding =
  | { check: 'stroke'; severity: Severity; location: LocationKey; pctFromAverage: number; limitPct: number }
  | { check: 'lateral'; severity: Severity; location: LocationKey; lateralMm: number; pctOfStroke: number; limitMm: number; limitPct: number | null }
  | { check: 'gForce'; severity: Severity; locations: LocationKey[]; minG: number; maxG: number; rangeMin: number; rangeMax: number }
  | { check: 'speed'; severity: Severity; locations: LocationKey[]; rpm: number; nameplateRpm: number; pctOff: number; limitPct: number }
  | { check: 'angle'; severity: Severity; location: LocationKey; diffDeg: number; limitDeg: number }
  | { check: 'angleEnds'; severity: Severity; feedDeg: number; dischargeDeg: number; limitDeg: number }
  | { check: 'quality'; severity: Severity; location: LocationKey; problem: 'clipped' | 'unsteady' | 'rough' | 'noSignal' | 'notOnSidePlate' };

export interface Evaluation {
  findings: Finding[];
  warnings: number;
  cautions: number;
  /** Locations with a complete reading. */
  measured: LocationKey[];
  averageStrokeMm: number | null;
  /** Each corner's stroke against the average of the measured corners, in percent. */
  strokePctFromAverage: Partial<Record<LocationKey, number>>;
  /** Set when every stroke, lateral and angle finding points at one corner. */
  suspectCorner: LocationKey | null;
}

const avg = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

export function evaluate(corners: Corners, limits: WarningLimits, nameplateRpm?: number | null): Evaluation {
  const measured = LOCATIONS.filter((k) => corners[k] && !corners[k]!.noSignal);
  const findings: Finding[] = [];
  const strokePctFromAverage: Partial<Record<LocationKey, number>> = {};
  let averageStrokeMm: number | null = null;

  // Reading quality first: a bad reading makes the other checks unreliable.
  for (const k of LOCATIONS) {
    const c = corners[k];
    if (!c) continue;
    if (c.noSignal) findings.push({ check: 'quality', severity: 'caution', location: k, problem: 'noSignal' });
    else {
      if (c.clipped) findings.push({ check: 'quality', severity: 'caution', location: k, problem: 'clipped' });
      if (c.unsteady) findings.push({ check: 'quality', severity: 'caution', location: k, problem: 'unsteady' });
      if (c.rough) findings.push({ check: 'quality', severity: 'caution', location: k, problem: 'rough' });
      if (c.notOnSidePlate) findings.push({ check: 'quality', severity: 'caution', location: k, problem: 'notOnSidePlate' });
    }
  }

  // Stroke, each corner against the average. Needs at least two corners.
  if (measured.length >= 2) {
    averageStrokeMm = avg(measured.map((k) => corners[k]!.strokeMm));
    for (const k of measured) {
      const pct = averageStrokeMm > 0 ? ((corners[k]!.strokeMm - averageStrokeMm) / averageStrokeMm) * 100 : 0;
      strokePctFromAverage[k] = pct;
      const off = Math.abs(pct);
      if (off > limits.strokeWarningPct) findings.push({ check: 'stroke', severity: 'warning', location: k, pctFromAverage: pct, limitPct: limits.strokeWarningPct });
      else if (off > limits.strokeCautionPct) findings.push({ check: 'stroke', severity: 'caution', location: k, pctFromAverage: pct, limitPct: limits.strokeCautionPct });
    }
  }

  // Lateral movement.
  for (const k of measured) {
    const c = corners[k]!;
    const pct = c.strokeMm > 0 ? (c.lateralMm / c.strokeMm) * 100 : 0;
    if (c.lateralMm > limits.lateralWarningMm || pct > limits.lateralWarningPctOfStroke) {
      findings.push({ check: 'lateral', severity: 'warning', location: k, lateralMm: c.lateralMm, pctOfStroke: pct, limitMm: limits.lateralWarningMm, limitPct: limits.lateralWarningPctOfStroke });
    } else if (c.lateralMm > limits.lateralCautionMm) {
      findings.push({ check: 'lateral', severity: 'caution', location: k, lateralMm: c.lateralMm, pctOfStroke: pct, limitMm: limits.lateralCautionMm, limitPct: null });
    }
  }

  // G-force outside the typical range. One line for all the corners it applies to.
  const gOut = measured.filter((k) => corners[k]!.gForce < limits.gMin || corners[k]!.gForce > limits.gMax);
  if (gOut.length > 0) {
    const g = gOut.map((k) => corners[k]!.gForce);
    findings.push({ check: 'gForce', severity: 'caution', locations: gOut, minG: Math.min(...g), maxG: Math.max(...g), rangeMin: limits.gMin, rangeMax: limits.gMax });
  }

  // Speed against the nameplate.
  if (nameplateRpm && nameplateRpm > 0 && measured.length > 0) {
    const off = measured.map((k) => ({ k, pct: ((corners[k]!.rpm - nameplateRpm) / nameplateRpm) * 100 }));
    const worst = off.reduce((a, b) => (Math.abs(b.pct) > Math.abs(a.pct) ? b : a));
    const severity: Severity | null = Math.abs(worst.pct) > limits.speedWarningPct ? 'warning' : Math.abs(worst.pct) > limits.speedCautionPct ? 'caution' : null;
    if (severity) {
      const limitPct = severity === 'warning' ? limits.speedWarningPct : limits.speedCautionPct;
      findings.push({ check: 'speed', severity, locations: off.filter((o) => Math.abs(o.pct) > limitPct).map((o) => o.k), rpm: corners[worst.k]!.rpm, nameplateRpm, pctOff: worst.pct, limitPct });
    }
  }

  // Stroke angle. Skipped on round orbits, where the angle means nothing.
  const angled = measured.filter((k) => {
    const c = corners[k]!;
    return c.strokeMm > 0 && (c.minorStrokeMm ?? 0) / c.strokeMm < 0.5;
  });
  const sev = (d: number): Severity | null => (d > limits.angleWarningDeg ? 'warning' : d > limits.angleCautionDeg ? 'caution' : null);
  let endsFound = false;
  if (angled.length === 4) {
    // One end against the other, when both corners of each end agree with each other.
    const a = (k: LocationKey) => corners[k]!.angleDeg;
    const feed = avg([a('feedLeft'), a('feedRight')]);
    const discharge = avg([a('dischargeLeft'), a('dischargeRight')]);
    const diff = Math.abs(feed - discharge);
    const withinEnds = Math.max(Math.abs(a('feedLeft') - a('feedRight')), Math.abs(a('dischargeLeft') - a('dischargeRight')));
    const s = sev(diff);
    if (s && withinEnds < diff / 2) {
      endsFound = true;
      findings.push({ check: 'angleEnds', severity: s, feedDeg: feed, dischargeDeg: discharge, limitDeg: s === 'warning' ? limits.angleWarningDeg : limits.angleCautionDeg });
    }
  }
  if (!endsFound && angled.length >= 3) {
    // Each corner against the average of the others.
    for (const k of angled) {
      const others = angled.filter((o) => o !== k).map((o) => corners[o]!.angleDeg);
      const diff = corners[k]!.angleDeg - avg(others);
      const s = sev(Math.abs(diff));
      if (s) findings.push({ check: 'angle', severity: s, location: k, diffDeg: diff, limitDeg: s === 'warning' ? limits.angleWarningDeg : limits.angleCautionDeg });
    }
  }

  // Warnings first, then cautions, keeping the order above inside each group.
  findings.sort((x, y) => (x.severity === y.severity ? 0 : x.severity === 'warning' ? -1 : 1));

  const cornerFindings = findings.filter((f) => f.check === 'stroke' || f.check === 'lateral' || f.check === 'angle') as Extract<Finding, { location: LocationKey }>[];
  const cornersHit = new Set(cornerFindings.map((f) => f.location));
  return {
    findings,
    warnings: findings.filter((f) => f.severity === 'warning').length,
    cautions: findings.filter((f) => f.severity === 'caution').length,
    measured,
    averageStrokeMm,
    strokePctFromAverage,
    suspectCorner: cornersHit.size === 1 ? [...cornersHit][0] : null,
  };
}

/** "2 warnings · 1 caution", or "All clear". */
export function summaryLine(e: Pick<Evaluation, 'warnings' | 'cautions'>): string {
  const parts: string[] = [];
  if (e.warnings) parts.push(`${e.warnings} warning${e.warnings === 1 ? '' : 's'}`);
  if (e.cautions) parts.push(`${e.cautions} caution${e.cautions === 1 ? '' : 's'}`);
  return parts.length ? parts.join(' · ') : 'All clear';
}

const signed = (v: number, places = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(places)}`;

function listNames(keys: LocationKey[]): string {
  if (keys.length === 4) return 'every corner';
  const names = keys.map((k) => LOCATION_NAMES[k]);
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** One finding in plain words, in the units showing. */
export function describeFinding(f: Finding, units: Units): string {
  switch (f.check) {
    case 'stroke':
      return `${LOCATION_NAMES[f.location]} stroke is ${Math.abs(f.pctFromAverage).toFixed(1)}% ${f.pctFromAverage < 0 ? 'below' : 'above'} the four-corner average. Limit ${f.limitPct}%.`;
    case 'lateral':
      return f.limitPct == null
        ? `${LOCATION_NAMES[f.location]} lateral movement is ${formatLength(f.lateralMm, units)}, ${f.pctOfStroke.toFixed(0)}% of stroke. Caution limit ${formatLength(f.limitMm, units)}.`
        : `${LOCATION_NAMES[f.location]} lateral movement is ${formatLength(f.lateralMm, units)}, ${f.pctOfStroke.toFixed(0)}% of stroke. Limits ${formatLength(f.limitMm, units)} and ${f.limitPct}%.`;
    case 'gForce': {
      const range = f.minG.toFixed(1) === f.maxG.toFixed(1) ? `${f.minG.toFixed(1)} g` : `${f.minG.toFixed(1)} to ${f.maxG.toFixed(1)} g`;
      const side = f.maxG < f.rangeMin ? 'under' : f.minG > f.rangeMax ? 'over' : 'outside';
      return `G-force is ${range} at ${listNames(f.locations)}, ${side} the typical range of ${f.rangeMin} to ${f.rangeMax} g.`;
    }
    case 'speed':
      return `Speed is ${f.rpm.toFixed(0)} rpm, ${Math.abs(f.pctOff).toFixed(1)}% ${f.pctOff < 0 ? 'below' : 'above'} the nameplate ${f.nameplateRpm.toFixed(0)} rpm. Limit ${f.limitPct}%.`;
    case 'angle':
      return `${LOCATION_NAMES[f.location]} stroke angle is ${Math.abs(f.diffDeg).toFixed(0)}° ${f.diffDeg > 0 ? 'steeper' : 'flatter'} than the other corners. Limit ${f.limitDeg}°.`;
    case 'angleEnds':
      return `Stroke angle is about ${f.feedDeg.toFixed(0)}° at the feed end against ${f.dischargeDeg.toFixed(0)}° at the discharge end. Limit ${f.limitDeg}°.`;
    case 'quality':
      switch (f.problem) {
        case 'clipped': return `${LOCATION_NAMES[f.location]} reading hit the sensor's ceiling, so its numbers read low. Read again; if it repeats, the machine is beyond this sensor's range.`;
        case 'unsteady': return `${LOCATION_NAMES[f.location]} signal was unsteady during the reading. Read again with the machine at steady speed and load.`;
        case 'rough': return `${LOCATION_NAMES[f.location]} orbit is rough. Reseat the sensor flat on the side plate and read again.`;
        case 'notOnSidePlate': return `${LOCATION_NAMES[f.location]} reading was taken with the sensor not on an upright side plate, so its directions cannot be trusted. Put the magnets flat on the side plate and read again.`;
        case 'noSignal': return `${LOCATION_NAMES[f.location]} shows no vibration. Check the machine is running and the sensor is on the side plate.`;
      }
  }
}

/** What to look at first, when the findings point at one corner. */
export function adviceLine(e: Evaluation): string | null {
  if (e.suspectCorner) return 'Check first: springs and isolators at that corner, then build-up and loose parts.';
  return null;
}

export { signed as formatSigned };
