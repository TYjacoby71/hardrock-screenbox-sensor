/**
 * Turns a test and its readings into what the report shows: the findings,
 * the measurement grid and the change since the last test. Used by the
 * Report screen and the PDF, so both always agree.
 */
import { LOCATIONS, LOCATION_NAMES, type LocationKey, type WarningLimits } from '../analysis/types';
import { formatLength, formatLengthNumber, type Units } from '../analysis/units';
import { adviceLine, describeFinding, evaluate, formatSigned, summaryLine, type Corners, type Evaluation } from '../analysis/warnings';
import type { Reading, ReadingSummary } from '../storage/types';
import { formatDate } from '../ui/theme';

export interface GridRow {
  label: string;
  /** One cell per location in LOCATIONS order. Empty string when not measured. */
  cells: string[];
  /** Whether each cell is picked out by a finding. */
  flagged: boolean[];
}

export interface ReportData {
  evaluation: Evaluation;
  summary: string;
  findings: { severity: 'warning' | 'caution'; text: string }[];
  advice: string | null;
  rows: GridRow[];
  flaggedLocations: Set<LocationKey>;
  done: number;
}

export function cornersOf(readings: Partial<Record<LocationKey, { summary: ReadingSummary }>>): Corners {
  const out: Corners = {};
  for (const k of LOCATIONS) if (readings[k]) out[k] = readings[k]!.summary;
  return out;
}

export function buildReport(readings: Partial<Record<LocationKey, Reading>>, limits: WarningLimits, nameplateRpm: number | null, units: Units): ReportData {
  const evaluation = evaluate(cornersOf(readings), limits, nameplateRpm);

  // Which locations each kind of finding points at.
  const hit: Record<string, Set<LocationKey>> = { stroke: new Set(), lateral: new Set(), angle: new Set(), gForce: new Set(), speed: new Set(), quality: new Set() };
  for (const f of evaluation.findings) {
    if (f.check === 'angleEnds') LOCATIONS.forEach((k) => hit.angle.add(k));
    else if ('locations' in f) f.locations.forEach((k) => hit[f.check].add(k));
    else hit[f.check].add(f.location);
  }
  const flaggedLocations = new Set<LocationKey>();
  for (const check of ['stroke', 'lateral', 'angle', 'quality']) hit[check].forEach((k) => flaggedLocations.add(k));

  const row = (label: string, value: (r: Reading['result'], k: LocationKey) => string, check?: keyof typeof hit): GridRow => ({
    label,
    cells: LOCATIONS.map((k) => (readings[k] ? value(readings[k]!.result, k) : '')),
    flagged: LOCATIONS.map((k) => !!check && hit[check].has(k)),
  });

  const rows: GridRow[] = [
    row('Speed (rpm)', (r) => r.rpm.toFixed(0), 'speed'),
    row('Frequency (Hz)', (r) => r.frequencyHz.toFixed(1), 'speed'),
    row(`Stroke (${units})`, (r) => formatLengthNumber(r.strokeMm, units), 'stroke'),
    row('Vs average', (_r, k) => (evaluation.strokePctFromAverage[k] == null ? '' : `${formatSigned(evaluation.strokePctFromAverage[k]!)}%`), 'stroke'),
    row('Stroke angle', (r) => `${r.angleDeg.toFixed(0)}°`, 'angle'),
    row('G-force total', (r) => r.gForce.toFixed(2), 'gForce'),
    row('G along flow', (r) => r.x.peakG.toFixed(2)),
    row('G vertical', (r) => r.y.peakG.toFixed(2)),
    row('G lateral', (r) => r.z.peakG.toFixed(2), 'lateral'),
    row(`Lateral (${units})`, (r) => formatLengthNumber(r.lateralMm, units), 'lateral'),
    row('Lateral / stroke', (r) => `${r.lateralPctOfStroke.toFixed(0)}%`, 'lateral'),
    row('Inclination', (r) => `${r.inclinationDeg.toFixed(1)}°`),
  ];

  return {
    evaluation,
    summary: summaryLine(evaluation),
    findings: evaluation.findings.map((f) => ({ severity: f.severity, text: describeFinding(f, units) })),
    advice: adviceLine(evaluation),
    rows,
    flaggedLocations,
    done: LOCATIONS.filter((k) => readings[k]).length,
  };
}

/** "Discharge Right stroke down 1.0 mm. Other locations within 0.2 mm. Speed unchanged." */
export function changeSince(current: Corners, previous: Corners, previousAt: number, units: Units): { title: string; text: string } | null {
  const both = LOCATIONS.filter((k) => current[k] && previous[k] && !current[k]!.noSignal && !previous[k]!.noSignal);
  if (both.length === 0) return null;
  const deltas = both.map((k) => ({ k, d: current[k]!.strokeMm - previous[k]!.strokeMm, base: previous[k]!.strokeMm }));
  // A change counts when it is over 0.3 mm or over 3% of the earlier stroke, whichever is larger.
  const notable = deltas.filter((x) => Math.abs(x.d) > Math.max(0.3, x.base * 0.03));
  const rest = deltas.filter((x) => !notable.includes(x));
  const parts: string[] = notable.map((x) => `${LOCATION_NAMES[x.k]} stroke ${x.d < 0 ? 'down' : 'up'} ${formatLength(Math.abs(x.d), units)}.`);
  if (rest.length > 0) {
    const within = formatLength(Math.max(...rest.map((x) => Math.abs(x.d))), units);
    parts.push(notable.length ? `Other locations within ${within}.` : `Stroke at every location within ${within}.`);
  }
  const avgRpm = (c: Corners) => both.reduce((s, k) => s + c[k]!.rpm, 0) / both.length;
  const dRpm = avgRpm(current) - avgRpm(previous);
  parts.push(Math.abs(dRpm) < 5 ? 'Speed unchanged.' : `Speed ${dRpm < 0 ? 'down' : 'up'} ${Math.abs(dRpm).toFixed(0)} rpm.`);
  return { title: `Change since ${formatDate(previousAt)}`, text: parts.join(' ') };
}

/** "2-deck · Linear · Brute force" style summary of a machine's type. */
export function statusColor(e: Pick<Evaluation, 'warnings' | 'cautions'>): string {
  return e.warnings ? '#8A3D00' : e.cautions ? '#5B6270' : '#1B6E3C';
}
