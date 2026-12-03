/** Shared types for the analysis module. No UI or Bluetooth imports here. */

export type LocationKey = 'feedLeft' | 'feedRight' | 'dischargeLeft' | 'dischargeRight';

/** Reading order used by the app: feed end first, then discharge end. */
export const LOCATIONS: LocationKey[] = ['feedLeft', 'feedRight', 'dischargeLeft', 'dischargeRight'];

export const LOCATION_NAMES: Record<LocationKey, string> = {
  feedLeft: 'Feed Left',
  feedRight: 'Feed Right',
  dischargeLeft: 'Discharge Left',
  dischargeRight: 'Discharge Right',
};

export const LOCATION_SHORT: Record<LocationKey, string> = {
  feedLeft: 'Feed L',
  feedRight: 'Feed R',
  dischargeLeft: 'Disch L',
  dischargeRight: 'Disch R',
};

/**
 * One raw capture exactly as the sensor sent it.
 * Samples are interleaved x, y, z signed 16-bit counts in the sensor's own axes.
 */
export interface RawCapture {
  /** Sample rate measured by the sensor, in Hz. */
  sampleRateHz: number;
  /** g per count. For the 16 g range this is 16 / 32768. */
  gPerCount: number;
  /** Interleaved x, y, z. Length is 3 x the number of samples. */
  samples: Int16Array;
  /** True when the sensor itself saw a sample at the ceiling. */
  clippedBySensor?: boolean;
}

export interface AnalyzeOptions {
  /** Side plate the sensor was on, named standing at the feed end looking downstream. */
  side?: 'left' | 'right';
}

export interface AxisResult {
  /** Acceleration amplitude at the running speed, in g. */
  peakG: number;
  /** Lowest and highest acceleration seen in the filtered signal, in g. */
  minG: number;
  maxG: number;
  /** Peak-to-peak movement at the running speed, in mm. */
  strokeMm: number;
}

export interface ReadingQuality {
  clipped: boolean;
  /** Amplitude varied too much across the capture. */
  unsteady: boolean;
  /** Spread of amplitude across the capture, as a fraction of the mean. */
  amplitudeSpread: number;
  /** Orbit is a rough cloud instead of a clean line or ellipse. Re-seat and re-read. */
  rough: boolean;
  /** Movement not explained by the running speed and its harmonics, as a fraction of it. */
  roughness: number;
  /** Signal too small to analyse (machine off or sensor not on the machine). */
  noSignal: boolean;
  /** Gravity shows the sensor was not on a vertical plate, so directions cannot be trusted. */
  notOnSidePlate: boolean;
}

export interface ReadingResult {
  /** Bumped whenever the math changes, so old readings can be re-analysed. */
  analysisVersion: number;
  sampleRateHz: number;
  sampleCount: number;
  durationS: number;

  frequencyHz: number;
  rpm: number;
  /** Peak-to-peak movement along the long axis of the orbit, in mm. */
  strokeMm: number;
  /** Peak-to-peak width of the orbit across its long axis, in mm. 0 for a pure line. */
  minorStrokeMm: number;
  /** Acceleration amplitude along the long axis of the orbit, in g. */
  gForce: number;
  /**
   * Angle of the long axis in degrees, measured from horizontal toward up.
   * 0 is level toward discharge, 90 is straight up. Range -90 to 90.
   */
  angleDeg: number;
  /** Peak-to-peak side-to-side movement, in mm. */
  lateralMm: number;
  /** Lateral movement as a percent of stroke. */
  lateralPctOfStroke: number;

  x: AxisResult;
  y: AxisResult;
  z: AxisResult;

  /** How the sensor happened to be turned on the plate, in degrees. For information only. */
  mountAngleDeg: number;
  /** How far the sensor's face was from vertical, in degrees. Near 0 on a side plate. */
  leanDeg: number;

  quality: ReadingQuality;

  /** Data for the charts. Lengths in mm. */
  charts: {
    /** About one second of movement, for the orbit plot. */
    orbit: { x: number[]; y: number[] };
    /** About half a second of movement on each axis. */
    wave: { dtS: number; x: number[]; y: number[]; z: number[] };
    /** Acceleration spectrum from 0 to 200 Hz, in g. */
    spectrum: { stepHz: number; g: number[] };
  };
}

export interface WarningLimits {
  strokeCautionPct: number;
  strokeWarningPct: number;
  lateralCautionMm: number;
  lateralWarningMm: number;
  lateralWarningPctOfStroke: number;
  gMin: number;
  gMax: number;
  speedCautionPct: number;
  speedWarningPct: number;
  angleCautionDeg: number;
  angleWarningDeg: number;
}

/** Starting defaults from docs/build-list.md. Industry articles, not manufacturer specs. */
export const DEFAULT_LIMITS: WarningLimits = {
  strokeCautionPct: 5,
  strokeWarningPct: 10,
  lateralCautionMm: 1.5,
  lateralWarningMm: 2.0,
  lateralWarningPctOfStroke: 25,
  gMin: 3,
  gMax: 6,
  speedCautionPct: 2.5,
  speedWarningPct: 5,
  angleCautionDeg: 5,
  angleWarningDeg: 10,
};
