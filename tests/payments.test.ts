// @vitest-environment node
/**
 * Paying online: what the site does with the bank's answers. The bank here is
 * make-believe; tests/halyk.test.ts covers the way we talk to the real one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Cancelled, Upcoming, type BookingFacts } from '@/lib/bookingStates';
import { listBookings, recordHandover } from '@/lib/server/admin';
import { createUser } from '@/lib/server/auth';
import type { Bank, BankState, PayMethod } from '@/lib/server/banks';
import { getDb, useTestDatabase } from '@/lib/server/db';
import { deleteAccount } from '@/lib/server/deleteAccount';
import { listNotifications } from '@/lib/server/notifications';
import { paymentText, refundText, settleUnfinished, startPayment } from '@/lib/server/payments';
import { cancelReservation, createReservation, listReservations } from '@/lib/server/reservations';

/** A bank that remembers its payments, and can be switched off. */
const bank = vi.hoisted(() => {
	const payments = new Map<string, BankState>();
	const calls: string[] = [];
	// `meanwhile` runs while the bank is moving money, for things that happen at the same moment.
	const state = { down: false, meanwhile: () => {} };
	const answer = <T>(value: T): Promise<T> => (state.down ? Promise.reject(new Error('no connection')) : Promise.resolve(value));
	const halyk: Bank = {
		payPage({ invoice }) {
			if (!state.down) payments.set(invoice, 'waiting');
			return answer(`https://bank.example/${invoice}`);
		},
		check: ({ invoice }) => answer(payments.get(invoice) ?? 'waiting'),
		collect({ invoice }) {
			calls.push('collect');
			state.meanwhile();
			if (!state.down) payments.set(invoice, 'collected');
			return answer(undefined);
		},
		giveBack({ invoice }) {
			calls.push('give back');
			state.meanwhile();
			if (!state.down) payments.set(invoice, 'returned');
			return answer(undefined);
		},
	};
	return { payments, calls, state, halyk };
});
vi.mock('@/lib/server/halyk', () => ({ halyk: bank.halyk }));

const TODAY = '2026-12-23';
const NOON = new Date('2026-12-23T07:00:00Z');
const PASSWORD = 'test-password-1';
const BACK = 'http://localhost:4321/pay/1/?back=1';
const later = (minutes: number) => new Date(NOON.getTime() + minutes * 60_000);

let aida: number;
let timur: number;
let roma: number;

function book(userId: number, carSlug: string, startDate: string, endDate: string, made = TODAY): number {
	const result = createReservation(userId, { carSlug, startDate, endDate }, made);
	if (!result.ok) throw new Error(result.reason);
	return result.reservation.id;
}
/** Starts a payment for Aida and returns the bank's number for it. */
async function goToBank(id = roma, method: PayMethod = 'halyk'): Promise<string> {
	const result = await startPayment(aida, id, method, BACK, NOON);
	if (!result.ok) throw new Error(result.reason);
	return result.url.split('/').at(-1) ?? '';
}
const paymentOf = (id = roma) => listReservations(aida).find((booking) => booking.id === id)?.payment;
const rows = () => getDb().prepare('SELECT status, amount FROM payments ORDER BY payment_id').all().map((row) => ({ ...row }));
const titles = () => listNotifications(aida).map(({ title }) => title);

