/**
 * Raw capture in, measurements out.
 *
 * Pure math: no UI, storage or Bluetooth imports. Everything the report shows
 * is derived here from the raw samples, so an old reading can be re-analysed
 * whenever this file improves. Bump ANALYSIS_VERSION when results change.
 *
 * Method, in plain words:
 *  1. Convert counts to g. The average of each axis is gravity: it shows which
 *     way up the sensor is, and is then removed.
 *  2. Line the sensor's axes up with the machine (see "Axes" below).
 *  3. The strongest frequency is the running speed (rpm = Hz x 60).
 *  4. A sine wave at that frequency is fitted to each axis. Its size is the
 *     acceleration; dividing by (2 x pi x Hz)^2 turns it into movement.
 *  5. The X and Y sine waves together trace an ellipse (a line for a linear
 *     screen). Its long axis is the stroke and its tilt is the stroke angle.
 */
import { fft, nextPow2 } from './fft';
import type { AnalyzeOptions, AxisResult, RawCapture, ReadingResult } from './types';

export const ANALYSIS_VERSION = 2;

/** Standard gravity, m/s^2. */
export const G0 = 9.80665;

/** Counts at or above this are treated as hitting the ceiling of the sensor. */
const CLIP_COUNT = 32700;
/** Slowest and fastest machine the frequency search will accept. */
const MIN_HZ = 4; // 240 rpm
const MAX_HZ = 120; // 7,200 rpm
/** Below this in-plane acceleration the machine is taken to be stopped. */
const NO_SIGNAL_G = 0.05;
const UNSTEADY_SPREAD = 0.1;
const ROUGH_LIMIT = 0.2;
const CHART_MAX_HZ = 200;
/** A side plate is vertical. Past this lean the sensor is taken to be somewhere else. */
const MAX_LEAN_DEG = 30;

/** stroke (mm, peak to peak) for an acceleration amplitude in g at a frequency. */
export function strokeMmFromG(g: number, hz: number): number {
  const w = 2 * Math.PI * hz;
  return (2 * g * G0 * 1000) / (w * w);
}

/** acceleration amplitude in g for a stroke (mm, peak to peak) at a frequency. */
export function gFromStrokeMm(strokeMm: number, hz: number): number {
  const w = 2 * Math.PI * hz;
  return ((strokeMm / 2000) * w * w) / G0;
}

interface SineFit {
  /** x(t) = a cos(wt) + b sin(wt) */
  a: number;
  b: number;
  /** Energy explained by the fit. */
  power: number;
}

/** Least-squares fit of one sine wave at hz to data[from..to). */
function fitSine(data: Float64Array, hz: number, fs: number, from = 0, to = data.length): SineFit {
  const w = (2 * Math.PI * hz) / fs;
  let scc = 0, sss = 0, scs = 0, xc = 0, xs = 0;
  for (let i = from; i < to; i++) {
    const c = Math.cos(w * i);
    const s = Math.sin(w * i);
    const v = data[i];
    scc += c * c; sss += s * s; scs += c * s;
    xc += v * c; xs += v * s;
  }
  const det = scc * sss - scs * scs;
  if (Math.abs(det) < 1e-12) return { a: 0, b: 0, power: 0 };
  const a = (xc * sss - xs * scs) / det;
  const b = (xs * scc - xc * scs) / det;
  return { a, b, power: a * xc + b * xs };
}

function percentile(sorted: Float64Array, p: number): number {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
  return sorted[i];
}

function round(v: number, places: number): number {
  const m = Math.pow(10, places);
  return Math.round(v * m) / m;
}

/**
 * Band-pass a signal and optionally integrate it twice (acceleration in g to
 * movement in mm), in the frequency domain.
 */
