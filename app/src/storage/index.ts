/**
 * The storage layer. Screens read and write only through this file, so a
 * cloud backup or sync can be added here later without touching the screens.
 * Every write saves straight away and tells the screens to refresh.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeCapture, sideOf } from '../analysis/analyze';
import { DEFAULT_LIMITS, LOCATIONS, type LocationKey, type RawCapture, type ReadingResult, type WarningLimits } from '../analysis/types';
import type { Units } from '../analysis/units';
import { bytesToSamples, samplesToBytes } from '../sensor/protocol';
import { isSyncConfigured } from '../sync/config';
import { getDb } from './db';
import {
  EMPTY_ADVANCED, type AdvancedData, type Area, type Company, type GeoPoint, type Machine, type MachinePath, type Reading,
  type ReadingSummary, type SearchHit, type Site, type Test, type TestOverview,
} from './types';

export * from './types';

// ---- change notifications ----

const listeners = new Set<() => void>();
function changed() { listeners.forEach((l) => l()); }

/**
 * Runs a read and re-runs it whenever anything is saved.
 * `data` is undefined until the first read finishes.
 */
export function useStored<T>(read: () => Promise<T>, deps: unknown[]): { data: T | undefined; error: Error | null } {
  const [state, setState] = useState<{ data: T | undefined; error: Error | null }>({ data: undefined, error: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableRead = useCallback(read, deps);
  const generation = useRef(0);
  useEffect(() => {
    const run = () => {
      const mine = ++generation.current;
      stableRead().then(
        (data) => { if (mine === generation.current) setState({ data, error: null }); },
        (error) => { if (mine === generation.current) setState({ data: undefined, error }); }
      );
    };
    run();
    listeners.add(run);
    return () => { listeners.delete(run); generation.current++; };
  }, [stableRead]);
  return state;
}

// ---- helpers ----

export function newId(): string {
  let s = '';
  for (let i = 0; i < 32; i++) {
    s += Math.floor(Math.random() * 16).toString(16);
    if (i === 7 || i === 11 || i === 15 || i === 19) s += '-';
  }
  return s;
}

const now = () => Date.now();

function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try { return JSON.parse(text) as T; } catch { return fallback; }
}

/** Builds "UPDATE table SET a = ?, b = ? ..." from the fields that were given. */
async function update(table: string, id: string, columns: Record<string, unknown>): Promise<void> {
  const keys = Object.keys(columns).filter((k) => columns[k] !== undefined);
  if (keys.length === 0) return;
  const db = await getDb();
  const sql = `UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`;
  await db.runAsync(sql, [...keys.map((k) => columns[k] as string | number | null), now(), id]);
  changed();
}

async function remove(table: string, id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`DELETE FROM ${table} WHERE id = ?`, id);
  changed();
}

// ---- settings ----

export async function getSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  changed();
}

export async function getUnits(): Promise<Units> {
  return (await getSetting('units')) === 'in' ? 'in' : 'mm';
}

export const setUnits = (u: Units) => setSetting('units', u);

/** The units switch, shared by every screen. Millimetres until the stored choice loads. */
export function useUnits(): Units {
  return useStored(getUnits, []).data ?? 'mm';
}

// ---- sending reports to the back office ----
//
// The sender itself lives in src/sync. This layer only owns the queue rows and
// the on/off setting. When sending is turned off in the build, nothing is queued
// and these functions are harmless no-ops.

export interface SyncItem {
  testId: string;
  status: 'pending' | 'sent';
  queuedAt: number;
  attempts: number;
  lastAttemptAt: number | null;
  lastError: string | null;
  sentAt: number | null;
}

interface SyncRow { test_id: string; status: string; queued_at: number; attempts: number; last_attempt_at: number | null; last_error: string | null; sent_at: number | null }
const toSyncItem = (r: SyncRow): SyncItem => ({
  testId: r.test_id, status: r.status === 'sent' ? 'sent' : 'pending', queuedAt: r.queued_at,
  attempts: r.attempts, lastAttemptAt: r.last_attempt_at, lastError: r.last_error, sentAt: r.sent_at,
});

