/**
 * The sender's behaviour, without a database or a network: storage and config
 * are mocked so we can check what it POSTs and how it treats success, refusal
 * and no-signal.
 */
import { brand } from '@/config/brand';

// A build with sending switched on and an endpoint set.
jest.mock('@/sync/config', () => ({
  SYNC: { enabled: true, endpoint: 'https://office.example.com/reports', label: 'the office', headers: { 'x-key': 'abc' }, includeRawCaptures: false },
  isSyncConfigured: () => true,
}));

const mockAttempts: { testId: string; error: string | null }[] = [];
let mockPending: { testId: string }[] = [];

jest.mock('@/storage', () => ({
  pendingSyncItems: async () => mockPending,
  markSyncAttempt: async (testId: string, error: string | null) => { mockAttempts.push({ testId, error }); mockPending = mockPending.filter((p) => p.testId !== testId || error !== null); },
  getTest: async (id: string) => ({ test: { id, name: 'T', description: '', testedBy: 'Tech', loadCondition: 'underLoad', createdAt: 1, limits: null, nameplateRpm: 900, machineId: 'm1' }, corners: {} }),
  getMachine: async () => ({ id: 'm1', name: 'Screen 1', make: '', model: '', serial: 'S1', driveType: null, motion: null, mounting: null, decks: 2, screening: null, nameplateRpm: 900, nameplateStrokeMm: 9, location: { latitude: 1, longitude: 2, accuracyM: 5, source: 'auto' } }),
  listReadings: async () => ({ feedLeft: { capturedAt: 1, sensorName: 'SB-00', firmware: 'v1', summary: { strokeMm: 7 }, result: { strokeMm: 7 } } }),
  getRawCapture: async () => null,
}));

import { buildSyncPayload, flushSyncQueue } from '@/sync';

beforeEach(() => { mockAttempts.length = 0; mockPending = []; (globalThis as any).fetch = undefined; });

test('builds a payload with the test, machine, location and readings', async () => {
  const p = await buildSyncPayload('t1');
  expect(p).not.toBeNull();
  expect(p!.schema).toBe(1);
  expect(p!.app).toBe(brand.appName);
  expect((p!.test as any).id).toBe('t1');
  expect((p!.machine as any).serial).toBe('S1');
  expect((p!.location as any).latitude).toBe(1);
  expect(Object.keys(p!.readings)).toEqual(['feedLeft']);
  expect(p!.rawCaptures).toBeUndefined();
});

test('a report that is accepted is marked sent and sends the configured headers', async () => {
  mockPending = [{ testId: 't1' }];
  const seen: any[] = [];
  (globalThis as any).fetch = jest.fn(async (url: string, init: any) => { seen.push({ url, init }); return { ok: true, status: 200 }; });
  const sent = await flushSyncQueue();
  expect(sent).toBe(1);
  expect(seen[0].url).toBe('https://office.example.com/reports');
  expect(seen[0].init.headers['x-key']).toBe('abc');
  expect(seen[0].init.headers['Content-Type']).toBe('application/json');
  expect(mockAttempts).toEqual([{ testId: 't1', error: null }]);
});

test('a refused report is kept and marked with the status', async () => {
  mockPending = [{ testId: 't1' }];
  (globalThis as any).fetch = jest.fn(async () => ({ ok: false, status: 500 }));
  const sent = await flushSyncQueue();
  expect(sent).toBe(0);
  expect(mockAttempts[0].error).toMatch(/500/);
});

test('no signal stops the flush and leaves everything queued', async () => {
  mockPending = [{ testId: 't1' }, { testId: 't2' }];
  (globalThis as any).fetch = jest.fn(async () => { throw new Error('Network request failed'); });
  const sent = await flushSyncQueue();
  expect(sent).toBe(0);
  expect(mockAttempts).toHaveLength(1); // stopped after the first failure
  expect(mockPending).toHaveLength(2);
});
