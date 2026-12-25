-- The tables as first released, before the numbered upgrade steps in src/lib/server/db.ts.
-- Keep as it is: tests/admin.test.ts upgrades a database made with it.
CREATE TABLE users (
	user_id       INTEGER PRIMARY KEY,
	email         TEXT NOT NULL UNIQUE,
	name          TEXT NOT NULL,
	phone         TEXT NOT NULL DEFAULT '',
	password_hash TEXT NOT NULL,
	created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Only a SHA-256 hash of each session token is stored, never the token itself.
CREATE TABLE sessions (
	token_hash TEXT PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
	expires_at TEXT NOT NULL
);

CREATE TABLE reservations (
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
CREATE INDEX reservations_car ON reservations (car_slug, status, start_date, end_date);
CREATE INDEX reservations_user ON reservations (user_id, start_date);

CREATE TABLE notifications (
	notification_id INTEGER PRIMARY KEY,
	user_id         INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
	title           TEXT NOT NULL,
	body            TEXT NOT NULL,
	link            TEXT,
	read_at         TEXT,
	created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX notifications_user ON notifications (user_id, read_at);
