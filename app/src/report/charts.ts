/**
 * Charts as SVG text. The same drawings are used on screen and in the PDF,
 * so a report on paper matches what the phone showed.
 */
import type { ReadingResult } from '../analysis/types';
import { lengthValue, type Units } from '../analysis/units';

const C = { border: '#B8BDC9', grid: '#D9DCE3', text: '#16181D', muted: '#5B6270', blue: '#1F5FBF', amber: '#8A3D00', orange: '#B45309' };
const FONT = 'font-family="Helvetica, Arial, sans-serif"';
const n = (v: number) => (Math.round(v * 100) / 100).toString();

const MM_STEPS = [0.1, 0.25, 0.5, 1, 1.5, 2, 3, 4, 5, 7.5, 10, 15, 20, 30, 50];
const IN_STEPS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.15, 0.2, 0.25, 0.5, 1, 2];

export interface GridStep { stepMm: number; label: string }

/** Size of one grid square so that the largest stroke fits a 4 x 4 grid with a little room. */
export function pickGridStep(maxStrokeMm: number, units: Units): GridStep {
  const needHalf = Math.max(maxStrokeMm, 0.01) * 0.58; // half the plot width, in mm
  if (units === 'in') {
    const step = IN_STEPS.find((v) => v * 2 * 25.4 >= needHalf) ?? IN_STEPS[IN_STEPS.length - 1];
    return { stepMm: step * 25.4, label: `${step} in` };
  }
  const step = MM_STEPS.find((v) => v * 2 >= needHalf) ?? MM_STEPS[MM_STEPS.length - 1];
  return { stepMm: step, label: `${step} mm` };
}

export interface OrbitOptions {
  size?: number;
  flagged?: boolean;
  grid: GridStep;
  /** Text in the bottom-left corner, for the large plot. */
  caption?: string;
  label: string;
}

