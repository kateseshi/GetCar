/**
 * SQLite database (spec Appendix D), using Node's built-in node:sqlite.
 * Server-only: never import this from a React island.
 *
 * The file lives at data/getcar.db (override with GETCAR_DB_PATH, e.g.
 * ":memory:" in tests). Cars stay in src/data/cars.ts; reservations refer to
 * them by slug.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Every change to the tables, oldest first. The database remembers how many it
 * has had (PRAGMA user_version), so an existing one gets only the steps it is
 * missing and keeps its data. Never edit a finished step: add a new one.
 */
const MIGRATIONS = [
	// 1. The first tables. "IF NOT EXISTS" because databases older than this list already have them.
	`
CREATE TABLE IF NOT EXISTS users (
	user_id       INTEGER PRIMARY KEY,
	email         TEXT NOT NULL UNIQUE,
	name          TEXT NOT NULL,
	phone         TEXT NOT NULL DEFAULT '',
	password_hash TEXT NOT NULL,
	created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Only a SHA-256 hash of each session token is stored, never the token itself.
CREATE TABLE IF NOT EXISTS sessions (
	token_hash TEXT PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
	expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reservations (
	reservation_id INTEGER PRIMARY KEY,
	user_id        INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
	car_slug       TEXT NOT NULL,
	start_date     TEXT NOT NULL,              -- YYYY-MM-DD, pickup day
	end_date       TEXT NOT NULL,              -- YYYY-MM-DD, return day
	days           INTEGER NOT NULL CHECK (days >= 1),
	daily_rate     INTEGER NOT NULL CHECK (daily_rate >= 0),
	total_price    INTEGER NOT NULL CHECK (total_price >= 0),
	status         TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
	created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	CHECK (end_date > start_date)
);
CREATE INDEX IF NOT EXISTS reservations_car ON reservations (car_slug, status, start_date, end_date);
CREATE INDEX IF NOT EXISTS reservations_user ON reservations (user_id, start_date);

CREATE TABLE IF NOT EXISTS notifications (
	notification_id INTEGER PRIMARY KEY,
	user_id         INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
	title           TEXT NOT NULL,
	body            TEXT NOT NULL,
	link            TEXT,
	read_at         TEXT,
	created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications (user_id, read_at);
`,
	// 2. Admins, and when a booked car was handed over and given back.
	`
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'));
ALTER TABLE reservations ADD COLUMN picked_up_at TEXT;
ALTER TABLE reservations ADD COLUMN returned_at TEXT;
`,
	// 3. Paying online. A booking can have several tries, but only one that worked.
	`
CREATE TABLE payments (
	payment_id     INTEGER PRIMARY KEY,
	reservation_id INTEGER NOT NULL REFERENCES reservations(reservation_id) ON DELETE CASCADE,
	method         TEXT NOT NULL,              -- which bank, see banks.ts
	invoice        TEXT NOT NULL UNIQUE,       -- our number for this payment at the bank
	amount         INTEGER NOT NULL CHECK (amount > 0),
	status         TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'refunding', 'refunded')),
	created_at     TEXT NOT NULL
);
CREATE INDEX payments_reservation ON payments (reservation_id);
CREATE UNIQUE INDEX payments_paid_once ON payments (reservation_id) WHERE status = 'paid';
`,
];

const schemaVersion = (db: DatabaseSync) => (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;

/** Runs the steps this database is missing: all of them, or none if one fails. */
function migrate(db: DatabaseSync): void {
	if (schemaVersion(db) >= MIGRATIONS.length) return;
	transaction(db, () => {
		// Counted again inside the transaction: another program may just have done it.
		for (const step of MIGRATIONS.slice(schemaVersion(db))) db.exec(step);
		db.exec(`PRAGMA user_version = ${MIGRATIONS.length}`);
	});
}

/** Opens a database, creating or upgrading its tables when needed. */
export function openDatabase(path: string): DatabaseSync {
	// eslint-disable-next-line security/detect-non-literal-fs-filename -- path comes from server config (GETCAR_DB_PATH or the default), never from a request
	if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
	const db = new DatabaseSync(path);
	// busy_timeout: wait up to 5 seconds when another program (scripts/make-admin.mjs) is writing.
	db.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
	migrate(db);
	return db;
}

let shared: DatabaseSync | undefined;

/** The app's database, opened on first use. */
export function getDb(): DatabaseSync {
	shared ??= openDatabase(process.env.GETCAR_DB_PATH ?? join(process.cwd(), 'data', 'getcar.db'));
	return shared;
}

/** Tests only: swap in a fresh in-memory database. */
export function useTestDatabase(): DatabaseSync {
	shared?.close();
	shared = openDatabase(':memory:');
	return shared;
}

/** Runs fn inside a transaction; rolls back if it throws. */
export function transaction<T>(db: DatabaseSync, fn: () => T): T {
	db.exec('BEGIN IMMEDIATE');
	try {
		const result = fn();
		db.exec('COMMIT');
		return result;
	} catch (error) {
		db.exec('ROLLBACK');
		throw error;
	}
}
