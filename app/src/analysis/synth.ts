/**
 * Makes a raw capture from known motion. Used by the tests and by the demo
 * sensor, so the app can be exercised without hardware.
 */
import { G0 } from './analyze';
import type { RawCapture } from './types';

export interface SynthOptions {
  sampleRateHz?: number;
  durationS?: number;
  fullScaleG?: number;
  hz: number;
  /** Peak-to-peak stroke along the line of motion, in mm. */
  strokeMm: number;
  /** Angle of the line of motion from the flow direction, in degrees. */
  angleDeg: number;
  /** Peak-to-peak width of the orbit across the line of motion, in mm. */
  minorStrokeMm?: number;
  /** Peak-to-peak lateral movement, in mm. */
  lateralMm?: number;
  /** Deck slope down toward discharge, in degrees. */
  inclinationDeg?: number;
  /** Random acceleration noise, g rms per axis. */
  noiseG?: number;
  /** Size of a second-harmonic component as a fraction of the main one. */
  harmonic?: number;
  /** Low-frequency wander of the in-plane movement, mm rms. Makes a rough orbit. */
  wanderMm?: number;
  seed?: number;
}

/** Small repeatable random number generator. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function synthCapture(o: SynthOptions): RawCapture {
  const fs = o.sampleRateHz ?? 833;
  const n = Math.round(fs * (o.durationS ?? 10));
  const fullScale = o.fullScaleG ?? 16;
  const gPerCount = fullScale / 32768;
  const w = 2 * Math.PI * o.hz;
  const toG = (mmAmp: number, wr: number) => ((mmAmp / 1000) * wr * wr) / G0;
  const major = toG(o.strokeMm / 2, w);
  const minor = toG((o.minorStrokeMm ?? 0) / 2, w);
  const lateral = toG((o.lateralMm ?? 0) / 2, w);
  const ang = (o.angleDeg * Math.PI) / 180;
  const incl = ((o.inclinationDeg ?? 0) * Math.PI) / 180;
  const rand = rng(o.seed ?? 7);
  const gauss = () => {
    const u = Math.max(rand(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
  // Wander: a few slow sine waves at odd frequencies between the running speed and 3x it.
  const wander = [1.37, 1.83, 2.41, 2.77].map((m) => ({ w: w * m, px: rand() * 6.28, py: rand() * 6.28 }));
  const wanderAmp = ((o.wanderMm ?? 0) * Math.SQRT2) / Math.sqrt(wander.length);

  const samples = new Int16Array(n * 3);
  const clamp = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v / gPerCount)));
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    const c = Math.cos(w * t);
    const s = Math.sin(w * t);
    const h = (o.harmonic ?? 0) * Math.cos(2 * w * t + 0.6);
    // Along the line of motion (u) and across it (v).
    const u = major * (c + h);
    const v = minor * s;
    let x = u * Math.cos(ang) - v * Math.sin(ang);
    let y = u * Math.sin(ang) + v * Math.cos(ang);
    let z = lateral * Math.cos(w * t + 1.1);
    for (const k of wander) {
      x += toG(wanderAmp, k.w) * Math.cos(k.w * t + k.px);
      y += toG(wanderAmp, k.w) * Math.cos(k.w * t + k.py);
    }
    // Gravity as the sensor reads it at rest.
    x += -Math.sin(incl);
    y += Math.cos(incl);
    const noise = o.noiseG ?? 0;
    if (noise) { x += noise * gauss(); y += noise * gauss(); z += noise * gauss(); }
    samples[i * 3] = clamp(x);
    samples[i * 3 + 1] = clamp(y);
    samples[i * 3 + 2] = clamp(z);
  }
  return { sampleRateHz: fs, gPerCount, samples };
}
