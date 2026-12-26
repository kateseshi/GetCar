// @vitest-environment node
/** State pattern: what each state of a booking allows, and that the server does exactly that. */
import { beforeEach, describe, expect, it } from 'vitest';

import { cars } from '@/data/cars';
import { BookingState, Cancelled, Ended, Out, Returned, Upcoming, stateOf, type BookingFacts } from '@/lib/bookingStates';
import { recordHandover } from '@/lib/server/admin';
import { createUser } from '@/lib/server/auth';
import { useTestDatabase } from '@/lib/server/db';
import { startPayment } from '@/lib/server/payments';
import { cancelReservation, createReservation, listReservations } from '@/lib/server/reservations';

const TODAY = '2026-12-23';
const NOON = new Date('2026-12-23T07:00:00Z');

const facts = (startDate: string, endDate: string, more: Partial<BookingFacts> = {}): BookingFacts => ({
	status: 'confirmed',
	startDate,
	endDate,
	pickedUpAt: null,
	returnedAt: null,
	...more,
});
const pickedUpAt = '2026-12-20T07:00:00.000Z';
const returnedAt = '2026-12-22T07:00:00.000Z';

/** The questions that a state answers with yes. */
const yes = (state: BookingState): string[] =>
	(['isCurrent', 'isUnderWay', 'canPay', 'customerCanCancel', 'staffCanCancel', 'canPickUp', 'canReturn', 'canUndo'] as const).filter(
		// eslint-disable-next-line security/detect-object-injection -- the names are listed just above
		(question) => state[question],
	);

describe('the states', () => {
	it.each([
		['before the pickup day', facts('2026-12-26', '2026-12-28'), Upcoming, ['isCurrent', 'canPay', 'customerCanCancel', 'staffCanCancel']],
		['on the pickup day', facts(TODAY, '2026-12-28'), Upcoming, ['isCurrent', 'isUnderWay', 'canPay', 'staffCanCancel', 'canPickUp']],
		['when the customer is late', facts('2026-12-22', '2026-12-28'), Upcoming, ['isCurrent', 'isUnderWay', 'canPay', 'staffCanCancel', 'canPickUp']],
		['while the car is out', facts('2026-12-20', '2026-12-28', { pickedUpAt }), Out, ['isCurrent', 'isUnderWay', 'canReturn', 'canUndo']],
		['once the car is back', facts('2026-12-20', '2026-12-28', { pickedUpAt, returnedAt }), Returned, ['canUndo']],
		['when nobody came', facts('2026-12-20', TODAY), Ended, []],
		['after a cancellation', facts('2026-12-26', '2026-12-28', { status: 'cancelled' }), Cancelled, []],
	])('%s', (_when, booking, State, allowed) => {
		const state = stateOf(booking, TODAY);
		expect(state).toBeInstanceOf(State);
		expect(state).toBeInstanceOf(BookingState);
		expect(yes(state)).toEqual(allowed);
	});

	it('say which step can be taken back', () => {
		expect(stateOf(facts('2026-12-20', '2026-12-28', { pickedUpAt }), TODAY).canUndo).toBe('pickup');
		expect(stateOf(facts('2026-12-20', '2026-12-28', { pickedUpAt, returnedAt }), TODAY).canUndo).toBe('return');
	});

	it('have words for customers and for staff, and warn staff when something has to happen', () => {
		const words = (booking: BookingFacts) => {
			const { label, list, badge } = stateOf(booking, TODAY);
			return [label, list, badge.text, badge.tone];
		};
		expect(words(facts('2026-12-26', '2026-12-28'))).toEqual(['Confirmed', 'upcoming', 'Upcoming', 'plain']);
		expect(words(facts(TODAY, '2026-12-28'))).toEqual(['Confirmed', 'upcoming', 'Pickup today', 'gold']);
		expect(words(facts('2026-12-22', '2026-12-28'))).toEqual(['Confirmed', 'upcoming', 'Not picked up yet', 'gold']);
		expect(words(facts('2026-12-20', '2026-12-28', { pickedUpAt }))).toEqual(['In progress', 'out', 'Out', 'plain']);
		expect(words(facts('2026-12-20', TODAY, { pickedUpAt }))).toEqual(['In progress', 'out', 'Back today', 'gold']);
		expect(words(facts('2026-12-20', '2026-12-22', { pickedUpAt }))).toEqual(['In progress', 'out', 'Late', 'red']);
		expect(words(facts('2026-12-20', '2026-12-28', { pickedUpAt, returnedAt }))).toEqual(['Completed', 'finished', 'Returned', 'plain']);
		expect(words(facts('2026-12-20', '2026-12-22'))).toEqual(['Completed', 'finished', 'Never picked up', 'plain']);
		expect(words(facts('2026-12-26', '2026-12-28', { status: 'cancelled' }))).toEqual(['Cancelled', 'cancelled', 'Cancelled', 'plain']);
	});
});

