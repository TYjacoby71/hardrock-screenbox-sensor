/**
 * Sends finished reports to the back office, so a fleet-wide picture can be
 * built from what the sales technicians measure.
 *
 * It is off in the shipped app. A build turns it on by setting an endpoint and
 * sync.enabled in src/config/brand.json (see ./config). Until then every
 * function here does nothing, and no data leaves the phone.
 *
 * How it works when on:
 * - A whole test (four readings) is queued when it finishes.
 * - The queue is flushed on app start and after each test, and whatever cannot
 *   be sent (no signal on site) stays queued for next time.
 * - The technician is told at first launch and can turn it off in Settings.
 *
 * All uploads go through this one module.
 */
import { brand } from '../config/brand';
import {
  getMachine, getRawCapture, getTest, listReadings, markSyncAttempt, pendingSyncItems,
} from '../storage';
import { LOCATIONS, type LocationKey } from '../analysis';
import { samplesToBytes } from '../sensor/protocol';
import { SYNC, isSyncConfigured } from './config';

export { SYNC, isSyncConfigured } from './config';

/** The shape POSTed for one test. Versioned so the receiver can cope with changes. */
export interface SyncPayload {
  schema: 1;
  app: string;
  sentAt: string;
  test: unknown;
  machine: unknown;
  location: unknown;
  readings: Record<string, unknown>;
  rawCaptures?: Record<string, { sampleRateHz: number; gPerCount: number; clippedBySensor: boolean; samplesBase64: string }>;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  // global.btoa exists in React Native (Hermes) and on web.
  return btoa(binary);
}

/** Assembles everything the office needs about one finished test. Null if the test is gone. */
export async function buildSyncPayload(testId: string): Promise<SyncPayload | null> {
  const overview = await getTest(testId);
  if (!overview) return null;
  const test = overview.test;
  const machine = test.machineId ? await getMachine(test.machineId) : null;
  const readings = await listReadings(testId);

  const readingsOut: Record<string, unknown> = {};
  for (const k of LOCATIONS) {
    const r = readings[k];
    if (r) readingsOut[k] = { capturedAt: r.capturedAt, sensorName: r.sensorName, firmware: r.firmware, summary: r.summary, result: r.result };
  }

  const payload: SyncPayload = {
    schema: 1,
    app: brand.appName,
    sentAt: new Date().toISOString(),
    test: { id: test.id, name: test.name, description: test.description, testedBy: test.testedBy, loadCondition: test.loadCondition, createdAt: test.createdAt, limits: test.limits, nameplateRpm: test.nameplateRpm },
    machine: machine && { id: machine.id, name: machine.name, make: machine.make, model: machine.model, serial: machine.serial, driveType: machine.driveType, motion: machine.motion, mounting: machine.mounting, decks: machine.decks, screening: machine.screening, nameplateRpm: machine.nameplateRpm, nameplateStrokeMm: machine.nameplateStrokeMm },
    location: machine?.location ?? null,
    readings: readingsOut,
  };

  if (SYNC.includeRawCaptures) {
    const raw: NonNullable<SyncPayload['rawCaptures']> = {};
    for (const k of LOCATIONS) {
      const cap = await getRawCapture(testId, k as LocationKey);
      if (cap) raw[k] = { sampleRateHz: cap.sampleRateHz, gPerCount: cap.gPerCount, clippedBySensor: !!cap.clippedBySensor, samplesBase64: bytesToBase64(samplesToBytes(cap.samples)) };
    }
    payload.rawCaptures = raw;
  }
  return payload;
}


let flushing = false;

/**
 * Sends everything waiting, oldest first. Safe to call often: it does nothing
 * when sending is off, when nothing is queued, or when a flush is already running.
 * Returns how many went up this time.
 */
export async function flushSyncQueue(): Promise<number> {
  if (!isSyncConfigured() || flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    const pending = await pendingSyncItems();
    for (const item of pending) {
      try {
        const payload = await buildSyncPayload(item.testId);
        if (!payload) { await markSyncAttempt(item.testId, 'The test was deleted before it could be sent.'); continue; }
        const res = await fetch(SYNC.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...SYNC.headers },
          body: JSON.stringify(payload),
        });
        if (!res.ok) { await markSyncAttempt(item.testId, `The office refused the report (${res.status}).`); continue; }
        await markSyncAttempt(item.testId, null);
        sent++;
      } catch (e) {
        // Almost always no signal on site. Leave it queued and stop; try again later.
        await markSyncAttempt(item.testId, (e as Error).message || 'No connection.');
        break;
      }
    }
  } finally {
    flushing = false;
  }
  return sent;
}