function filterSeries(
  data: Float64Array,
  fs: number,
  lowHz: number,
  highHz: number,
  toDisplacementMm: boolean
): Float64Array {
  const n = data.length;
  const size = nextPow2(n);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  // Short fade at each end so the cut-off edges do not ring through the result.
  const fade = Math.max(1, Math.floor(n * 0.05));
  for (let i = 0; i < n; i++) {
    let wgt = 1;
    if (i < fade) wgt = 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
    else if (i >= n - fade) wgt = 0.5 - 0.5 * Math.cos((Math.PI * (n - 1 - i)) / fade);
    re[i] = data[i] * wgt;
  }
  fft(re, im);
  const lowStart = lowHz * 0.7;
  const highEnd = highHz * 1.1;
  for (let k = 0; k <= size / 2; k++) {
    const f = (k * fs) / size;
    let gain = 0;
    if (f > lowStart && f < highEnd) {
      gain = 1;
      if (f < lowHz) gain = 0.5 - 0.5 * Math.cos((Math.PI * (f - lowStart)) / (lowHz - lowStart));
      else if (f > highHz) gain = 0.5 + 0.5 * Math.cos((Math.PI * (f - highHz)) / (highEnd - highHz));
      if (toDisplacementMm) {
        const w = 2 * Math.PI * f;
        gain *= (-G0 * 1000) / (w * w);
      }
    }
    re[k] *= gain; im[k] *= gain;
    const mirror = size - k;
    if (k !== 0 && mirror !== k) { re[mirror] *= gain; im[mirror] *= gain; }
  }
  fft(re, im, true);
  return re.subarray(0, n);
}

function decimate(data: Float64Array, from: number, to: number, maxPoints: number, places: number): number[] {
  const step = Math.max(1, Math.ceil((to - from) / maxPoints));
  const out: number[] = [];
  for (let i = from; i < to; i += step) out.push(round(data[i], places));
  return out;
}

/**
 * Axes. The sensor can be stuck on any way round. All that is fixed is that
 * its magnets are against the side plate, so its Z axis points out of the lid,
 * away from the machine. Everything else is worked out here:
 *
 *  - Gravity (the average of the capture) shows which way is up in the
 *    sensor's own X-Y plane. That gives the machine's vertical axis.
 *  - The horizontal axis is at right angles to it. Which way along it is
 *    "toward discharge" follows from which side plate the sensor is on, and
 *    that comes from the location the user picked.
 *
 * Machine axes: X horizontal toward discharge, Y up, Z toward the right side
 * (right as seen from the feed end).
 */
