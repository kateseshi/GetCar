// @vitest-environment node
/**
 * Accounts, sessions, reservations and notifications against a fresh
 * in-memory SQLite database for every test. No real user data is used.
 */
import type { APIContext } from 'astro';
import { beforeEach, describe, expect, it } from 'vitest';

import {
	EmailTakenError,
	authenticate,
	changePassword,
	clearLoginFailures,
	createSession,
	createUser,
	deleteSession,
	getSessionUser,
	getUserById,
	hashPassword,
	hashToken,
	isLoginBlocked,
	recordLoginFailure,
	resetLoginLimits,
	updateProfile,
	verifyPassword,
} from '@/lib/server/auth';
import { OFFICE_ADDRESS } from '@/data/office';
import { addDays, todayInAlmaty } from '@/lib/booking';
import { getDb, useTestDatabase } from '@/lib/server/db';
import { safeNext } from '@/lib/server/forms';
import { listNotifications, markAllRead, notify, unreadCount } from '@/lib/server/notifications';
import {
	bookedRanges,
	cancelReservation,
	createReservation,
	listReservations,
} from '@/lib/server/reservations';
import { GET as getAvailability } from '@/pages/api/availability/[slug]';

const TODAY = '2026-12-18';
const PASSWORD = 'test-password-1';

const newUser = (email = 'driver@example.test') => createUser({ email, name: 'Test Driver', password: PASSWORD });

beforeEach(() => {
	useTestDatabase();
	resetLoginLimits();
});

describe('passwords', () => {
	it('hashes with a random salt and verifies only the right password', () => {
		const a = hashPassword(PASSWORD);
		expect(a).toMatch(/^scrypt\$/);
		expect(a).not.toContain(PASSWORD);
		expect(hashPassword(PASSWORD)).not.toBe(a);
		expect(verifyPassword(PASSWORD, a)).toBe(true);
		expect(verifyPassword('wrong-password', a)).toBe(false);
		expect(verifyPassword(PASSWORD, 'not-a-hash')).toBe(false);
	});
});

describe('accounts', () => {
	it('creates a user with a normalized email and never stores the plain password', () => {
		const user = createUser({ email: '  Driver@Example.TEST ', name: ' Test Driver ', password: PASSWORD, phone: ' +7 700 000 00 00 ' });
		expect(user).toMatchObject({ email: 'driver@example.test', name: 'Test Driver', phone: '+7 700 000 00 00' });
		const stored = getDb().prepare('SELECT password_hash FROM users').get() as { password_hash: string };
		expect(stored.password_hash).not.toContain(PASSWORD);
	});

	it('refuses a second account with the same email', () => {
		newUser();
		expect(() => newUser('DRIVER@example.test')).toThrow(EmailTakenError);
	});

	it('signs in with the right password only', () => {
		const user = newUser();
		expect(authenticate('Driver@example.test', PASSWORD)?.id).toBe(user.id);
		expect(authenticate('driver@example.test', 'wrong-password')).toBeNull();
		expect(authenticate('nobody@example.test', PASSWORD)).toBeNull();
	});

	it('updates the profile', () => {
		const user = newUser();
		expect(updateProfile(user.id, { name: 'New Name', phone: '123' })).toMatchObject({ name: 'New Name', phone: '123' });
		expect(getUserById(user.id)?.name).toBe('New Name');
		expect(getUserById(9999)).toBeNull();
	});

	it('changes the password only with the current one, and signs out other sessions', () => {
		const user = newUser();
		const here = createSession(user.id);
		const elsewhere = createSession(user.id);

		expect(changePassword(user.id, 'wrong-password', 'new-password-2', hashToken(here.token))).toBe(false);
		expect(changePassword(user.id, PASSWORD, 'new-password-2', hashToken(here.token))).toBe(true);

		expect(authenticate(user.email, 'new-password-2')?.id).toBe(user.id);
		expect(authenticate(user.email, PASSWORD)).toBeNull();
		expect(getSessionUser(here.token)?.id).toBe(user.id);
		expect(getSessionUser(elsewhere.token)).toBeNull();
	});
});

describe('sessions', () => {
	it('stores only a hash of the token and finds the user by the token', () => {
		const user = newUser();
		const { token } = createSession(user.id);
		const row = getDb().prepare('SELECT token_hash FROM sessions').get() as { token_hash: string };
		expect(row.token_hash).toBe(hashToken(token));
		expect(row.token_hash).not.toBe(token);
		expect(getSessionUser(token)?.id).toBe(user.id);
		expect(getSessionUser('made-up-token')).toBeNull();
		expect(getSessionUser(undefined)).toBeNull();
	});

	it('expires after 30 days and ends on sign-out', () => {
		const user = newUser();
		const now = new Date('2026-12-18T10:00:00Z');
		const { token } = createSession(user.id, now);
		expect(getSessionUser(token, new Date('2027-01-16T10:00:00Z'))?.id).toBe(user.id);
		expect(getSessionUser(token, new Date('2027-01-18T10:00:00Z'))).toBeNull();

		deleteSession(token);
		expect(getSessionUser(token, now)).toBeNull();
		deleteSession(undefined);
	});
});

