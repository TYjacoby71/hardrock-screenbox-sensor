/**
 * Opens the on-device database and brings its tables up to date.
 *
 * Every table has a text id made on the device and an updated_at time. A
 * future sync or backup layer can use those without changing the tables.
 * Lengths are stored in millimetres.
 */
import * as SQLite from 'expo-sqlite';

const SCHEMA_VERSION = 4;

let opening: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!opening) opening = open();
  return opening;
}

async function open(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync('screenbox.db');
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version > SCHEMA_VERSION) throw new Error('This data was saved by a newer version of the app. Update the app to open it.');
  if (version < SCHEMA_VERSION) {
    await db.withTransactionAsync(async () => {
      if (version < 1) await db.execAsync(V1);
      if (version < 2) await db.execAsync(V2);
      if (version < 3) await db.execAsync(V3);
      if (version < 4) await db.execAsync(V4);
      await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    });
  }
  return db;
}

const V1 = `
CREATE TABLE companies (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE sites (
  id TEXT PRIMARY KEY NOT NULL,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE areas (
  id TEXT PRIMARY KEY NOT NULL,
  site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE machines (
  id TEXT PRIMARY KEY NOT NULL,
  area_id TEXT NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  make TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  serial TEXT NOT NULL DEFAULT '',
  photo_uri TEXT,
  drive_type TEXT,
  motion TEXT,
  mounting TEXT,
  decks INTEGER,
  screening TEXT,
  nameplate_rpm REAL,
  nameplate_stroke_mm REAL,
  static_load TEXT NOT NULL DEFAULT '',
  dynamic_load TEXT NOT NULL DEFAULT '',
  limits_json TEXT NOT NULL,
  advanced_json TEXT NOT NULL,
  copied_from TEXT,
  archived_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE tests (
  id TEXT PRIMARY KEY NOT NULL,
  machine_id TEXT REFERENCES machines(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  tested_by TEXT NOT NULL DEFAULT '',
  load_condition TEXT NOT NULL DEFAULT 'underLoad',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE readings (
  id TEXT PRIMARY KEY NOT NULL,
  test_id TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
  location TEXT NOT NULL,
  captured_at INTEGER NOT NULL,
  sensor_name TEXT NOT NULL DEFAULT '',
  firmware TEXT NOT NULL DEFAULT '',
  sample_rate_hz REAL NOT NULL,
  g_per_count REAL NOT NULL,
  clipped_by_sensor INTEGER NOT NULL DEFAULT 0,
  baseline_json TEXT,
  raw BLOB NOT NULL,
  summary_json TEXT NOT NULL,
  result_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (test_id, location)
);
CREATE TABLE settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
CREATE INDEX sites_company ON sites(company_id);
CREATE INDEX areas_site ON areas(site_id);
CREATE INDEX machines_area ON machines(area_id);
CREATE INDEX tests_machine ON tests(machine_id, created_at);
CREATE INDEX readings_test ON readings(test_id);
`;

// Each test keeps the warning limits and nameplate speed it was judged against,
// so an old report does not change when the machine's limits are edited later.
const V2 = `
ALTER TABLE tests ADD COLUMN limits_json TEXT;
ALTER TABLE tests ADD COLUMN nameplate_rpm REAL;
`;

// Where the phone was at each reading, and where the machine is.
// location_source is 'auto' (averaged from the readings) or 'manual' (set by the user).
const V3 = `
ALTER TABLE readings ADD COLUMN latitude REAL;
ALTER TABLE readings ADD COLUMN longitude REAL;
ALTER TABLE readings ADD COLUMN location_accuracy_m REAL;
ALTER TABLE machines ADD COLUMN latitude REAL;
ALTER TABLE machines ADD COLUMN longitude REAL;
ALTER TABLE machines ADD COLUMN location_accuracy_m REAL;
ALTER TABLE machines ADD COLUMN location_source TEXT;
`;

// Finished tests waiting to be sent to the back office. One row per test.
// status: 'pending' | 'sent'. Nothing is written here unless sending is configured and on.
const V4 = `
CREATE TABLE sync_queue (
  test_id TEXT PRIMARY KEY NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  queued_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at INTEGER,
  last_error TEXT,
  sent_at INTEGER
);
`;
