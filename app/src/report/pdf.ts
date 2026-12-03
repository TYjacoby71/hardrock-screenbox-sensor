/**
 * The PDF report, as an HTML page that the phone prints to PDF.
 * Our own layout: a summary page, then one page per location.
 * The units showing in the app when it is exported are fixed into the PDF.
 */
import { LOCATIONS, LOCATION_NAMES, LOCATION_SHORT, type LocationKey } from '../analysis/types';
import { formatLength, type Units } from '../analysis/units';
import { brand } from '../config/brand';
import {
  DRIVE_SHORT, LOAD_LABELS, MOTION_LABELS, MOUNTING_SHORT, SCREENING_LABELS, type Machine, type MachinePath, type Reading, type Test,
} from '../storage/types';
import { formatDate, formatDateTime } from '../ui/theme';
import type { ReportData } from './build';
import { escapeXml as esc, orbitSvg, pickGridStep, spectrumSvg, waveSvg } from './charts';

export interface PdfInput {
  test: Test;
  machine: Machine | null;
  path: MachinePath | null;
  readings: Partial<Record<LocationKey, Reading>>;
  report: ReportData;
  change: { title: string; text: string } | null;
  units: Units;
  /** Logo as a data address, when one is configured. */
  logoDataUri?: string | null;
}

const CSS = `
@page { size: A4; margin: 11mm 13mm; }
* { box-sizing: border-box; }
body { font-family: Helvetica, Arial, sans-serif; color: #16181D; font-size: 9.5pt; line-height: 1.32; margin: 0; }
h1 { font-size: 18pt; margin: 0; }
h2 { font-size: 9pt; text-transform: uppercase; letter-spacing: 0.06em; color: #5B6270; margin: 7pt 0 4pt; }
.keep { page-break-inside: avoid; }
h3 { font-size: 15pt; margin: 0 0 2pt; }
.muted { color: #5B6270; }
.small { font-size: 8.5pt; }
.head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1.5pt solid #16181D; padding-bottom: 8pt; }
.brand { text-align: right; font-size: 9pt; color: #5B6270; }
.brand img { max-height: 36pt; max-width: 120pt; display: block; margin-left: auto; }
.facts { display: flex; flex-wrap: wrap; margin-top: 6pt; }
.facts div { width: 25%; padding: 0 6pt 4pt 0; }
.facts b { display: block; font-size: 8pt; font-weight: normal; color: #5B6270; }
.facts.six { margin-top: 0; font-size: 9pt; }
.facts.six div { width: 16.66%; padding-bottom: 4pt; }
.findings { border: 1pt solid #8A3D00; background: #FFF1E0; color: #5C2900; border-radius: 6pt; padding: 6pt 10pt; }
.findings.clear { border-color: #1B6E3C; background: #EAF6EE; color: #14532D; }
.findings p { margin: 3pt 0 0; }
.findings .sum { font-size: 12pt; font-weight: bold; margin: 0; }
.box { display: grid; grid-template-columns: 1fr 1fr; gap: 8pt; }
.plot { border: 1pt solid #D9DCE3; border-radius: 6pt; padding: 4pt; display: flex; gap: 8pt; align-items: center; }
.plot.flag { border-color: #8A3D00; }
.plot svg { width: 17mm; height: 17mm; flex: none; }
.plot .name { font-weight: bold; }
.flagtext { color: #8A3D00; font-weight: bold; }
.endlabel { text-align: center; font-weight: bold; font-size: 9pt; margin: 3pt 0; }
table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
th, td { padding: 1.4pt 4pt; text-align: right; border-bottom: 0.5pt solid #D9DCE3; }
th:first-child, td:first-child { text-align: left; }
th { font-size: 8.5pt; color: #5B6270; }
.page { page-break-before: always; }
.stats { display: flex; flex-wrap: wrap; border: 1pt solid #D9DCE3; border-radius: 6pt; padding: 6pt 8pt 0; margin: 8pt 0; }
.stats div { width: 16.66%; padding-bottom: 6pt; }
.stats b { display: block; font-size: 8pt; font-weight: normal; color: #5B6270; }
.stats span { font-size: 12pt; font-weight: bold; }
.cols { display: flex; gap: 10pt; }
.cols > div { flex: 1; }
.chart { border: 1pt solid #D9DCE3; border-radius: 6pt; padding: 6pt; margin-top: 8pt; }
.chart svg { width: 100%; height: auto; display: block; }
.chart.wide svg { height: 42mm; }
.chart.narrow svg { height: 30mm; }
.chart .t { font-weight: bold; font-size: 9.5pt; display: flex; justify-content: space-between; }
.axis { display: flex; justify-content: space-between; font-size: 8pt; color: #5B6270; }
.orbit svg { width: 62mm; height: 62mm; }
.foot { margin-top: 8pt; padding-top: 5pt; border-top: 0.5pt solid #D9DCE3; font-size: 8pt; color: #5B6270; }
`;