describe('login rate limit', () => {
	it('blocks an email or IP after 5 failures in 15 minutes', () => {
		const start = 1_000_000;
		for (let i = 0; i < 5; i++) recordLoginFailure('driver@example.test', '10.0.0.1', start + i);
		expect(isLoginBlocked('Driver@example.test', '10.0.0.2', start + 10)).toBe(true);
		expect(isLoginBlocked('other@example.test', '10.0.0.1', start + 10)).toBe(true);
		expect(isLoginBlocked('other@example.test', '10.0.0.2', start + 10)).toBe(false);
		// The window slides: 15 minutes later it's open again.
		expect(isLoginBlocked('driver@example.test', '10.0.0.3', start + 15 * 60 * 1000 + 10)).toBe(false);
	});

	it('clears the email counter after a successful login', () => {
		for (let i = 0; i < 5; i++) recordLoginFailure('driver@example.test', `10.0.0.${i}`, 1);
		clearLoginFailures('driver@example.test');
		expect(isLoginBlocked('driver@example.test', '10.0.0.9', 2)).toBe(false);
	});
});

describe('reservations', () => {
	const book = (userId: number, start: string, end: string, car = 'porsche-911-turbo-s') =>
		createReservation(userId, { carSlug: car, startDate: start, endDate: end }, TODAY);

	it('books a car, prices it on the server and sends a notification', () => {
		const user = newUser();
		const result = book(user.id, '2026-12-20', '2026-12-27');
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.reservation).toMatchObject({
			carName: 'Porsche 911 Turbo S',
			days: 7,
			dailyRate: 350_900,
			total: 350_900 * 7,
			status: 'confirmed',
		});
		const [note] = listNotifications(user.id);
		expect(note.title).toBe('Booking confirmed: Porsche 911 Turbo S');
		expect(note.body).toContain('20 Dec 2026 to 27 Dec 2026, 7 days');
		expect(note.body).toContain(`Pickup: ${OFFICE_ADDRESS}`);
	});

	it('refuses unknown cars and bad dates', () => {
		const user = newUser();
		expect(book(user.id, '2026-12-20', '2026-12-22', 'no-such-car')).toEqual({ ok: false, reason: 'unknown-car' });
		expect(book(user.id, '2026-12-10', '2026-12-12')).toEqual({ ok: false, reason: 'in-the-past' });
		expect(book(user.id, '2026-12-22', '2026-12-20')).toEqual({ ok: false, reason: 'return-before-pickup' });
	});

	it('never double-books a car, but allows same-day turnaround and other cars', () => {
		const a = newUser('a@example.test');
		const b = newUser('b@example.test');
		expect(book(a.id, '2026-12-20', '2026-12-25').ok).toBe(true);

		expect(book(b.id, '2026-12-24', '2026-12-28')).toEqual({ ok: false, reason: 'unavailable' });
		expect(book(b.id, '2026-12-18', '2026-12-21')).toEqual({ ok: false, reason: 'unavailable' });
		expect(book(b.id, '2026-12-21', '2026-12-23')).toEqual({ ok: false, reason: 'unavailable' });
		expect(book(b.id, '2026-12-25', '2026-12-28').ok).toBe(true);
		expect(book(b.id, '2026-12-18', '2026-12-20').ok).toBe(true);
		expect(book(b.id, '2026-12-21', '2026-12-23', 'ferrari-roma').ok).toBe(true);

		expect(bookedRanges('porsche-911-turbo-s', TODAY)).toEqual([
			{ start: '2026-12-18', end: '2026-12-20' },
			{ start: '2026-12-20', end: '2026-12-25' },
			{ start: '2026-12-25', end: '2026-12-28' },
		]);
	});

	it("lets only the owner cancel an upcoming booking, which frees the dates", async () => {
		const owner = newUser('owner@example.test');
		const other = newUser('other@example.test');
		const result = book(owner.id, '2026-12-20', '2026-12-22');
		if (!result.ok) throw new Error('booking failed');
		const id = result.reservation.id;

		expect(await cancelReservation(id, { customer: other.id }, TODAY)).toBeNull();
		expect(await cancelReservation(id, { customer: owner.id }, TODAY)).toMatchObject({ id, status: 'cancelled', payment: null });
		expect(await cancelReservation(id, { customer: owner.id }, TODAY)).toBeNull();
		expect(listReservations(owner.id)[0].status).toBe('cancelled');
		expect(listNotifications(owner.id)[0]).toMatchObject({
			title: 'Booking cancelled: Porsche 911 Turbo S',
			body: 'Your booking for 20 Dec 2026 to 22 Dec 2026 is cancelled. Nothing was charged.',
		});
		expect(book(other.id, '2026-12-20', '2026-12-22').ok).toBe(true);
	});

	it('cannot cancel a booking that has started', async () => {
		const user = newUser();
		const result = book(user.id, TODAY, '2026-12-20');
		if (!result.ok) throw new Error('booking failed');
		expect(await cancelReservation(result.reservation.id, { customer: user.id }, TODAY)).toBeNull();
	});

	it("lists only the user's own bookings, newest pickup first", () => {
		const a = newUser('a@example.test');
		const b = newUser('b@example.test');
		book(a.id, '2026-12-20', '2026-12-22');
		book(a.id, '2027-01-05', '2027-01-07');
		book(b.id, '2026-12-23', '2026-12-24');
		expect(listReservations(a.id).map((r) => r.startDate)).toEqual(['2027-01-05', '2026-12-20']);
		expect(listReservations(b.id)).toHaveLength(1);
	});
});

