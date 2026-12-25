// @vitest-environment node
/** Deleting an account: what goes, what stays, and when it is refused. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { recordHandover } from '@/lib/server/admin';
import { createSession, createUser, getSessionUser, isLoginBlocked, recordLoginFailure, rememberedFailures, resetLoginLimits } from '@/lib/server/auth';
import { getDb, useTestDatabase } from '@/lib/server/db';
import { deleteAccount } from '@/lib/server/deleteAccount';
import { bookedRanges, createReservation, listReservations } from '@/lib/server/reservations';

const TODAY = '2026-12-23';
const NOON = new Date('2026-12-23T07:00:00Z');
const PASSWORD = 'test-password-1';

let aida: number;
let timur: number;

function book(userId: number, carSlug: string, startDate: string, endDate: string, made = TODAY): number {
	const result = createReservation(userId, { carSlug, startDate, endDate }, made);
	if (!result.ok) throw new Error(result.reason);
	return result.reservation.id;
}

/** How many rows of a user are left, in every table that belongs to users. */
function rowsOf(userId: number): Record<string, number> {
	const tables = getDb().prepare("SELECT m.name FROM sqlite_master m, pragma_table_info(m.name) c WHERE m.type = 'table' AND c.name = 'user_id'").all();
	return Object.fromEntries(
		tables.map(({ name }) => [name, Number(getDb().prepare(`SELECT COUNT(*) AS n FROM ${name} WHERE user_id = ?`).get(userId)?.n)]),
	);
}

beforeEach(() => {
	useTestDatabase();
	aida = createUser({ email: 'aida@example.test', name: 'Aida Demo', password: PASSWORD, phone: '+7 700 123 45 67' }).id;
	timur = createUser({ email: 'timur@example.test', name: 'Timur Demo', password: PASSWORD }).id;
});

describe('deleting an account', () => {
	it('removes every row of that person, frees the booked days and leaves other people alone', async () => {
		const phone = createSession(aida).token;
		const laptop = createSession(aida).token;
		book(aida, 'ferrari-roma', '2027-01-05', '2027-01-07');
		book(timur, 'bmw-i7', '2027-01-05', '2027-01-07');
		createSession(timur);
		const before = rowsOf(timur);
		expect(rowsOf(aida)).toEqual({ users: 1, sessions: 2, reservations: 1, notifications: 1 });

		expect(await deleteAccount(aida, PASSWORD, TODAY)).toBe('deleted');

		expect(rowsOf(aida)).toEqual({ users: 0, sessions: 0, reservations: 0, notifications: 0 });
		expect([phone, laptop].map((token) => getSessionUser(token))).toEqual([null, null]);
		expect(bookedRanges('ferrari-roma', TODAY)).toEqual([]);
		expect(rowsOf(timur)).toEqual(before);
		// The email can be used for a new account, which starts empty.
		const again = createUser({ email: 'aida@example.test', name: 'Aida', password: PASSWORD });
		expect(rowsOf(again.id)).toEqual({ users: 1, sessions: 0, reservations: 0, notifications: 0 });
	});

	it('needs the right password', async () => {
		book(aida, 'ferrari-roma', '2027-01-05', '2027-01-07');
		const before = rowsOf(aida);
		expect(await deleteAccount(aida, 'wrong-password', TODAY)).toBe('wrong-password');
		expect(await deleteAccount(999, PASSWORD, TODAY)).toBe('wrong-password');
		expect(rowsOf(aida)).toEqual(before);
	});

	it('waits for a rental that is under way, from the pickup day until the car is back', async () => {
		const id = book(aida, 'ferrari-roma', TODAY, '2026-12-26');
		expect(await deleteAccount(aida, PASSWORD, '2026-12-22')).toBe('deleted');
		expect(id).toBeGreaterThan(0);

		const today = book(timur, 'ferrari-roma', TODAY, '2026-12-26');
		const later = book(timur, 'bmw-i7', '2027-01-05', '2027-01-07');
		expect(await deleteAccount(timur, PASSWORD, TODAY)).toBe('rental-under-way');
		// Refused means that nothing happened: the later booking is still there as well.
		expect(listReservations(timur).map(({ id, status }) => [id, status])).toEqual([[later, 'confirmed'], [today, 'confirmed']]);
		recordHandover(today, 'picked-up', NOON);
		// Still out, even after the last day.
		expect(await deleteAccount(timur, PASSWORD, '2026-12-30')).toBe('rental-under-way');
		recordHandover(today, 'returned', NOON);
		expect(await deleteAccount(timur, PASSWORD, TODAY)).toBe('deleted');
	});

	it('does not wait for a car that was never picked up once its days have passed', async () => {
		book(aida, 'ferrari-roma', '2026-12-10', '2026-12-12', '2026-12-10');
		expect(await deleteAccount(aida, PASSWORD, TODAY)).toBe('deleted');
	});
});

describe('failed sign-ins', () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: NOON });
		resetLoginLimits();
	});
	afterEach(() => vi.useRealTimers());

	it('are forgotten after 15 minutes, as the privacy page says', () => {
		for (let i = 0; i < 5; i++) recordLoginFailure('aida@example.test', '10.0.0.1');
		vi.advanceTimersByTime(10 * 60_000);
		expect(isLoginBlocked('aida@example.test', '10.0.0.2')).toBe(true);
		// One more failure: the email and the address are kept until this one is 15 minutes old.
		recordLoginFailure('aida@example.test', '10.0.0.1');
		vi.advanceTimersByTime(14 * 60_000);
		expect(rememberedFailures()).toBe(2);
		vi.advanceTimersByTime(60_000);
		expect(rememberedFailures()).toBe(0);
	});
});