/** The technician's own on/off choice. Default on once the build supports sending. */
export async function getSyncOptIn(): Promise<boolean> {
  return (await getSetting('syncOptIn')) !== 'off';
}
export const setSyncOptIn = (on: boolean) => setSetting('syncOptIn', on ? 'on' : 'off');

/** Adds a completed test to the send queue, if sending is configured and the technician left it on. */
export async function maybeQueueForSync(testId: string): Promise<void> {
  if (!isSyncConfigured() || !(await getSyncOptIn())) return;
  const readings = await listReadings(testId);
  if (LOCATIONS.filter((k) => readings[k]).length < 4) return; // only whole tests
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO sync_queue (test_id, status, queued_at) VALUES (?, 'pending', ?)
     ON CONFLICT(test_id) DO UPDATE SET status = 'pending', queued_at = excluded.queued_at, last_error = NULL`,
    testId, now());
  changed();
}

export async function listSyncQueue(): Promise<SyncItem[]> {
  const db = await getDb();
  return (await db.getAllAsync<SyncRow>('SELECT * FROM sync_queue ORDER BY queued_at')).map(toSyncItem);
}

export async function pendingSyncItems(): Promise<SyncItem[]> {
  const db = await getDb();
  return (await db.getAllAsync<SyncRow>("SELECT * FROM sync_queue WHERE status = 'pending' ORDER BY queued_at")).map(toSyncItem);
}

export async function markSyncAttempt(testId: string, error: string | null): Promise<void> {
  const db = await getDb();
  if (error === null) {
    await db.runAsync("UPDATE sync_queue SET status = 'sent', sent_at = ?, last_attempt_at = ?, last_error = NULL, attempts = attempts + 1 WHERE test_id = ?", now(), now(), testId);
  } else {
    await db.runAsync("UPDATE sync_queue SET last_attempt_at = ?, last_error = ?, attempts = attempts + 1 WHERE test_id = ?", now(), error, testId);
  }
  changed();
}

export interface SyncCounts { pending: number; sent: number }
export async function syncCounts(): Promise<SyncCounts> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ pending: number; sent: number }>(
    "SELECT SUM(status = 'pending') AS pending, SUM(status = 'sent') AS sent FROM sync_queue");
  return { pending: r?.pending ?? 0, sent: r?.sent ?? 0 };
}

// ---- companies ----

interface CompanyRow { id: string; name: string; created_at: number }
const toCompany = (r: CompanyRow): Company => ({ id: r.id, name: r.name, createdAt: r.created_at });

export interface CompanyListItem extends Company { sites: number; areas: number; machines: number }

export async function listCompanies(): Promise<CompanyListItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<CompanyRow & { sites: number; areas: number; machines: number }>(`
    SELECT c.*,
      (SELECT COUNT(*) FROM sites s WHERE s.company_id = c.id) AS sites,
      (SELECT COUNT(*) FROM areas a JOIN sites s ON a.site_id = s.id WHERE s.company_id = c.id) AS areas,
      (SELECT COUNT(*) FROM machines m JOIN areas a ON m.area_id = a.id JOIN sites s ON a.site_id = s.id
        WHERE s.company_id = c.id AND m.archived_at IS NULL) AS machines
    FROM companies c ORDER BY c.name COLLATE NOCASE`);
  return rows.map((r) => ({ ...toCompany(r), sites: r.sites, areas: r.areas, machines: r.machines }));
}

export async function getCompany(id: string): Promise<Company | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<CompanyRow>('SELECT * FROM companies WHERE id = ?', id);
  return r ? toCompany(r) : null;
}

export async function addCompany(name: string): Promise<string> {
  const db = await getDb();
  const id = newId();
  await db.runAsync('INSERT INTO companies (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', id, name, now(), now());
  changed();
  return id;
}

export const renameCompany = (id: string, name: string) => update('companies', id, { name });
export const deleteCompany = (id: string) => remove('companies', id);

// ---- sites and areas ----

export interface AreaListItem extends Area { machines: number; lastTestAt: number | null }
export interface SiteWithAreas extends Site { areas: AreaListItem[] }

export async function listSites(companyId: string): Promise<SiteWithAreas[]> {
  const db = await getDb();
  const sites = await db.getAllAsync<{ id: string; company_id: string; name: string; created_at: number }>(
    'SELECT * FROM sites WHERE company_id = ? ORDER BY name COLLATE NOCASE', companyId);
  const areas = await db.getAllAsync<{ id: string; site_id: string; name: string; description: string; created_at: number; machines: number; last_test: number | null }>(`
    SELECT a.*,
      (SELECT COUNT(*) FROM machines m WHERE m.area_id = a.id AND m.archived_at IS NULL) AS machines,
      (SELECT MAX(t.created_at) FROM tests t JOIN machines m ON t.machine_id = m.id WHERE m.area_id = a.id) AS last_test
    FROM areas a JOIN sites s ON a.site_id = s.id WHERE s.company_id = ? ORDER BY a.name COLLATE NOCASE`, companyId);
  return sites.map((s) => ({
    id: s.id, companyId: s.company_id, name: s.name, createdAt: s.created_at,
    areas: areas.filter((a) => a.site_id === s.id).map((a) => ({
      id: a.id, siteId: a.site_id, name: a.name, description: a.description, createdAt: a.created_at, machines: a.machines, lastTestAt: a.last_test,
    })),
  }));
}

export async function addSite(companyId: string, name: string): Promise<string> {
  const db = await getDb();
  const id = newId();
  await db.runAsync('INSERT INTO sites (id, company_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', id, companyId, name, now(), now());
  changed();
  return id;
}

export const renameSite = (id: string, name: string) => update('sites', id, { name });
export const deleteSite = (id: string) => remove('sites', id);

export async function addArea(siteId: string, name: string, description = ''): Promise<string> {
  const db = await getDb();
  const id = newId();
  await db.runAsync('INSERT INTO areas (id, site_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', id, siteId, name, description, now(), now());
  changed();
  return id;
}

export const updateArea = (id: string, patch: { name?: string; description?: string }) => update('areas', id, patch);
export const deleteArea = (id: string) => remove('areas', id);

/** An area with the company and site it belongs to. */
export async function getAreaPath(areaId: string): Promise<MachinePath | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{
    a_id: string; a_name: string; a_desc: string; a_created: number;
    s_id: string; s_name: string; s_created: number;
    c_id: string; c_name: string; c_created: number;
  }>(`SELECT a.id a_id, a.name a_name, a.description a_desc, a.created_at a_created,
        s.id s_id, s.name s_name, s.created_at s_created,
        c.id c_id, c.name c_name, c.created_at c_created
      FROM areas a JOIN sites s ON a.site_id = s.id JOIN companies c ON s.company_id = c.id WHERE a.id = ?`, areaId);
  if (!r) return null;
  return {
    company: { id: r.c_id, name: r.c_name, createdAt: r.c_created },
    site: { id: r.s_id, companyId: r.c_id, name: r.s_name, createdAt: r.s_created },
    area: { id: r.a_id, siteId: r.s_id, name: r.a_name, description: r.a_desc, createdAt: r.a_created },
  };
}

export const pathText = (p: MachinePath) => `${p.company.name} › ${p.site.name} › ${p.area.name}`;

// ---- machines ----

interface MachineRow {
  id: string; area_id: string; name: string; description: string; make: string; model: string; serial: string;
  photo_uri: string | null; drive_type: string | null; motion: string | null; mounting: string | null; decks: number | null;
  screening: string | null; nameplate_rpm: number | null; nameplate_stroke_mm: number | null; static_load: string;
  dynamic_load: string; limits_json: string; advanced_json: string; copied_from: string | null; archived_at: number | null; created_at: number;
  latitude: number | null; longitude: number | null; location_accuracy_m: number | null; location_source: string | null;
}

const toMachine = (r: MachineRow): Machine => ({
  id: r.id, areaId: r.area_id, name: r.name, description: r.description, make: r.make, model: r.model, serial: r.serial,
  photoUri: r.photo_uri, driveType: r.drive_type as Machine['driveType'], motion: r.motion as Machine['motion'],
  mounting: r.mounting as Machine['mounting'], decks: r.decks, screening: r.screening as Machine['screening'],
  nameplateRpm: r.nameplate_rpm, nameplateStrokeMm: r.nameplate_stroke_mm, staticLoad: r.static_load, dynamicLoad: r.dynamic_load,
  limits: { ...DEFAULT_LIMITS, ...parseJson<Partial<WarningLimits>>(r.limits_json, {}) },
  advanced: { ...EMPTY_ADVANCED, ...parseJson<Partial<AdvancedData>>(r.advanced_json, {}) },
  copiedFrom: r.copied_from, archivedAt: r.archived_at, createdAt: r.created_at,
  location: r.latitude != null && r.longitude != null
    ? { latitude: r.latitude, longitude: r.longitude, accuracyM: r.location_accuracy_m, source: r.location_source === 'manual' ? 'manual' : 'auto' }
    : null,
});

const MACHINE_COLUMNS: Record<string, string> = {
  name: 'name', description: 'description', make: 'make', model: 'model', serial: 'serial', photoUri: 'photo_uri',
  driveType: 'drive_type', motion: 'motion', mounting: 'mounting', decks: 'decks', screening: 'screening',
  nameplateRpm: 'nameplate_rpm', nameplateStrokeMm: 'nameplate_stroke_mm', staticLoad: 'static_load', dynamicLoad: 'dynamic_load',
};

export interface MachineListItem { machine: Machine; reports: number; latest: TestOverview | null }

export async function listMachines(areaId: string): Promise<MachineListItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<MachineRow>('SELECT * FROM machines WHERE area_id = ? ORDER BY archived_at IS NOT NULL, created_at', areaId);
  const out: MachineListItem[] = [];
  for (const r of rows) {
    const tests = await listTests(r.id);
    out.push({ machine: toMachine(r), reports: tests.length, latest: tests[0] ?? null });
  }
  return out;
}

export async function getMachine(id: string): Promise<Machine | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<MachineRow>('SELECT * FROM machines WHERE id = ?', id);
  return r ? toMachine(r) : null;
}

async function insertMachine(m: Omit<Machine, 'createdAt'>): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO machines (id, area_id, name, description, make, model, serial, photo_uri, drive_type, motion, mounting, decks, screening,
      nameplate_rpm, nameplate_stroke_mm, static_load, dynamic_load, limits_json, advanced_json, copied_from, archived_at, created_at, updated_at,
      latitude, longitude, location_accuracy_m, location_source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [m.id, m.areaId, m.name, m.description, m.make, m.model, m.serial, m.photoUri, m.driveType, m.motion, m.mounting, m.decks, m.screening,
      m.nameplateRpm, m.nameplateStrokeMm, m.staticLoad, m.dynamicLoad, JSON.stringify(m.limits), JSON.stringify(m.advanced), m.copiedFrom, m.archivedAt, now(), now(),
      m.location?.latitude ?? null, m.location?.longitude ?? null, m.location?.accuracyM ?? null, m.location?.source ?? null]);
  changed();
}

export async function addMachine(areaId: string, name: string): Promise<string> {
  const id = newId();
  await insertMachine({
    id, areaId, name, description: '', make: '', model: '', serial: '', photoUri: null, driveType: null, motion: null, mounting: null,
    decks: null, screening: null, nameplateRpm: null, nameplateStrokeMm: null, staticLoad: '', dynamicLoad: '',
    limits: { ...DEFAULT_LIMITS }, advanced: { ...EMPTY_ADVANCED }, copiedFrom: null, archivedAt: null, location: null,
  });
  return id;
}

export type MachinePatch = Partial<Pick<Machine,
  'name' | 'description' | 'make' | 'model' | 'serial' | 'photoUri' | 'driveType' | 'motion' | 'mounting' | 'decks' | 'screening' |
  'nameplateRpm' | 'nameplateStrokeMm' | 'staticLoad' | 'dynamicLoad' | 'limits' | 'advanced'>>;

export async function updateMachine(id: string, patch: MachinePatch): Promise<void> {
  const columns: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'limits') columns.limits_json = JSON.stringify(value);
    else if (key === 'advanced') columns.advanced_json = JSON.stringify(value);
    else if (MACHINE_COLUMNS[key]) columns[MACHINE_COLUMNS[key]] = value;
  }
  await update('machines', id, columns);
}

export const deleteMachine = (id: string) => remove('machines', id);

/** Sets the machine's map position by hand, or clears it with null. A cleared position is filled again by the next test. */
export async function setMachineLocation(id: string, point: GeoPoint | null): Promise<void> {
  await update('machines', id, {
    latitude: point?.latitude ?? null, longitude: point?.longitude ?? null, location_accuracy_m: point?.accuracyM ?? null,
    location_source: point ? 'manual' : null,
  });
}

/**
 * Puts the machine at the average of where the phone was for this test's readings.
 * A position the user set by hand is left alone.
 */
async function placeMachineFromTest(testId: string): Promise<void> {
  const db = await getDb();
  const test = await db.getFirstAsync<{ machine_id: string | null }>('SELECT machine_id FROM tests WHERE id = ?', testId);
  if (!test?.machine_id) return;
  const machine = await db.getFirstAsync<{ location_source: string | null }>('SELECT location_source FROM machines WHERE id = ?', test.machine_id);
  if (!machine || machine.location_source === 'manual') return;
  const fixes = await db.getAllAsync<{ latitude: number; longitude: number; location_accuracy_m: number | null }>(
    'SELECT latitude, longitude, location_accuracy_m FROM readings WHERE test_id = ? AND latitude IS NOT NULL AND longitude IS NOT NULL', testId);
  if (fixes.length === 0) return;
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const accuracies = fixes.map((f) => f.location_accuracy_m).filter((a): a is number => a != null);
  await db.runAsync('UPDATE machines SET latitude = ?, longitude = ?, location_accuracy_m = ?, location_source = ?, updated_at = ? WHERE id = ?',
    mean(fixes.map((f) => f.latitude)), mean(fixes.map((f) => f.longitude)), accuracies.length ? mean(accuracies) : null, 'auto', now(), test.machine_id);
}

/** A name that is not yet used in the area: "Carbon Screen 1" gives "Carbon Screen 2". */
async function nextMachineName(areaId: string, name: string): Promise<string> {
  const db = await getDb();
  const taken = new Set((await db.getAllAsync<{ name: string }>('SELECT name FROM machines WHERE area_id = ?', areaId)).map((r) => r.name.toLowerCase()));
  const match = name.match(/^(.*?)(\d+)$/);
  if (match) {
    for (let n = parseInt(match[2], 10) + 1; n < 10000; n++) {
      const candidate = `${match[1]}${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }
  for (let n = 2; n < 10000; n++) {
    const candidate = `${name} ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${name} copy`;
}

/**
 * Copies a machine's setup: type, decks, nameplate values, warning limits and
 * advanced data. Never the serial number, photo or reports.
 */
export async function duplicateMachine(id: string): Promise<string> {
  const source = await getMachine(id);
  if (!source) throw new Error('Machine not found');
  const copyId = newId();
  await insertMachine({
    ...source, id: copyId, name: await nextMachineName(source.areaId, source.name),
    serial: '', photoUri: null, copiedFrom: source.name, archivedAt: null, location: null,
  });
  return copyId;
}

/**
 * The box was swapped for a new one. The old record keeps its serial number
 * and reports and is archived; a clean record with the same setup takes its place.
 */
export async function replaceBox(id: string): Promise<string> {
  const old = await getMachine(id);
  if (!old) throw new Error('Machine not found');
  const freshId = newId();
  await insertMachine({ ...old, id: freshId, serial: '', photoUri: null, copiedFrom: null, archivedAt: null });
  await update('machines', id, { archived_at: now() });
  return freshId;
}

export interface MachineChoice { id: string; name: string; path: string }

/** Every current machine with its full path, for filing a quick test. */
export async function listAllMachines(): Promise<MachineChoice[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; name: string; path: string }>(`
    SELECT m.id, m.name, c.name || ' › ' || s.name || ' › ' || a.name AS path
    FROM machines m JOIN areas a ON m.area_id = a.id JOIN sites s ON a.site_id = s.id JOIN companies c ON s.company_id = c.id
    WHERE m.archived_at IS NULL ORDER BY path COLLATE NOCASE, m.name COLLATE NOCASE`);
  return rows;
}