beforeEach(() => {
	vi.useFakeTimers({ now: NOON, toFake: ['Date'] });
	vi.spyOn(console, 'error').mockImplementation(() => {});
	useTestDatabase();
	bank.payments.clear();
	bank.calls.length = 0;
	Object.assign(bank.state, { down: false, meanwhile: () => {} });
	aida = createUser({ email: 'aida@example.test', name: 'Aida Demo', password: PASSWORD }).id;
	timur = createUser({ email: 'timur@example.test', name: 'Timur Demo', password: PASSWORD }).id;
	roma = book(aida, 'ferrari-roma', '2027-01-05', '2027-01-07');
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('the practice card', () => {
	it('pays the full price of the booking, once', async () => {
		expect(await startPayment(aida, roma, 'practice', BACK, NOON)).toEqual({ ok: true, url: BACK });
		await settleUnfinished({ user: aida }, NOON);

		expect(rows()).toEqual([{ status: 'paid', amount: listReservations(aida)[0].total }]);
		expect(titles()[0]).toBe('Payment received: Ferrari Roma');
		expect(listBookings('upcoming', '', TODAY).bookings[0].payment).toBe('paid');
		expect(await startPayment(aida, roma, 'practice', BACK, NOON)).toEqual({ ok: false, reason: 'not-payable' });
	});

	it('that is declined changes nothing about the booking, and another try can work', async () => {
		await startPayment(aida, roma, 'practice-declined', BACK, NOON);
		await settleUnfinished({ user: aida }, NOON);
		expect(listReservations(aida)[0]).toMatchObject({ status: 'confirmed', payment: 'failed' });
		expect(titles()).toEqual(['Booking confirmed: Ferrari Roma']);

		await startPayment(aida, roma, 'practice', BACK, NOON);
		await settleUnfinished({ user: aida }, NOON);
		expect(paymentOf()).toBe('paid');
	});
});

describe('what can be paid online', () => {
	it("is the customer's own booking, until the car is picked up or the days have passed", async () => {
		const cancelled = book(aida, 'bmw-i7', '2027-01-05', '2027-01-07');
		await cancelReservation(cancelled, { customer: aida }, TODAY);
		const out = book(aida, 'lamborghini-urus', TODAY, '2026-12-26');
		const over = book(aida, 'mclaren-artura', '2026-12-10', '2026-12-12', '2026-12-10');
		const today = book(aida, 'mercedes-eqs-580', TODAY, '2026-12-26');
		recordHandover(out, 'picked-up', NOON);

		for (const [user, id] of [[timur, roma], [aida, cancelled], [aida, out], [aida, over], [aida, 999]]) {
			expect(await startPayment(user, id, 'practice', BACK, NOON)).toEqual({ ok: false, reason: 'not-payable' });
		}
		expect(rows()).toEqual([]);
		expect((await startPayment(aida, today, 'practice', BACK, NOON)).ok).toBe(true);
	});
});

describe('settling with the bank', () => {
	it('takes the money once the bank has reserved it, and tells the customer', async () => {
		const invoice = await goToBank();
		expect(invoice).toMatch(/^[1-9]\d{14}$/);
		await settleUnfinished({ booking: roma }, NOON);
		expect(paymentOf()).toBe('pending');

		bank.payments.set(invoice, 'reserved');
		await settleUnfinished({ booking: roma }, NOON);
		expect(paymentOf()).toBe('paid');
		expect(bank.calls).toEqual(['collect']);
		expect(titles()[0]).toBe('Payment received: Ferrari Roma');
		// Asking again does nothing more.
		await settleUnfinished({}, NOON);
		expect(bank.calls).toEqual(['collect']);
	});

	it('looks only at the payments it is asked about', async () => {
		bank.payments.set(await goToBank(), 'reserved');
		await settleUnfinished({ user: timur }, NOON);
		await settleUnfinished({ booking: 999 }, NOON);
		expect(paymentOf()).toBe('pending');
		await settleUnfinished({}, NOON);
		expect(paymentOf()).toBe('paid');
	});

	it("gives up when nobody has paid by the time the bank's page is closed", async () => {
		await goToBank();
		await settleUnfinished({ user: aida }, later(29));
		expect(paymentOf()).toBe('pending');
		await settleUnfinished({ user: aida }, later(31));
		expect(paymentOf()).toBe('failed');
	});

	it("accepts another card on the bank's page after a declined one", async () => {
		const invoice = await goToBank();
		bank.payments.set(invoice, 'declined');
		await settleUnfinished({ user: aida }, later(2));
		expect(paymentOf()).toBe('failed');
		bank.payments.set(invoice, 'reserved');
		await settleUnfinished({ user: aida }, later(4));
		expect(paymentOf()).toBe('paid');
	});

	it('sends back what was paid a second time', async () => {
		const [first, second] = [await goToBank(), await goToBank()];
		bank.payments.set(first, 'reserved');
		await settleUnfinished({ user: aida }, NOON);
		bank.payments.set(second, 'reserved');
		await settleUnfinished({ user: aida }, NOON);
		expect([...bank.payments.values()]).toEqual(['collected', 'returned']);
		expect(rows().map((row) => row.status)).toEqual(['paid', 'refunded']);
		expect(paymentOf()).toBe('paid');
		expect(titles()[0]).toBe('Money sent back: Ferrari Roma');
	});

	it('sends back a payment that arrives after the booking was cancelled, without taking it first', async () => {
		const invoice = await goToBank();
		await cancelReservation(roma, { customer: aida }, TODAY);
		expect(paymentOf()).toBe('pending');
		bank.payments.set(invoice, 'reserved');
		await settleUnfinished({ user: aida }, NOON);
		expect(bank.calls).toEqual(['give back']);
		expect(paymentOf()).toBe('refunded');
	});

	it('sends the money back when the booking is cancelled at the very moment it is taken', async () => {
		bank.payments.set(await goToBank(), 'reserved');
		bank.state.meanwhile = () => getDb().prepare("UPDATE reservations SET status = 'cancelled' WHERE reservation_id = ?").run(roma);
		await settleUnfinished({ user: aida }, NOON);
		expect(bank.calls).toEqual(['collect', 'give back']);
		expect(paymentOf()).toBe('refunded');
	});

	it('counts a payment once when two pages ask at the same time', async () => {
		bank.payments.set(await goToBank(), 'reserved');
		await Promise.all([settleUnfinished({ user: aida }, NOON), settleUnfinished({}, NOON), settleUnfinished({ booking: roma }, NOON)]);
		expect(rows().map((row) => row.status)).toEqual(['paid']);
		expect(bank.calls).not.toContain('give back');
		expect(titles().filter((title) => title.startsWith('Payment received'))).toHaveLength(1);
	});
});

describe("when the bank can't be reached", () => {
	it('says so at the start and leaves nothing behind', async () => {
		bank.state.down = true;
		expect(await startPayment(aida, roma, 'halyk', BACK, NOON)).toEqual({ ok: false, reason: 'bank-unreachable' });
		expect(rows()).toEqual([]);
	});

	it('keeps the payment open and finds it at the next visit', async () => {
		const invoice = await goToBank();
		bank.payments.set(invoice, 'reserved');
		bank.state.down = true;
		// Even long after the bank's page has closed: no answer is not a "no".
		await settleUnfinished({ user: aida }, later(120));
		expect(paymentOf()).toBe('pending');
		bank.state.down = false;
		await settleUnfinished({ user: aida }, later(121));
		expect(paymentOf()).toBe('paid');
	});
});

describe('cancelling a paid booking', () => {
	async function pay() {
		bank.payments.set(await goToBank(), 'reserved');
		await settleUnfinished({ user: aida }, NOON);
		expect(paymentOf()).toBe('paid');
	}

	it.each([
		['the customer', () => ({ customer: aida }) as const, 'Your booking for 5 Jan 2027 to 7 Jan 2027 is cancelled. Your money goes back to your card.'],
		['staff', () => 'staff' as const, 'GetCar had to cancel your booking for 5 Jan 2027 to 7 Jan 2027. Your money goes back to your card. Questions? Write to hello@getcar.kz.'],
	])('by %s sends the money back', async (_who, by, body) => {
		await pay();
		expect(await cancelReservation(roma, by(), TODAY)).toMatchObject({ status: 'cancelled', payment: 'refunded' });
		expect([...bank.payments.values()]).toEqual(['returned']);
		expect(titles().slice(0, 2)).toEqual(['Money sent back: Ferrari Roma', 'Booking cancelled: Ferrari Roma']);
		expect(listNotifications(aida)[1].body).toBe(body);
	});

	it('also sends back a payment that nobody had seen yet', async () => {
		bank.payments.set(await goToBank(), 'reserved');
		expect(await cancelReservation(roma, { customer: aida }, TODAY)).toMatchObject({ payment: 'refunded' });
	});

	it('works while the bank is down, and the money follows later', async () => {
		await pay();
		bank.state.down = true;
		expect(await cancelReservation(roma, 'staff', TODAY)).toMatchObject({ status: 'cancelled', payment: 'refunding' });
		expect(titles()[0]).toBe('Booking cancelled: Ferrari Roma');
		bank.state.down = false;
		// The customer and staff open their pages at the same time: the customer hears about it once.
		await Promise.all([settleUnfinished({ user: aida }, later(600)), settleUnfinished({}, later(600))]);
		expect(paymentOf()).toBe('refunded');
		expect(titles().slice(0, 2)).toEqual(['Money sent back: Ferrari Roma', 'Booking cancelled: Ferrari Roma']);
	});
});

describe('deleting an account with payments', () => {
	const account = () => getDb().prepare('SELECT 1 FROM users WHERE user_id = ?').get(aida) !== undefined;

	it('sends the money for upcoming bookings back first, and leaves no payment behind', async () => {
		bank.payments.set(await goToBank(), 'reserved');
		await settleUnfinished({ user: aida }, NOON);
		expect(await deleteAccount(aida, PASSWORD, TODAY)).toBe('deleted');
		expect([...bank.payments.values()]).toEqual(['returned']);
		expect(rows()).toEqual([]);
		expect(account()).toBe(false);
	});

	it('waits for a payment that is still open, and cancels nothing until then', async () => {
		await goToBank();
		expect(await deleteAccount(aida, PASSWORD, TODAY)).toBe('payment-unfinished');
		expect(listReservations(aida)[0].status).toBe('confirmed');
		vi.setSystemTime(later(31));
		expect(await deleteAccount(aida, PASSWORD, TODAY)).toBe('deleted');
	});

	it('waits until the bank has confirmed the refund', async () => {
		bank.payments.set(await goToBank(), 'reserved');
		await settleUnfinished({ user: aida }, NOON);
		bank.state.down = true;
		expect(await deleteAccount(aida, PASSWORD, TODAY)).toBe('payment-unfinished');
		expect(account()).toBe(true);
		expect(listReservations(aida)[0]).toMatchObject({ status: 'cancelled', payment: 'refunding' });
		bank.state.down = false;
		expect(await deleteAccount(aida, PASSWORD, TODAY)).toBe('deleted');
	});

	it('is called off when a booking is made while the bank is sending the money back', async () => {
		bank.payments.set(await goToBank(), 'reserved');
		await settleUnfinished({ user: aida }, NOON);
		bank.state.meanwhile = () => book(aida, 'bmw-i7', '2027-02-01', '2027-02-03');
		expect(await deleteAccount(aida, PASSWORD, TODAY)).toBe('rental-under-way');
		expect(listReservations(aida).map(({ carSlug, status }) => [carSlug, status])).toContainEqual(['bmw-i7', 'confirmed']);
	});
});

describe('words for a payment', () => {
	it('say what is known, and nothing where it would not help', () => {
		const facts: BookingFacts = { status: 'confirmed', startDate: '2026-12-26', endDate: '2026-12-28', pickedUpAt: null, returnedAt: null };
		const upcoming = new Upcoming(facts, '2026-12-23');
		const cancelled = new Cancelled({ ...facts, status: 'cancelled' }, '2026-12-23');
		expect((['paid', 'refunding', 'refunded', 'pending', 'failed', null] as const).map((payment) => paymentText(payment, upcoming))).toEqual([
			'Paid online',
			'Refund on its way',
			'Refunded',
			'Online payment not finished',
			'Pay at pickup',
			'Pay at pickup',
		]);
		expect((['paid', 'refunded', 'failed', null] as const).map((payment) => paymentText(payment, cancelled))).toEqual(['Paid online', 'Refunded', undefined, undefined]);
		expect((['refunded', 'refunding', 'failed', null] as const).map(refundText)).toEqual([
			'The money was sent back to the card.',
			'The bank isn’t answering, so the money goes back to the card a little later.',
			'Nothing was charged.',
			'Nothing was charged.',
		]);
	});
});
