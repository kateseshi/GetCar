// @vitest-environment node
/** The admin role, what staff see and do, and upgrading an existing database. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { beforeEach, describe, expect, it } from 'vitest';

import { Out, Returned, Upcoming } from '@/lib/bookingStates';
import { listBookings, listCustomers, recordHandover, type BookingView } from '@/lib/server/admin';
import { createSession, createUser, getSessionUser } from '@/lib/server/auth';
import { getDb, openDatabase, useTestDatabase } from '@/lib/server/db';
import { listNotifications } from '@/lib/server/notifications';
import { bookedRanges, cancelReservation, createReservation, listReservations } from '@/lib/server/reservations';
import firstTables from './fixtures/first-tables.sql?raw';

const TODAY = '2026-12-23';
const NOON = new Date('2026-12-23T07:00:00Z');

/** Books a car as if it were `made` (by default today). */
function book(userId: number, carSlug: string, startDate: string, endDate: string, made = TODAY): number {
	const result = createReservation(userId, { carSlug, startDate, endDate }, made);
	if (!result.ok) throw new Error(result.reason);
	return result.reservation.id;
}

let aida: number;
let timur: number;

beforeEach(() => {
	useTestDatabase();
	aida = createUser({ email: 'aida@example.test', name: 'Aida Demo', password: 'test-password-1', phone: '+7 (700) 123-45-67' }).id;
	timur = createUser({ email: 'timur@example.test', name: 'Timur Demo', password: 'test-password-1' }).id;
});

describe('admin role', () => {
	it('is off for new accounts, and counts from the next request once it is set or removed', () => {
		const { token } = createSession(aida);
		expect(getSessionUser(token)?.role).toBe('user');
		getDb().prepare("UPDATE users SET role = 'admin' WHERE user_id = ?").run(aida);
		expect(getSessionUser(token)?.role).toBe('admin');
		getDb().prepare("UPDATE users SET role = 'user' WHERE user_id = ?").run(aida);
		expect(getSessionUser(token)?.role).toBe('user');
		expect(() => getDb().prepare("UPDATE users SET role = 'owner' WHERE user_id = ?").run(aida)).toThrow();
	});
});

describe('list of bookings', () => {
	const ids = (view: BookingView, search = '') => listBookings(view, search, TODAY).bookings.map((booking) => booking.id);

	it('sorts every booking into one list, the most urgent first', async () => {
		const later = book(aida, 'ferrari-roma', '2027-01-05', '2027-01-07');
		const soon = book(timur, 'bmw-i7', '2026-12-24', '2026-12-26');
		const lateBack = book(aida, 'lamborghini-urus', '2026-12-18', '2026-12-22', '2026-12-18');
		const backToday = book(timur, 'mclaren-artura', '2026-12-16', '2026-12-23', '2026-12-16');
		const missed = book(aida, 'mercedes-eqs-580', '2026-12-10', '2026-12-12', '2026-12-10');
		const returned = book(timur, 'bentley-flying-spur', '2026-12-12', '2026-12-14', '2026-12-12');
		const cancelled = book(aida, 'rolls-royce-ghost', '2026-12-28', '2026-12-30');
		// Each of these cars was picked up on its first day.
		expect(recordHandover(lateBack, 'picked-up', new Date('2026-12-18T07:00:00Z'))).toBe(true);
		expect(recordHandover(backToday, 'picked-up', new Date('2026-12-16T07:00:00Z'))).toBe(true);
		expect(recordHandover(returned, 'picked-up', new Date('2026-12-12T07:00:00Z'))).toBe(true);
		expect(recordHandover(returned, 'returned', NOON)).toBe(true);
		expect(await cancelReservation(cancelled, 'staff', TODAY)).not.toBeNull();

		expect(ids('upcoming')).toEqual([soon, later]);
		expect(ids('out')).toEqual([lateBack, backToday]);
		expect(ids('finished')).toEqual([returned, missed]);
		expect(ids('cancelled')).toEqual([cancelled]);
		expect(ids('all')).toHaveLength(7);
		expect(Object.fromEntries(listBookings('all', '', TODAY).counts)).toEqual({ upcoming: 2, out: 2, finished: 2, cancelled: 1, all: 7 });
		expect(listBookings('upcoming', '', TODAY).bookings[0]).toMatchObject({
			carName: 'BMW i7 xDrive60',
			state: { list: 'upcoming' },
			customer: { name: 'Timur Demo', email: 'timur@example.test', phone: '' },
		});
	});

	it('finds bookings by name, email, phone, car or number', () => {
		const roma = book(aida, 'ferrari-roma', '2027-01-05', '2027-01-07');
		const bmw = book(timur, 'bmw-i7', '2026-12-24', '2026-12-26');
		expect(ids('all', ' AIDA ')).toEqual([roma]);
		expect(ids('all', 'timur@example')).toEqual([bmw]);
		expect(ids('all', 'ferrari')).toEqual([roma]);
		expect(ids('all', `#${bmw}`)).toEqual([bmw]);
		// However the number is written.
		expect(ids('all', '7001234567')).toEqual([roma]);
		expect(ids('all', '+7 700 123')).toEqual([roma]);
		expect(ids('all', 'nobody')).toEqual([]);
		expect(listBookings('upcoming', 'nobody', TODAY).counts.get('all')).toBe(0);
	});
});

