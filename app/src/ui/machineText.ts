import { evaluate, summaryLine } from '../analysis';
import { testRules } from '../storage';
import { statusColor } from '../report/build';
import { DRIVE_SHORT, MOTION_LABELS, type Machine, type TestOverview } from '../storage/types';
import { colors, plural } from './theme';

/** "2-deck · Linear" */
export function machineTypeLine(m: Machine): string {
  return [m.decks ? `${m.decks}-deck` : null, m.motion ? MOTION_LABELS[m.motion] : null].filter(Boolean).join(' · ');
}

/** "Brute force, linear, 2-deck" for the report header. */
export function machineTypeSentence(m: Machine): string {
  const parts = [m.driveType ? DRIVE_SHORT[m.driveType] : null, m.motion ? MOTION_LABELS[m.motion] : null, m.decks ? `${m.decks}-deck` : null].filter(Boolean) as string[];
  return parts.map((p, i) => (i === 0 ? p : p.charAt(0).toLowerCase() + p.slice(1))).join(', ');
}

/** The grey and coloured lines under a machine's name in a list. */
export function machineListLines(m: Machine, reports: number, latest: TestOverview | null): { line: string; extra?: string; extraColor?: string } {
  const type = machineTypeLine(m);
  const reportsText = reports ? plural(reports, 'report') : 'No reports yet';
  const line = [m.copiedFrom && !reports ? `Copied from ${m.copiedFrom}` : type || null, reportsText].filter(Boolean).join(' · ');
  if (m.archivedAt) return { line, extra: m.serial ? `Replaced box · Serial ${m.serial}` : 'Replaced box', extraColor: colors.muted };
  if (latest && Object.keys(latest.corners).length > 0) {
    const rules = testRules(latest.test, m);
    const e = evaluate(latest.corners, rules.limits, rules.nameplateRpm);
    return { line, extra: `Last test: ${summaryLine(e).toLowerCase()}`, extraColor: statusColor(e) };
  }
  if (!m.serial && !m.photoUri) return { line, extra: 'Add serial number and photo' };
  return { line };
}