// ---- tests ----

interface TestRow { id: string; machine_id: string | null; name: string; description: string; tested_by: string; load_condition: string; created_at: number; limits_json: string | null; nameplate_rpm: number | null }
const toTest = (r: TestRow): Test => ({
  id: r.id, machineId: r.machine_id, name: r.name, description: r.description, testedBy: r.tested_by,
  loadCondition: r.load_condition === 'empty' ? 'empty' : 'underLoad', createdAt: r.created_at,
  limits: r.limits_json ? { ...DEFAULT_LIMITS, ...parseJson<Partial<WarningLimits>>(r.limits_json, {}) } : null,
  nameplateRpm: r.nameplate_rpm,
});

/**
 * What a test is judged against. Once a reading has been saved these are the
 * values frozen on the test; before that, the machine's current ones.
 */
export function testRules(test: Test, machine: Pick<Machine, 'limits' | 'nameplateRpm'> | null): { limits: WarningLimits; nameplateRpm: number | null } {
  if (test.limits) return { limits: test.limits, nameplateRpm: test.nameplateRpm };
  return { limits: machine?.limits ?? DEFAULT_LIMITS, nameplateRpm: machine?.nameplateRpm ?? null };
}

async function overviews(rows: TestRow[]): Promise<TestOverview[]> {
  if (rows.length === 0) return [];
  const db = await getDb();
  const marks = rows.map(() => '?').join(', ');
  const summaries = await db.getAllAsync<{ test_id: string; location: string; summary_json: string }>(
    `SELECT test_id, location, summary_json FROM readings WHERE test_id IN (${marks})`, rows.map((r) => r.id));
  return rows.map((r) => {
    const corners: TestOverview['corners'] = {};
    for (const s of summaries) if (s.test_id === r.id) corners[s.location as LocationKey] = parseJson<ReadingSummary | undefined>(s.summary_json, undefined);
    return { test: toTest(r), corners };
  });
}