describe('availability of a car', () => {
	const ask = async (slug: string) => {
		const response = await getAvailability({ params: { slug } } as unknown as APIContext);
		return { status: response.status, body: await response.json() };
	};

	it('gives the booked days of one car and nothing about who booked it', async () => {
		const user = newUser();
		const today = todayInAlmaty();
		// One-day bookings on every second day: more than a short list would hold.
		const starts = Array.from({ length: 40 }, (_, index) => addDays(today, index * 2));
		for (const start of starts) {
			expect(createReservation(user.id, { carSlug: 'bmw-i7', startDate: start, endDate: addDays(start, 1) }).ok).toBe(true);
		}
		createReservation(user.id, { carSlug: 'ferrari-roma', startDate: today, endDate: addDays(today, 3) });
		await cancelReservation(listReservations(user.id)[0].id, { customer: user.id });

		const { status, body } = await ask('bmw-i7');
		expect(status).toBe(200);
		// The last of them was cancelled, so its day is free again.
		expect(body).toEqual({ today, booked: starts.slice(0, -1).map((start) => ({ start, end: addDays(start, 1) })) });
	});

	it('answers "not found" for a car that does not exist', async () => {
		expect((await ask('no-such-car')).status).toBe(404);
	});
});

describe('notifications', () => {
	it('counts unread, lists newest first and marks all read', () => {
		const user = newUser();
		const other = newUser('other@example.test');
		notify(user.id, { title: 'First', body: 'one' });
		notify(user.id, { title: 'Second', body: 'two', link: '/account/' });
		notify(other.id, { title: 'Not yours', body: 'x' });

		expect(unreadCount(user.id)).toBe(2);
		expect(listNotifications(user.id).map((n) => n.title)).toEqual(['Second', 'First']);
		expect(listNotifications(user.id)[0]).toMatchObject({ link: '/account/', read: false });

		markAllRead(user.id);
		expect(unreadCount(user.id)).toBe(0);
		expect(listNotifications(user.id).every((n) => n.read)).toBe(true);
		expect(unreadCount(other.id)).toBe(1);
	});
});

describe('safe redirects', () => {
	it('allows same-site paths only', () => {
		expect(safeNext('/book/ferrari-roma/')).toBe('/book/ferrari-roma/');
		expect(safeNext('https://evil.example/')).toBe('/account/');
		expect(safeNext('//evil.example/')).toBe('/account/');
		expect(safeNext('/\\evil.example')).toBe('/account/');
		// Browsers drop tabs and line breaks, which turns these into "//evil.example".
		expect(safeNext('/\t/evil.example')).toBe('/account/');
		expect(safeNext('/\n/evil.example')).toBe('/account/');
		expect(safeNext('/\r\n/evil.example')).toBe('/account/');
		expect(safeNext('/.//evil.example')).toBe('/account/');
		expect(safeNext('//')).toBe('/account/');
		// Query strings and anchors survive.
		expect(safeNext('/cars/?category=SUV&trip=week#top')).toBe('/cars/?category=SUV&trip=week#top');
		expect(safeNext(null)).toBe('/account/');
		expect(safeNext('', '/')).toBe('/');
	});
});
