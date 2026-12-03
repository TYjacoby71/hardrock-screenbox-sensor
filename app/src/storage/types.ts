import type { LocationKey, ReadingResult, WarningLimits } from '../analysis/types';
import type { CornerValues } from '../analysis/warnings';

export type DriveType = 'bruteForce' | 'twoMass' | 'other';
export type MotionType = 'linear' | 'circular' | 'elliptical';
export type MountingType = 'horizontal' | 'inclined' | 'multiSlope';
export type ScreeningType = 'wet' | 'dry';
export type LoadCondition = 'underLoad' | 'empty';

export const DRIVE_LABELS: Record<DriveType, string> = { bruteForce: 'Brute force (single mass)', twoMass: 'Two-mass (natural frequency)', other: 'Other' };
export const DRIVE_SHORT: Record<DriveType, string> = { bruteForce: 'Brute force', twoMass: 'Two-mass', other: 'Other' };
export const MOTION_LABELS: Record<MotionType, string> = { linear: 'Linear', circular: 'Circular', elliptical: 'Elliptical' };
export const MOUNTING_LABELS: Record<MountingType, string> = { horizontal: 'Horizontal', inclined: 'Inclined', multiSlope: 'Multi-slope (banana)' };
export const MOUNTING_SHORT: Record<MountingType, string> = { horizontal: 'Horizontal', inclined: 'Inclined', multiSlope: 'Multi-slope' };
export const SCREENING_LABELS: Record<ScreeningType, string> = { wet: 'Wet', dry: 'Dry' };
export const LOAD_LABELS: Record<LoadCondition, string> = { underLoad: 'Under load', empty: 'Empty' };

export interface Company { id: string; name: string; createdAt: number }
export interface Site { id: string; companyId: string; name: string; createdAt: number }
export interface Area { id: string; siteId: string; name: string; description: string; createdAt: number }

export interface DeckMedia { mediaType: string; opening: string; wireOrPanelSize: string; mediaWeight: string }

/** Optional details on machine setup. Free text, as written on site. */
export interface AdvancedData {
  decks: DeckMedia[];
  addedWeight: string;
  motorPower: string;
  springs: string;
  feedRate: string;
  materialNotes: string;
}

export const EMPTY_ADVANCED: AdvancedData = { decks: [], addedWeight: '', motorPower: '', springs: '', feedRate: '', materialNotes: '' };
export const EMPTY_DECK: DeckMedia = { mediaType: '', opening: '', wireOrPanelSize: '', mediaWeight: '' };

/** A point on the map, from the phone's location. */
export interface GeoPoint {
  latitude: number;
  longitude: number;
  /** How far off the phone says it might be, in metres. */
  accuracyM: number | null;
}

/** Where a machine is. 'auto' follows the latest readings; 'manual' was set by the user and stays. */
export type MachineLocation = GeoPoint & { source: 'auto' | 'manual' };

export interface Machine {
  id: string;
  areaId: string;
  name: string;
  description: string;
  make: string;
  model: string;
  serial: string;
  /** File on this device, or null. */
  photoUri: string | null;
  driveType: DriveType | null;
  motion: MotionType | null;
  mounting: MountingType | null;
  decks: number | null;
  screening: ScreeningType | null;
  nameplateRpm: number | null;
  /** Always millimetres. */
  nameplateStrokeMm: number | null;
  staticLoad: string;
  dynamicLoad: string;
  limits: WarningLimits;
  advanced: AdvancedData;
  /** Map position, or null if location was never allowed or captured. */
  location: MachineLocation | null;
  /** Name of the machine this setup was duplicated from, if any. */
  copiedFrom: string | null;
  /** Set when the box was replaced. The record and its reports are kept. */
  archivedAt: number | null;
  createdAt: number;
}

export interface Test {
  id: string;
  /** Null for a quick test not yet filed under a machine. */
  machineId: string | null;
  name: string;
  description: string;
  testedBy: string;
  loadCondition: LoadCondition;
  createdAt: number;
  /**
   * The warning limits this test was judged against, frozen when its last
   * reading was saved. Null until the first reading.
   */
  limits: WarningLimits | null;
  /** Nameplate speed at that time, frozen with the limits. */
  nameplateRpm: number | null;
}

/** The few numbers lists, trends and warnings need, kept apart from the heavy chart data. */
export type ReadingSummary = CornerValues;

export interface Reading {
  id: string;
  testId: string;
  location: LocationKey;
  capturedAt: number;
  sensorName: string;
  firmware: string;
  summary: ReadingSummary;
  result: ReadingResult;
}

export interface MachinePath { company: Company; site: Site; area: Area }

export interface TestOverview {
  test: Test;
  /** Summaries of the readings taken so far. */
  corners: Partial<Record<LocationKey, ReadingSummary>>;
}

export interface SearchHit {
  kind: 'company' | 'site' | 'area' | 'machine';
  id: string;
  title: string;
  subtitle: string;
  /** Where tapping the result goes. */
  href: string;
}