/** A machine's tests, newest first. */
export async function listTests(machineId: string): Promise<TestOverview[]> {
  const db = await getDb();
  return overviews(await db.getAllAsync<TestRow>('SELECT * FROM tests WHERE machine_id = ? ORDER BY created_at DESC', machineId));
}

/** Quick tests not yet filed under a machine, newest first. */
export async function listUnfiledTests(): Promise<TestOverview[]> {
  const db = await getDb();
  return overviews(await db.getAllAsync<TestRow>('SELECT * FROM tests WHERE machine_id IS NULL ORDER BY created_at DESC'));
}

export async function getTest(id: string): Promise<TestOverview | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<TestRow>('SELECT * FROM tests WHERE id = ?', id);
  return r ? (await overviews([r]))[0] : null;
}

/** The complete test on the same machine just before this one, for "change since". */
export async function getPreviousTest(test: Test): Promise<TestOverview | null> {
  if (!test.machineId) return null;
  const db = await getDb();
  const rows = await db.getAllAsync<TestRow>('SELECT * FROM tests WHERE machine_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT 10', test.machineId, test.createdAt);
  return (await overviews(rows)).find((o) => Object.keys(o.corners).length > 0) ?? null;
}

export async function addTest(machineId: string | null, name: string): Promise<string> {
  const db = await getDb();
  const id = newId();
  const testedBy = (await getSetting('testedBy')) ?? '';
  await db.runAsync('INSERT INTO tests (id, machine_id, name, description, tested_by, load_condition, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id, machineId, name, '', testedBy, 'underLoad', now(), now());
  changed();
  return id;
}

export async function updateTest(id: string, patch: Partial<Pick<Test, 'name' | 'description' | 'testedBy' | 'loadCondition' | 'machineId'>>): Promise<void> {
  if (patch.testedBy !== undefined) await setSetting('testedBy', patch.testedBy);
  await update('tests', id, {
    name: patch.name, description: patch.description, tested_by: patch.testedBy, load_condition: patch.loadCondition, machine_id: patch.machineId,
  });
  // A quick test filed under a machine brings its position with it.
  if (patch.machineId) { await placeMachineFromTest(id); changed(); }
  if (patch.machineId) await maybeQueueForSync(id);
}

export const deleteTest = (id: string) => remove('tests', id);

// ---- readings ----

export function summarize(r: ReadingResult): ReadingSummary {
  return {
    strokeMm: r.strokeMm, gForce: r.gForce, rpm: r.rpm, angleDeg: r.angleDeg, lateralMm: r.lateralMm, minorStrokeMm: r.minorStrokeMm,
    clipped: r.quality.clipped, unsteady: r.quality.unsteady, rough: r.quality.rough, noSignal: r.quality.noSignal, notOnSidePlate: r.quality.notOnSidePlate,
  };
}

interface ReadingRow { id: string; test_id: string; location: string; captured_at: number; sensor_name: string; firmware: string; summary_json: string; result_json: string }
const toReading = (r: ReadingRow): Reading => ({
  id: r.id, testId: r.test_id, location: r.location as LocationKey, capturedAt: r.captured_at, sensorName: r.sensor_name, firmware: r.firmware,
  summary: JSON.parse(r.summary_json), result: JSON.parse(r.result_json),
});

const READING_COLUMNS = 'id, test_id, location, captured_at, sensor_name, firmware, summary_json, result_json';

/** All readings of a test, with chart data. The raw capture is fetched separately. */
export async function listReadings(testId: string): Promise<Partial<Record<LocationKey, Reading>>> {
  const db = await getDb();
  const rows = await db.getAllAsync<ReadingRow>(`SELECT ${READING_COLUMNS} FROM readings WHERE test_id = ?`, testId);
  const out: Partial<Record<LocationKey, Reading>> = {};
  for (const r of rows) out[r.location as LocationKey] = toReading(r);
  return out;
}

export interface NewReading {
  testId: string;
  location: LocationKey;
  capture: RawCapture;
  result: ReadingResult;
  sensorName: string;
  firmware: string;
  /** Where the phone was, if location is allowed. */
  position?: GeoPoint | null;
}

/** Saves a reading with its raw capture. A second reading at the same location replaces the first. */
export async function saveReading(r: NewReading): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO readings (id, test_id, location, captured_at, sensor_name, firmware, sample_rate_hz, g_per_count, clipped_by_sensor, baseline_json, raw, summary_json, result_json, updated_at, latitude, longitude, location_accuracy_m)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(test_id, location) DO UPDATE SET
       captured_at = excluded.captured_at, sensor_name = excluded.sensor_name, firmware = excluded.firmware,
       sample_rate_hz = excluded.sample_rate_hz, g_per_count = excluded.g_per_count, clipped_by_sensor = excluded.clipped_by_sensor,
       baseline_json = excluded.baseline_json, raw = excluded.raw, summary_json = excluded.summary_json,
       result_json = excluded.result_json, updated_at = excluded.updated_at,
       latitude = excluded.latitude, longitude = excluded.longitude, location_accuracy_m = excluded.location_accuracy_m`,
    [newId(), r.testId, r.location, now(), r.sensorName, r.firmware, r.capture.sampleRateHz, r.capture.gPerCount, r.capture.clippedBySensor ? 1 : 0,
      null, samplesToBytes(r.capture.samples), JSON.stringify(summarize(r.result)), JSON.stringify(r.result), now(),
      r.position?.latitude ?? null, r.position?.longitude ?? null, r.position?.accuracyM ?? null]);
  await placeMachineFromTest(r.testId);
  await maybeQueueForSync(r.testId);
  // Freeze the limits this test is judged against. Taking another reading refreshes them; after that they stay.
  const row = await db.getFirstAsync<{ limits_json: string | null; nameplate_rpm: number | null }>(
    'SELECT m.limits_json, m.nameplate_rpm FROM tests t LEFT JOIN machines m ON t.machine_id = m.id WHERE t.id = ?', r.testId);
  await db.runAsync('UPDATE tests SET limits_json = ?, nameplate_rpm = ?, updated_at = ? WHERE id = ?',
    row?.limits_json ?? JSON.stringify(DEFAULT_LIMITS), row?.nameplate_rpm ?? null, now(), r.testId);
  changed();
}

/** The raw capture kept with a reading, for export and re-analysis. */
export async function getRawCapture(testId: string, location: LocationKey): Promise<RawCapture | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ sample_rate_hz: number; g_per_count: number; clipped_by_sensor: number; raw: Uint8Array }>(
    'SELECT sample_rate_hz, g_per_count, clipped_by_sensor, raw FROM readings WHERE test_id = ? AND location = ?', testId, location);
  if (!r) return null;
  const bytes = r.raw instanceof Uint8Array ? r.raw : new Uint8Array(r.raw as ArrayBuffer);
  return { sampleRateHz: r.sample_rate_hz, gPerCount: r.g_per_count, samples: bytesToSamples(bytes), clippedBySensor: !!r.clipped_by_sensor };
}

/** Runs the current analysis again on a stored capture and saves the new numbers. */
export async function reanalyseReading(testId: string, location: LocationKey): Promise<void> {
  const capture = await getRawCapture(testId, location);
  if (!capture) return;
  const result = analyzeCapture(capture, { side: sideOf(location) });
  const db = await getDb();
  await db.runAsync('UPDATE readings SET summary_json = ?, result_json = ?, updated_at = ? WHERE test_id = ? AND location = ?',
    JSON.stringify(summarize(result)), JSON.stringify(result), now(), testId, location);
  changed();
}

export interface TrendPoint { testId: string; at: number; strokeMm: number }

/** Stroke at each location across a machine's tests, oldest first. */
export async function getTrend(machineId: string): Promise<Record<LocationKey, TrendPoint[]>> {
  const tests = (await listTests(machineId)).reverse();
  const out = { feedLeft: [], feedRight: [], dischargeLeft: [], dischargeRight: [] } as Record<LocationKey, TrendPoint[]>;
  for (const t of tests) {
    for (const k of LOCATIONS) {
      const c = t.corners[k];
      if (c && !c.noSignal) out[k].push({ testId: t.test.id, at: t.test.createdAt, strokeMm: c.strokeMm });
    }
  }
  return out;
}

// ---- search ----

export async function search(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const db = await getDb();
  const hits: SearchHit[] = [];
  for (const r of await db.getAllAsync<{ id: string; name: string }>("SELECT id, name FROM companies WHERE name LIKE ? ESCAPE '\\' LIMIT 10", like)) {
    hits.push({ kind: 'company', id: r.id, title: r.name, subtitle: 'Company', href: `/company/${r.id}` });
  }
  for (const r of await db.getAllAsync<{ company_id: string; name: string; company: string }>(
    "SELECT s.company_id, s.name, c.name company FROM sites s JOIN companies c ON s.company_id = c.id WHERE s.name LIKE ? ESCAPE '\\' LIMIT 10", like)) {
    hits.push({ kind: 'site', id: r.company_id, title: r.name, subtitle: `Site · ${r.company}`, href: `/company/${r.company_id}` });
  }
  for (const r of await db.getAllAsync<{ id: string; name: string; path: string }>(
    `SELECT a.id, a.name, c.name || ' › ' || s.name path FROM areas a JOIN sites s ON a.site_id = s.id JOIN companies c ON s.company_id = c.id
     WHERE a.name LIKE ? ESCAPE '\\' OR a.description LIKE ? ESCAPE '\\' LIMIT 10`, like, like)) {
    hits.push({ kind: 'area', id: r.id, title: r.name, subtitle: `Area · ${r.path}`, href: `/area/${r.id}` });
  }
  for (const r of await db.getAllAsync<{ id: string; name: string; serial: string; archived_at: number | null; path: string }>(
    `SELECT m.id, m.name, m.serial, m.archived_at, c.name || ' › ' || s.name || ' › ' || a.name path
     FROM machines m JOIN areas a ON m.area_id = a.id JOIN sites s ON a.site_id = s.id JOIN companies c ON s.company_id = c.id
     WHERE m.name LIKE ? ESCAPE '\\' OR m.serial LIKE ? ESCAPE '\\' OR m.model LIKE ? ESCAPE '\\' OR m.make LIKE ? ESCAPE '\\' LIMIT 20`, like, like, like, like)) {
    const serial = r.serial ? ` · Serial ${r.serial}` : '';
    hits.push({ kind: 'machine', id: r.id, title: r.name, subtitle: `${r.archived_at ? 'Replaced box' : 'Machine'}${serial} · ${r.path}`, href: `/machine/${r.id}` });
  }
  return hits;
}