describe('list of customers', () => {
	it('shows contacts and bookings, never the password', async () => {
		book(aida, 'ferrari-roma', '2027-01-05', '2027-01-07');
		await cancelReservation(book(aida, 'bmw-i7', '2027-01-05', '2027-01-07'), 'staff', TODAY);
		const customers = listCustomers();
		expect(customers.map(({ email, bookings }) => [email, bookings])).toEqual([
			['timur@example.test', 0],
			['aida@example.test', 1],
		]);
		expect(JSON.stringify(customers)).not.toContain('scrypt');
		expect(listCustomers('700 123').map((customer) => customer.name)).toEqual(['Aida Demo']);
	});
});

describe('handover of a car', () => {
	const state = (id: number) => listReservations(aida, TODAY).find((booking) => booking.id === id)!.state;

	it('goes from picked up to returned, one step at a time, and back again', async () => {
		const id = book(aida, 'ferrari-roma', TODAY, '2026-12-26');
		expect(recordHandover(id, 'returned', NOON)).toBe(false);
		expect(recordHandover(id, 'picked-up', NOON)).toBe(true);
		expect(recordHandover(id, 'picked-up', NOON)).toBe(false);
		expect(state(id)).toBeInstanceOf(Out);
		// A car that is out can't be cancelled any more.
		expect(await cancelReservation(id, 'staff', TODAY)).toBeNull();

		expect(recordHandover(id, 'returned', NOON)).toBe(true);
		expect(state(id)).toBeInstanceOf(Returned);
		expect(recordHandover(id, 'undo', NOON)).toBe(true);
		expect(state(id)).toBeInstanceOf(Out);
		expect(recordHandover(id, 'undo', NOON)).toBe(true);
		expect(state(id)).toBeInstanceOf(Upcoming);
		expect(recordHandover(id, 'undo', NOON)).toBe(false);
	});

	it('is not possible before the pickup day, after a cancellation or for an unknown booking', async () => {
		const tomorrow = book(aida, 'ferrari-roma', '2026-12-24', '2026-12-26');
		expect(recordHandover(tomorrow, 'picked-up', NOON)).toBe(false);
		const cancelled = book(aida, 'bmw-i7', TODAY, '2026-12-26');
		await cancelReservation(cancelled, 'staff', TODAY);
		expect(recordHandover(cancelled, 'picked-up', NOON)).toBe(false);
		expect(recordHandover(999, 'picked-up', NOON)).toBe(false);
		expect(recordHandover(999, 'undo', NOON)).toBe(false);
	});

	it('frees the remaining days of a car that comes back early, unless the return is undone in time', () => {
		const id = book(aida, 'ferrari-roma', TODAY, '2026-12-30');
		recordHandover(id, 'picked-up', NOON);
		expect(bookedRanges('ferrari-roma', TODAY)).toHaveLength(1);
		recordHandover(id, 'returned', NOON);
		expect(bookedRanges('ferrari-roma', TODAY)).toEqual([]);

		// Someone else books the free days: the return can't be taken back any more.
		book(timur, 'ferrari-roma', '2026-12-26', '2026-12-28');
		expect(recordHandover(id, 'undo', NOON)).toBe(false);
		expect(state(id)).toBeInstanceOf(Returned);
	});
});

describe('cancelling as staff', () => {
	it('works from the pickup day on, frees the car and tells the customer', async () => {
		const id = book(aida, 'ferrari-roma', TODAY, '2026-12-26');
		expect(await cancelReservation(id, 'staff', TODAY)).not.toBeNull();
		expect(await cancelReservation(id, 'staff', TODAY)).toBeNull();
		expect(bookedRanges('ferrari-roma', TODAY)).toEqual([]);
		expect(listNotifications(aida)[0]).toMatchObject({ title: 'Booking cancelled: Ferrari Roma', link: '/account/#bookings' });
		expect(listNotifications(aida)[0].body).toContain('GetCar had to cancel your booking for 23 Dec 2026 to 26 Dec 2026.');
		expect(listNotifications(timur)).toEqual([]);
	});
});

describe('upgrading a database', () => {
	it('adds what is new to an older database and keeps every row', () => {
		const folder = mkdtempSync(join(tmpdir(), 'getcar-'));
		const path = join(folder, 'old.db');
		const open: DatabaseSync[] = [];
		try {
			const old = new DatabaseSync(path);
			open.push(old);
			old.exec(firstTables);
			old.exec(`INSERT INTO users (email, name, password_hash) VALUES ('old@example.test', 'Old Account', 'x');
				INSERT INTO reservations (user_id, car_slug, start_date, end_date, days, daily_rate, total_price, status)
				VALUES (1, 'bmw-i7', '2026-12-24', '2026-12-26', 2, 249900, 499800, 'confirmed');`);

			// Opened twice: the second time there is nothing left to do.
			for (const time of ['first', 'second']) {
				const db = openDatabase(path);
				open.push(db);
				expect({ ...db.prepare('SELECT email, role FROM users').get() }, time).toEqual({ email: 'old@example.test', role: 'user' });
				expect({ ...db.prepare('SELECT car_slug, picked_up_at, returned_at FROM reservations').get() }).toEqual({
					car_slug: 'bmw-i7',
					picked_up_at: null,
					returned_at: null,
				});
				// The upgraded tables are the same as in a new database.
				const layout = (database: DatabaseSync) =>
					database
						.prepare("SELECT m.name AS tableName, c.name, c.type, c.'notnull', c.dflt_value FROM sqlite_master m, pragma_table_info(m.name) c WHERE m.type = 'table' ORDER BY 1, c.cid")
						.all()
						.map((row) => ({ ...row }));
				expect(layout(db)).toEqual(layout(getDb()));
				expect({ ...db.prepare('PRAGMA user_version').get() }).toEqual({ ...getDb().prepare('PRAGMA user_version').get() });
			}
		} finally {
			for (const db of open) db.close();
			rmSync(folder, { recursive: true, force: true });
		}
	});
});