export function analyzeCapture(capture: RawCapture, options: AnalyzeOptions = {}): ReadingResult {
  const fs = capture.sampleRateHz;
  const n = Math.floor(capture.samples.length / 3);
  if (n < 256 || !(fs > 0)) throw new Error('Capture is too short to analyse');

  // 1. Counts to g, still in the sensor's own axes.
  const axes = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  let clipped = !!capture.clippedBySensor;
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) {
      const c = capture.samples[i * 3 + a];
      if (c >= CLIP_COUNT || c <= -CLIP_COUNT) clipped = true;
      axes[a][i] = c * capture.gPerCount;
    }
  }
  // Gravity: the average of each axis. A sensor at rest reads +1 g on the axis pointing up.
  const mean = axes.map((d) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += d[i];
    return s / n;
  });

  // 2. Into machine axes, with gravity removed.
  const inPlane = Math.hypot(mean[0], mean[1]);
  // How far the sensor's face is from vertical. Near 0 on a side plate, 90 lying flat.
  const leanDeg = (Math.atan2(Math.abs(mean[2]), inPlane) * 180) / Math.PI;
  const notOnSidePlate = leanDeg > MAX_LEAN_DEG;
  // Unit vector pointing up, in the sensor's X-Y plane. If the sensor is lying flat there is no telling, so its own Y is used.
  const ux = inPlane > 0.2 ? mean[0] / inPlane : 0;
  const uy = inPlane > 0.2 ? mean[1] / inPlane : 1;
  const mountAngleDeg = (Math.atan2(ux, uy) * 180) / Math.PI;
  const side = options.side === 'left' ? -1 : 1;
  {
    const [sx, sy, sz] = axes;
    for (let i = 0; i < n; i++) {
      const x = sx[i] - mean[0];
      const y = sy[i] - mean[1];
      sx[i] = (x * uy - y * ux) * side; // horizontal, toward discharge
      sy[i] = x * ux + y * uy; // up
      sz[i] = (sz[i] - mean[2]) * side; // toward the right side
    }
  }

  // 3. Running speed: the strongest peak in the spectrum.
  const size = nextPow2(n * 2);
  const power = new Float64Array(size / 2 + 1);
  const amp2 = new Float64Array(size / 2 + 1);
  for (let a = 0; a < 3; a++) {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let i = 0; i < n; i++) re[i] = axes[a][i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
    fft(re, im);
    for (let k = 0; k <= size / 2; k++) {
      const p = re[k] * re[k] + im[k] * im[k];
      amp2[k] += p;
      power[k] += p;
    }
  }
  const binHz = fs / size;
  const maxHz = Math.min(MAX_HZ, fs / 2.5);
  const kLo = Math.max(1, Math.ceil(MIN_HZ / binHz));
  const kHi = Math.min(size / 2 - 1, Math.floor(maxHz / binHz));
  // Weight by 1/f^2 (velocity) so a harmonic is not picked over the running speed.
  let kPeak = kLo;
  let best = -1;
  for (let k = kLo; k <= kHi; k++) {
    const v = power[k] / (k * k);
    if (v > best) { best = v; kPeak = k; }
  }
  // Fine-tune by finding the frequency where a fitted sine explains the most energy.
  const totalFit = (hz: number) => axes.reduce((s, d) => s + fitSine(d, hz, fs).power, 0);
  const span = (1.5 * fs) / n;
  let lo = Math.max(MIN_HZ * 0.5, kPeak * binHz - span);
  let hi = kPeak * binHz + span;
  const phi = (Math.sqrt(5) - 1) / 2;
  let c1 = hi - phi * (hi - lo);
  let c2 = lo + phi * (hi - lo);
  let f1 = totalFit(c1);
  let f2 = totalFit(c2);
  for (let iter = 0; iter < 24; iter++) {
    if (f1 > f2) { hi = c2; c2 = c1; f2 = f1; c1 = hi - phi * (hi - lo); f1 = totalFit(c1); }
    else { lo = c1; c1 = c2; f1 = f2; c2 = lo + phi * (hi - lo); f2 = totalFit(c2); }
  }
  const frequencyHz = (lo + hi) / 2;
  const w = 2 * Math.PI * frequencyHz;
  const mmPerG = (G0 * 1000) / (w * w); // movement amplitude in mm for 1 g at this speed

  // 4. Sine fit on each axis. As a complex number the fit is (a, -b).
  const fits = axes.map((d) => fitSine(d, frequencyHz, fs));
  const [xr, yr, zr] = fits.map((f) => f.a);
  const [xi, yi, zi] = fits.map((f) => -f.b);
  const axisPeak = [Math.hypot(xr, xi), Math.hypot(yr, yi), Math.hypot(zr, zi)];

  // 5. The ellipse traced by X and Y.
  const s = xr * xr + xi * xi + yr * yr + yi * yi;
  const pr = xr * xr - xi * xi + yr * yr - yi * yi;
  const pi = 2 * (xr * xi + yr * yi);
  const pAbs = Math.hypot(pr, pi);
  const major = Math.sqrt((s + pAbs) / 2);
  const minor = Math.sqrt(Math.max(0, (s - pAbs) / 2));
  const phase = -Math.atan2(pi, pr) / 2;
  const vx = xr * Math.cos(phase) - xi * Math.sin(phase);
  const vy = yr * Math.cos(phase) - yi * Math.sin(phase);
  let angleDeg = (Math.atan2(vy, vx) * 180) / Math.PI;
  if (angleDeg > 90) angleDeg -= 180;
  if (angleDeg <= -90) angleDeg += 180;

  const strokeMm = 2 * major * mmPerG;
  const lateralMm = 2 * axisPeak[2] * mmPerG;
  const noSignal = major < NO_SIGNAL_G;

  // Filtered signals for the charts, the min/max columns and the quality checks.
  const lowHz = Math.max(2, frequencyHz * 0.6);
  const highHz = Math.min(CHART_MAX_HZ, fs * 0.42);
  const accel = axes.map((d) => filterSeries(d, fs, lowHz, highHz, false));
  const disp = axes.map((d) => filterSeries(d, fs, lowHz, highHz, true));
  const from = Math.floor(n * 0.1);
  const to = Math.ceil(n * 0.9);

  const axisResult = (a: number): AxisResult => {
    const sorted = Float64Array.from(accel[a].subarray(from, to)).sort();
    return {
      peakG: round(axisPeak[a], 3),
      minG: round(percentile(sorted, 0.002), 3),
      maxG: round(percentile(sorted, 0.998), 3),
      strokeMm: round(2 * axisPeak[a] * mmPerG, 3),
    };
  };

  // Steadiness: the in-plane amplitude in five slices of the capture.
  const slices = 5;
  const sliceLen = Math.floor(n / slices);
  let sMin = Infinity, sMax = 0, sSum = 0;
  for (let k = 0; k < slices; k++) {
    const fx = fitSine(axes[0], frequencyHz, fs, k * sliceLen, (k + 1) * sliceLen);
    const fy = fitSine(axes[1], frequencyHz, fs, k * sliceLen, (k + 1) * sliceLen);
    const amp = Math.sqrt(fx.a * fx.a + fx.b * fx.b + fy.a * fy.a + fy.b * fy.b);
    sMin = Math.min(sMin, amp); sMax = Math.max(sMax, amp); sSum += amp;
  }
  const amplitudeSpread = sSum > 0 ? (sMax - sMin) / (sSum / slices) : 0;

  // Roughness: movement left over after the running speed and its harmonics are removed.
  let residual = 0;
  for (let a = 0; a < 2; a++) {
    const d = Float64Array.from(disp[a]);
    for (let h = 1; h <= 4; h++) {
      const hz = frequencyHz * h;
      if (hz >= highHz) break;
      const f = fitSine(d, hz, fs, from, to);
      const wh = (2 * Math.PI * hz) / fs;
      for (let i = from; i < to; i++) d[i] -= f.a * Math.cos(wh * i) + f.b * Math.sin(wh * i);
    }
    for (let i = from; i < to; i++) residual += d[i] * d[i];
  }
  const residualRms = Math.sqrt(residual / (to - from));
  const signalRms = Math.sqrt((major * major + minor * minor) / 2) * mmPerG;
  const roughness = signalRms > 0 ? residualRms / signalRms : 0;

  // Chart data.
  const mid = Math.floor(n / 2);
  const orbitHalf = Math.min(Math.floor(fs / 2), Math.floor((to - from) / 2));
  const waveLen = Math.min(Math.floor(fs * 0.45), to - from);
  const waveFrom = mid - Math.floor(waveLen / 2);
  const stepHz = 0.5;
  const spectrum: number[] = [];
  const hannSum = n / 2;
  for (let f = 0; f <= CHART_MAX_HZ + 1e-9; f += stepHz) {
    const k0 = Math.max(0, Math.round((f - stepHz / 2) / binHz));
    const k1 = Math.min(size / 2, Math.round((f + stepHz / 2) / binHz));
    let m = 0;
    for (let k = k0; k <= k1; k++) m = Math.max(m, amp2[k]);
    spectrum.push(round(Math.sqrt(m) / hannSum, 4));
  }

  return {
    analysisVersion: ANALYSIS_VERSION,
    sampleRateHz: round(fs, 2),
    sampleCount: n,
    durationS: round(n / fs, 2),
    frequencyHz: round(frequencyHz, 3),
    rpm: round(frequencyHz * 60, 1),
    strokeMm: round(strokeMm, 3),
    minorStrokeMm: round(2 * minor * mmPerG, 3),
    gForce: round(major, 3),
    angleDeg: round(angleDeg, 1),
    lateralMm: round(lateralMm, 3),
    lateralPctOfStroke: strokeMm > 0 ? round((lateralMm / strokeMm) * 100, 1) : 0,
    x: axisResult(0),
    y: axisResult(1),
    z: axisResult(2),
    mountAngleDeg: round(mountAngleDeg, 1),
    leanDeg: round(leanDeg, 1),
    quality: {
      clipped,
      unsteady: !noSignal && amplitudeSpread > UNSTEADY_SPREAD,
      amplitudeSpread: round(amplitudeSpread, 3),
      rough: !noSignal && roughness > ROUGH_LIMIT,
      roughness: round(roughness, 3),
      noSignal,
      notOnSidePlate,
    },
    charts: {
      orbit: {
        x: decimate(disp[0], mid - orbitHalf, mid + orbitHalf, 600, 3),
        y: decimate(disp[1], mid - orbitHalf, mid + orbitHalf, 600, 3),
      },
      wave: {
        dtS: 1 / fs,
        x: decimate(disp[0], waveFrom, waveFrom + waveLen, 400, 3),
        y: decimate(disp[1], waveFrom, waveFrom + waveLen, 400, 3),
        z: decimate(disp[2], waveFrom, waveFrom + waveLen, 400, 3),
      },
      spectrum: { stepHz, g: spectrum },
    },
  };
}

/** Which side plate a location is on. */
export function sideOf(location: string): 'left' | 'right' {
  return location.endsWith('Left') ? 'left' : 'right';
}