export function buildReportHtml(input: PdfInput): string {
  const { test, machine, path, readings, report, change, units } = input;
  const measured = LOCATIONS.filter((k) => readings[k]);
  const grid = pickGridStep(Math.max(0, ...measured.map((k) => readings[k]!.result.strokeMm)), units);
  const demo = measured.some((k) => readings[k]!.sensorName.includes('demo'));
  const sensors = [...new Set(measured.map((k) => readings[k]!.sensorName).filter(Boolean))].join(', ');

  const fact = (k: string, v: string | null | undefined) => `<div><b>${esc(k)}</b>${esc(v || '—')}</div>`;
  const header = (title: string) => `
    <div class="head">
      <div>
        <h1>${esc(title)}</h1>
        <div class="muted">${esc(machine?.name ?? 'Quick test, not filed under a machine')}${path ? ` · ${esc(`${path.company.name} › ${path.site.name} › ${path.area.name}`)}` : ''}</div>
      </div>
      <div class="brand">${input.logoDataUri ? `<img src="${input.logoDataUri}" alt="">` : ''}${esc(brand.appName)}</div>
    </div>`;

  const plot = (k: LocationKey) => {
    const r = readings[k];
    if (!r) return `<div class="plot"><div><div class="name">${LOCATION_NAMES[k]}</div><div class="muted">Not measured</div></div></div>`;
    const flagged = report.flaggedLocations.has(k);
    return `<div class="plot${flagged ? ' flag' : ''}">
      ${orbitSvg(r.result, { grid, flagged, label: `${LOCATION_NAMES[k]} orbit` })}
      <div>
        <div class="name">${LOCATION_NAMES[k]}</div>
        <div class="${flagged ? 'flagtext' : ''}">${formatLength(r.result.strokeMm, units)} · ${r.result.gForce.toFixed(2)} g</div>
        <div class="muted small">${r.result.rpm.toFixed(0)} rpm · angle ${r.result.angleDeg.toFixed(0)}°<br>lateral ${formatLength(r.result.lateralMm, units)}</div>
      </div>
    </div>`;
  };

  const findings = report.findings.length
    ? `<div class="findings"><p class="sum">${esc(report.summary)}</p>${report.findings.map((f) => `<p><b>${f.severity === 'warning' ? 'Warning.' : 'Caution.'}</b> ${esc(f.text)}</p>`).join('')}${report.advice ? `<p>${esc(report.advice)}</p>` : ''}</div>`
    : `<div class="findings clear"><p class="sum">All clear</p><p>${measured.length === 4 ? 'All four locations are within the limits set on this machine.' : `${measured.length} of 4 locations measured. Those measured are within the limits.`}</p></div>`;

  const table = `<table>
    <thead><tr><th>Measure</th>${LOCATIONS.map((k) => `<th>${LOCATION_SHORT[k]}</th>`).join('')}</tr></thead>
    <tbody>${report.rows.map((row) => `<tr><td>${esc(row.label)}</td>${row.cells.map((c, i) => `<td${row.flagged[i] && c ? ' class="flagtext"' : ''}>${esc(c || '—')}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;

  const setup = machine ? `
    <div class="keep"><h2>Machine</h2>
    <div class="facts six">
      ${fact('Make and model', [machine.make, machine.model].filter(Boolean).join(' '))}
      ${fact('Serial number', machine.serial)}
      ${fact('Drive type', machine.driveType && DRIVE_SHORT[machine.driveType])}
      ${fact('Motion', machine.motion && MOTION_LABELS[machine.motion])}
      ${fact('Mounting', machine.mounting && MOUNTING_SHORT[machine.mounting])}
      ${fact('Decks', machine.decks ? String(machine.decks) : null)}
      ${fact('Screening', machine.screening && SCREENING_LABELS[machine.screening])}
      ${fact('Nameplate speed', machine.nameplateRpm ? `${machine.nameplateRpm} rpm` : null)}
      ${fact('Nameplate stroke', machine.nameplateStrokeMm ? formatLength(machine.nameplateStrokeMm, units) : null)}
      ${fact('Static load', machine.staticLoad)}
      ${fact('Dynamic load', machine.dynamicLoad)}
    </div></div>` : '';

  const foot = `<div class="foot">
    Left and right are named standing at the feed end, looking downstream with the material flow. Lengths are in ${units === 'mm' ? 'millimetres' : 'inches'}, as showing when this report was exported.
    Warnings use the limits set on the machine when the test was taken; unless replaced with the manufacturer's figures they are general starting values, not manufacturer specifications.
    ${demo ? '<b>Demo data: these readings came from the app\'s demo sensor, not a real machine.</b>' : ''}
    ${brand.reportFooter ? `<br>${esc(brand.reportFooter)}` : ''}
  </div>`;

  const detail = (k: LocationKey) => {
    const r = readings[k]!;
    const x = r.result;
    const flagged = report.flaggedLocations.has(k);
    const stat = (label: string, v: string) => `<div><b>${label}</b><span>${v}</span></div>`;
    const axis = (label: string, a: typeof x.x, flag: boolean) =>
      `<tr${flag ? ' class="flagtext"' : ''}><td>${label}</td><td>±${a.peakG.toFixed(2)}</td><td>${a.minG.toFixed(2)} / ${a.maxG.toFixed(2)}</td><td>${formatLength(a.strokeMm, units)}</td></tr>`;
    const quality = [x.quality.clipped && 'hit sensor ceiling', x.quality.unsteady && 'unsteady', x.quality.rough && 'rough orbit', x.quality.noSignal && 'no vibration', x.quality.notOnSidePlate && 'not on a side plate'].filter(Boolean).join(', ');
    return `<div class="page">
      ${header(LOCATION_NAMES[k])}
      <div class="muted small" style="margin-top:6pt">${formatDateTime(r.capturedAt)} · ${x.durationS.toFixed(0)}-second capture · ${x.sampleRateHz.toFixed(1)} samples per second${r.sensorName ? ` · sensor ${esc(r.sensorName)}` : ''} · reading quality: ${quality || 'good'}</div>
      <div class="stats">
        ${stat('Stroke', formatLength(x.strokeMm, units))}${stat('G-force', `${x.gForce.toFixed(2)} g`)}${stat('Speed', `${x.rpm.toFixed(0)} rpm`)}
        ${stat('Frequency', `${x.frequencyHz.toFixed(1)} Hz`)}${stat('Angle', `${x.angleDeg.toFixed(0)}°`)}${stat('Lateral', formatLength(x.lateralMm, units))}
      </div>
      <div class="cols">
        <div class="chart orbit"><div class="t">Orbit, side view</div>${orbitSvg(x, { size: 280, grid, flagged, label: `${LOCATION_NAMES[k]} orbit`, caption: `Grid ${grid.label} · discharge to the right` })}</div>
        <div>
          <table><thead><tr><th>Axis</th><th>Peak g</th><th>Min / max g</th><th>Stroke</th></tr></thead><tbody>
            ${axis('Along flow (X)', x.x, false)}${axis('Vertical (Y)', x.y, false)}${axis('Lateral (Z)', x.z, report.rows.some((row) => row.label.startsWith('Lateral (') && row.flagged[LOCATIONS.indexOf(k)]))}
          </tbody></table>
          <div class="chart narrow"><div class="t"><span>Frequency spectrum</span><span class="muted">Peak ${x.frequencyHz.toFixed(1)} Hz</span></div>${spectrumSvg(x)}<div class="axis"><span>0</span><span>50</span><span>100</span><span>150</span><span>200 Hz</span></div></div>
        </div>
      </div>
      <div class="chart wide"><div class="t">Movement over time</div>${waveSvg(x)}<div class="axis"><span>Orange: along flow · Blue: vertical · Dashed: lateral</span><span>${(x.charts.wave.x.length * x.charts.wave.dtS).toFixed(2)} s shown</span></div></div>
      ${foot}
    </div>`;
  };

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(`${machine?.name ?? 'Quick test'} vibration report ${formatDate(test.createdAt)}`)}</title><style>${CSS}</style></head><body>
    ${header('Vibration report')}
    <div class="facts">
      ${fact('Test', test.name)}${fact('Date', formatDate(test.createdAt))}${fact('Tested by', test.testedBy)}${fact('Load condition', LOAD_LABELS[test.loadCondition])}
      ${fact('Locations measured', `${measured.length} of 4`)}${fact('Sensor', sensors)}
      <div style="width:50%"><b>Description</b>${esc(test.description || '—')}</div>
    </div>
    ${findings}
    <h2>Orbit at each location</h2>
    <div class="endlabel">Discharge end</div>
    <div class="box">${plot('dischargeLeft')}${plot('dischargeRight')}</div>
    <div class="endlabel muted">↑ Material flows from the feed end to the discharge end · grid squares are ${grid.label}</div>
    <div class="box">${plot('feedLeft')}${plot('feedRight')}</div>
    <div class="endlabel">Feed end</div>
    <h2>All measurements</h2>
    ${table}
    ${change ? `<div class="keep"><h2>${esc(change.title)}</h2><div>${esc(change.text)}</div></div>` : ''}
    ${setup}
    ${foot}
    ${measured.map(detail).join('')}
  </body></html>`;
}