/** Side view of the movement: flow to the right, up at the top. */
export function orbitSvg(r: Pick<ReadingResult, 'strokeMm' | 'minorStrokeMm' | 'angleDeg' | 'charts'>, o: OrbitOptions): string {
  const size = o.size ?? 140;
  const half = size / 2;
  const scale = half / (o.grid.stepMm * 2); // px per mm
  const color = o.flagged ? C.amber : C.blue;
  let grid = '';
  for (let i = 1; i < 4; i++) {
    const p = n((size * i) / 4);
    grid += `M${p} 0V${size}M0 ${p}H${size}`;
  }
  const pts = r.charts.orbit.x.map((x, i) => `${n(half + x * scale)},${n(half - r.charts.orbit.y[i] * scale)}`).join(' ');
  const rx = Math.max(0.5, (r.strokeMm / 2) * scale);
  const ry = Math.max(0.5, (r.minorStrokeMm / 2) * scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${escapeXml(o.label)}">` +
    `<rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" fill="#FFFFFF" stroke="${C.border}"/>` +
    `<path d="${grid}" stroke="${C.grid}" stroke-width="1" fill="none"/>` +
    (pts ? `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="0.8" stroke-opacity="0.45"/>` : '') +
    `<ellipse cx="${half}" cy="${half}" rx="${n(rx)}" ry="${n(ry)}" transform="rotate(${n(-r.angleDeg)} ${half} ${half})" fill="${color}" fill-opacity="0.18" stroke="${color}" stroke-width="2"/>` +
    (o.caption ? `<text x="6" y="${size - 6}" font-size="11" fill="${C.muted}" ${FONT}>${escapeXml(o.caption)}</text>` : '') +
    `</svg>`;
}

/** Acceleration against frequency, 0 to 200 Hz. */
export function spectrumSvg(r: Pick<ReadingResult, 'charts' | 'frequencyHz'>): string {
  const w = 320, h = 120, base = 110, top = 8;
  const g = r.charts.spectrum.g;
  const max = Math.max(...g, 1e-6);
  let d = '';
  g.forEach((v, i) => {
    d += `${i === 0 ? 'M' : 'L'}${n((i / (g.length - 1)) * w)} ${n(base - (v / max) * (base - top))}`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none" role="img" aria-label="Frequency spectrum with its main peak at ${r.frequencyHz.toFixed(1)} hertz">` +
    `<line x1="0" y1="${base}" x2="${w}" y2="${base}" stroke="${C.border}" stroke-width="1"/>` +
    `<path d="${d}" fill="none" stroke="${C.blue}" stroke-width="1.5" stroke-linejoin="round"/>` +
    `</svg>`;
}

/** Movement on each axis over about half a second. */
export function waveSvg(r: Pick<ReadingResult, 'charts'>): string {
  const w = 320, h = 120, mid = 60;
  const { x, y, z } = r.charts.wave;
  const max = Math.max(1e-6, ...x.map(Math.abs), ...y.map(Math.abs), ...z.map(Math.abs));
  const path = (v: number[]) => v.map((p, i) => `${i === 0 ? 'M' : 'L'}${n((i / Math.max(1, v.length - 1)) * w)} ${n(mid - (p / max) * 52)}`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none" role="img" aria-label="Movement over time along flow, vertical and lateral">` +
    `<line x1="0" y1="${mid}" x2="${w}" y2="${mid}" stroke="${C.grid}" stroke-width="1"/>` +
    `<path d="${path(x)}" fill="none" stroke="${C.orange}" stroke-width="1.5"/>` +
    `<path d="${path(y)}" fill="none" stroke="${C.blue}" stroke-width="1.5"/>` +
    `<path d="${path(z)}" fill="none" stroke="${C.text}" stroke-width="1.2" stroke-dasharray="4 3"/>` +
    `</svg>`;
}

/** Largest movement in the wave chart, so the screen can print its scale. */
export function waveRangeMm(r: Pick<ReadingResult, 'charts'>): number {
  const { x, y, z } = r.charts.wave;
  return Math.max(0, ...x.map(Math.abs), ...y.map(Math.abs), ...z.map(Math.abs));
}

export interface TrendDatum { label: string; valueMm: number; flagged?: boolean }

/** Stroke at one location across tests. */
export function trendSvg(points: TrendDatum[], units: Units): string {
  const w = 320, h = 90;
  const vals = points.map((p) => p.valueMm);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || 1;
  const xy = points.map((p, i) => ({
    x: points.length === 1 ? w / 2 : 30 + (i / (points.length - 1)) * (w - 60),
    y: 62 - ((p.valueMm - lo) / span) * 40,
    p,
  }));
  const digits = units === 'in' ? 3 : 1;
  // With many tests, label only the first and last so the numbers do not overlap.
  const labelled = (i: number) => points.length <= 6 || i === 0 || i === points.length - 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Stroke over time: ${points.map((p) => `${lengthValue(p.valueMm, units).toFixed(digits)} on ${p.label}`).join(', ')}">` +
    `<line x1="0" y1="80" x2="${w}" y2="80" stroke="${C.grid}" stroke-width="1"/>` +
    (xy.length > 1 ? `<polyline points="${xy.map((q) => `${n(q.x)},${n(q.y)}`).join(' ')}" fill="none" stroke="${C.blue}" stroke-width="2"/>` : '') +
    xy.map((q) => `<circle cx="${n(q.x)}" cy="${n(q.y)}" r="${q.p.flagged ? 5 : 4}" fill="${q.p.flagged ? C.amber : C.blue}"/>`).join('') +
    xy.map((q, i) => (labelled(i) ? `<text x="${n(q.x)}" y="${n(q.y - 9)}" font-size="11" text-anchor="middle" fill="${C.text}" ${FONT}>${lengthValue(q.p.valueMm, units).toFixed(digits)}</text>` : '')).join('') +
    `</svg>`;
}

export function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
