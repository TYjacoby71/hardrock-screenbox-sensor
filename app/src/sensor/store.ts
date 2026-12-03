/**
 * The one sensor connection the app holds, and its state for the screens.
 */
import { useSyncExternalStore } from 'react';
import { DemoSensor } from './demoSensor';
import type { FoundSensor, SensorLink } from './link';
import { SensorSession, type Baseline } from './session';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export interface SensorSnapshot {
  status: ConnectionStatus;
  name: string | null;
  isDemo: boolean;
  batteryPct: number | null;
  firmware: string | null;
  /** Kept for the life of the connection, so it is done once per visit, not once per corner. */
  baseline: Baseline | null;
  error: string | null;
}

let snapshot: SensorSnapshot = { status: 'disconnected', name: null, isDemo: false, batteryPct: null, firmware: null, baseline: null, error: null };
let session: SensorSession | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<SensorSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((l) => l());
}

export function useSensor(): SensorSnapshot {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => snapshot,
    () => snapshot
  );
}

export const getSensorSession = () => session;
export const getSensorSnapshot = () => snapshot;

async function adopt(link: SensorLink) {
  const s = new SensorSession(link);
  try {
    const info = await s.start();
    session = s;
    s.onBattery((pct) => set({ batteryPct: pct }));
    link.onDisconnect(() => {
      if (session === s) {
        session = null;
        set({ status: 'disconnected', name: null, batteryPct: null, firmware: null, baseline: null });
      }
    });
    set({ status: 'connected', name: link.name, isDemo: link.isDemo, batteryPct: s.batteryPct, firmware: info.firmware, baseline: null, error: null });
  } catch (e) {
    await s.close().catch(() => {});
    throw e;
  }
}

export async function connectDemoSensor(): Promise<void> {
  await disconnectSensor();
  set({ status: 'connecting', error: null });
  try {
    await adopt(new DemoSensor());
  } catch (e) {
    set({ status: 'disconnected', error: (e as Error).message });
  }
}

export async function connectSensor(found: FoundSensor): Promise<void> {
  await disconnectSensor();
  set({ status: 'connecting', error: null, name: found.name });
  try {
    const { connectBle } = await import('./bleLink');
    await adopt(await connectBle(found.id));
  } catch (e) {
    set({ status: 'disconnected', name: null, error: (e as Error).message || 'Could not connect to the sensor.' });
  }
}

export async function disconnectSensor(): Promise<void> {
  const s = session;
  session = null;
  if (s) await s.close().catch(() => {});
  set({ status: 'disconnected', name: null, batteryPct: null, firmware: null, baseline: null });
}

export async function takeBaseline(): Promise<Baseline> {
  if (!session) throw new Error('No sensor connected.');
  const baseline = await session.zero();
  set({ baseline });
  return baseline;
}

/** "Sensor SB-01 connected · Battery 82%" */
export function sensorLine(s: SensorSnapshot): string {
  if (s.status === 'connected') return `Sensor ${s.name} connected${s.batteryPct != null ? ` · Battery ${s.batteryPct}%` : ''}`;
  if (s.status === 'connecting') return 'Connecting to sensor…';
  return 'No sensor connected';
}

/** Motion the demo sensor plays back at each location: three healthy corners and one that is not. */
const DEMO_CORNERS: Record<string, { stroke: number; angleDeg: number; lateral: number; wanderMm: number }> = {
  feedLeft: { stroke: 1.011, angleDeg: 45, lateral: 0.6, wanderMm: 0 },
  feedRight: { stroke: 1.0, angleDeg: 44, lateral: 0.7, wanderMm: 0 },
  dischargeLeft: { stroke: 0.989, angleDeg: 46, lateral: 0.8, wanderMm: 0 },
  dischargeRight: { stroke: 0.867, angleDeg: 52, lateral: 2.4, wanderMm: 0.25 },
};

/** In demo mode, sets up what the next reading will contain. Does nothing with a real sensor. */
export function prepareDemoReading(location: string, nameplateRpm: number | null, nameplateStrokeMm: number | null): void {
  const link = session?.link;
  if (!(link instanceof DemoSensor)) return;
  const corner = DEMO_CORNERS[location] ?? DEMO_CORNERS.feedLeft;
  const stroke = (nameplateStrokeMm ?? 9) * corner.stroke;
  link.motion = {
    hz: (nameplateRpm ?? 900) / 60,
    strokeMm: stroke,
    angleDeg: corner.angleDeg,
    lateralMm: corner.lateral * ((nameplateStrokeMm ?? 9) / 9),
    wanderMm: corner.wanderMm * ((nameplateStrokeMm ?? 9) / 9),
    inclinationDeg: 0.5,
    noiseG: 0.03,
  };
  // A real sensor sits upside down on one side of the machine; the demo does the same.
  link.upsideDown = location.endsWith('Left');
}
