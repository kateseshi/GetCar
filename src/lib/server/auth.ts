/**
 * Accounts and sessions. Server-only.
 *
 * - Passwords: scrypt with a random 16-byte salt, compared in constant time.
 * - Sessions: a random 32-byte token in an HttpOnly cookie; the database keeps
 *   only its SHA-256 hash, so a leaked database cannot be used to log in.
 * - Login attempts are rate-limited per email and per IP address.
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

import { getDb } from '@/lib/server/db';

export const SESSION_COOKIE = 'getcar_session';
export const SESSION_DAYS = 30;
export const PASSWORD_MIN_LENGTH = 8;

export interface User {
	id: number;
	email: string;
	name: string;
	phone: string;
	/** Admins can open /admin/. Set with scripts/make-admin.mjs, never through the website. */
	role: Role;
	createdAt: string;
}

export type Role = 'user' | 'admin';

interface UserRow {
	user_id: number;
	email: string;
	name: string;
	phone: string;
	role: Role;
	password_hash: string;
	created_at: string;
}

const toUser = (row: UserRow): User => ({
	id: row.user_id,
	email: row.email,
	name: row.name,
	phone: row.phone,
	role: row.role,
	createdAt: row.created_at,
});

// ---------- Passwords ----------

const SCRYPT = { N: 16384, r: 8, p: 1, keyLength: 64 } as const;

export function hashPassword(password: string): string {
	const salt = randomBytes(16);
	const key = scryptSync(password, salt, SCRYPT.keyLength, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
	return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
	const [scheme, saltB64, keyB64] = stored.split('$');
	if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false;
	const expected = Buffer.from(keyB64, 'base64');
	const actual = scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, {
		N: SCRYPT.N,
		r: SCRYPT.r,
		p: SCRYPT.p,
	});
	return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Used when the email is unknown, so a failed login takes the same time either way. */
const DUMMY_HASH = hashPassword(randomBytes(12).toString('hex'));

// ---------- Users ----------

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export class EmailTakenError extends Error {
	constructor() {
		super('An account with this email already exists.');
	}
}

export function createUser(input: { email: string; name: string; password: string; phone?: string }): User {
	const db = getDb();
	const email = normalizeEmail(input.email);
	if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new EmailTakenError();
	const row = db
		.prepare('INSERT INTO users (email, name, phone, password_hash) VALUES (?, ?, ?, ?) RETURNING *')
		.get(email, input.name.trim(), (input.phone ?? '').trim(), hashPassword(input.password)) as unknown as UserRow;
	return toUser(row);
}

/** Returns the user if the email and password match, otherwise null. */
export function authenticate(email: string, password: string): User | null {
	const row = getDb().prepare('SELECT * FROM users WHERE email = ?').get(normalizeEmail(email)) as
		| UserRow
		| undefined;
	if (!row) {
		verifyPassword(password, DUMMY_HASH);
		return null;
	}
	return verifyPassword(password, row.password_hash) ? toUser(row) : null;
}

export function getUserById(id: number): User | null {
	const row = getDb().prepare('SELECT * FROM users WHERE user_id = ?').get(id) as UserRow | undefined;
	return row ? toUser(row) : null;
}

export function updateProfile(userId: number, input: { name: string; phone: string }): User {
	const row = getDb()
		.prepare('UPDATE users SET name = ?, phone = ? WHERE user_id = ? RETURNING *')
		.get(input.name.trim(), input.phone.trim(), userId) as unknown as UserRow;
	return toUser(row);
}

/** True when this is the user's password. */
export function isPasswordOf(userId: number, password: string): boolean {
	const row = getDb().prepare('SELECT password_hash FROM users WHERE user_id = ?').get(userId) as
		| Pick<UserRow, 'password_hash'>
		| undefined;
	return row !== undefined && verifyPassword(password, row.password_hash);
}

/** Changes the password if the current one is right, and signs out every other session. */
export function changePassword(userId: number, current: string, next: string, keepTokenHash?: string): boolean {
	if (!isPasswordOf(userId, current)) return false;
	const db = getDb();
	db.prepare('UPDATE users SET password_hash = ? WHERE user_id = ?').run(hashPassword(next), userId);
	db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, keepTokenHash ?? '');
	return true;
}

// ---------- Sessions ----------

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export function createSession(userId: number, now = new Date()): { token: string; expires: Date } {
	const token = randomBytes(32).toString('base64url');
	const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
	const db = getDb();
	db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString());
	db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
		hashToken(token),
		userId,
		expires.toISOString(),
	);
	return { token, expires };
}

/** The signed-in user for a session token, or null if it is unknown or expired. */
export function getSessionUser(token: string | undefined, now = new Date()): User | null {
	if (!token) return null;
	const row = getDb()
		.prepare(
			`SELECT users.* FROM sessions JOIN users USING (user_id)
			 WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
		)
		.get(hashToken(token), now.toISOString()) as UserRow | undefined;
	return row ? toUser(row) : null;
}

export function deleteSession(token: string | undefined): void {
	if (token) getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

// ---------- Login rate limit ----------

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const failures = new Map<string, number[]>();

const recent = (key: string, now: number) => (failures.get(key) ?? []).filter((time) => now - time < WINDOW_MS);

/** True when this email or IP has failed too many times in the last 15 minutes. */
export function isLoginBlocked(email: string, ip: string, now = Date.now()): boolean {
	return [`email:${normalizeEmail(email)}`, `ip:${ip}`].some((key) => recent(key, now).length >= MAX_FAILURES);
}

export function recordLoginFailure(email: string, ip: string, now = Date.now()): void {
	const keys = [`email:${normalizeEmail(email)}`, `ip:${ip}`];
	for (const key of keys) failures.set(key, [...recent(key, now), now]);
	// Forget the email and address as soon as they no longer count, as the privacy page says.
	setTimeout(() => {
		for (const key of keys) if (recent(key, Date.now()).length === 0) failures.delete(key);
	}, WINDOW_MS).unref();
}

/** How many emails and addresses are remembered right now. Tests only. */
export const rememberedFailures = (): number => failures.size;

export function clearLoginFailures(email: string): void {
	failures.delete(`email:${normalizeEmail(email)}`);
}

/** Tests only. */
export function resetLoginLimits(): void {
	failures.clear();
}