describe('the server', () => {
	let customer: number;
	beforeEach(() => {
		useTestDatabase();
		customer = createUser({ email: 'aida@example.test', name: 'Aida Demo', password: 'test-password-1' }).id;
	});

	function book(carSlug: string, startDate: string, endDate: string, made = TODAY): number {
		const result = createReservation(customer, { carSlug, startDate, endDate }, made);
		if (!result.ok) throw new Error(result.reason);
		return result.reservation.id;
	}
	const handOver = (id: number, ...steps: ('picked-up' | 'returned')[]) => {
		for (const step of steps) if (!recordHandover(id, step, NOON)) throw new Error(step);
		return id;
	};

	const bookings: [string, (car: string) => number | Promise<number>][] = [
		['upcoming', (car) => book(car, '2026-12-26', '2026-12-28')],
		['to be picked up today', (car) => book(car, TODAY, '2026-12-28')],
		['not picked up in time', (car) => book(car, '2026-12-22', '2026-12-28', '2026-12-22')],
		['out', (car) => handOver(book(car, TODAY, '2026-12-28'), 'picked-up')],
		['returned', (car) => handOver(book(car, TODAY, '2026-12-28'), 'picked-up', 'returned')],
		['never picked up', (car) => book(car, '2026-12-10', '2026-12-12', '2026-12-10')],
		[
			'cancelled',
			async (car) => {
				const id = book(car, '2026-12-26', '2026-12-28');
				await cancelReservation(id, 'staff', TODAY);
				return id;
			},
		],
	];
	const steps: [string, (state: BookingState) => boolean, (id: number) => boolean | Promise<boolean>][] = [
		['pay', (state) => state.canPay, async (id) => (await startPayment(customer, id, 'practice', 'http://localhost/', NOON)).ok],
		['cancel as the customer', (state) => state.customerCanCancel, async (id) => (await cancelReservation(id, { customer }, TODAY)) !== null],
		['cancel as staff', (state) => state.staffCanCancel, async (id) => (await cancelReservation(id, 'staff', TODAY)) !== null],
		['hand the car over', (state) => state.canPickUp, (id) => recordHandover(id, 'picked-up', NOON)],
		['take the car back', (state) => state.canReturn, (id) => recordHandover(id, 'returned', NOON)],
		['undo', (state) => state.canUndo !== null, (id) => recordHandover(id, 'undo', NOON)],
	];

	it.each(bookings)('accepts for a booking that is %s what its state allows, and nothing else', async (_name, make) => {
		// Each step gets a booking of its own, for another car, because a step changes the booking.
		for (const [index, [step, isAllowed, take]] of steps.entries()) {
			const id = await make(cars.at(index)!.slug);
			const { state } = listReservations(customer, TODAY).find((booking) => booking.id === id)!;
			expect(await take(id), step).toBe(isAllowed(state));
		}
	});
});
