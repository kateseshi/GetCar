/**
 * Reservations. Server-only.
 *
 * A car can't be booked twice for overlapping dates. The check and the insert
 * run in one transaction, so two people booking at once can't both succeed.
 * The return day is free for the next pickup (same-day turnaround), and so are
 * the remaining days of a car that came back early.
 */
import { formatPrice, getCarBySlug } from '@/data/cars';
import { OFFICE_ADDRESS } from '@/data/office';
import type { BookedRange } from '@/lib/availability';
import { checkDates, formatDisplayDate, quote, rentalDays, todayInAlmaty, type DateProblem } from '@/lib/booking';
import { stateOf, type BookingFacts, type BookingState } from '@/lib/bookingStates';
import { getDb, transaction } from '@/lib/server/db';
import { notify } from '@/lib/server/notifications';
import { PAYMENT_STATUS, settleUnfinished, startRefund, type PaymentStatus } from '@/lib/server/payments';

export interface Reservation extends BookingFacts {
	id: number;
	carSlug: string;
	carName: string;
	days: number;
	dailyRate: number;
	total: number;
	/** Where the booking is now, and what can be done with it (State pattern). */
	state: BookingState;
	/** The online payment, or null if there never was one. */
	payment: PaymentStatus | null;
	createdAt: string;
}

export interface ReservationRow {
	reservation_id: number;
	user_id: number;
	car_slug: string;
	start_date: string;
	end_date: string;
	days: number;
	daily_rate: number;
	total_price: number;
	status: BookingFacts['status'];
	picked_up_at: string | null;
	returned_at: string | null;
	payment?: PaymentStatus | null;
	created_at: string;
}

export function toReservation(row: ReservationRow, today: string): Reservation {
	const facts: BookingFacts = {
		status: row.status,
		startDate: row.start_date,
		endDate: row.end_date,
		pickedUpAt: row.picked_up_at,
		returnedAt: row.returned_at,
	};
	return {
		...facts,
		id: row.reservation_id,
		carSlug: row.car_slug,
		carName: getCarBySlug(row.car_slug)?.name ?? row.car_slug,
		days: row.days,
		dailyRate: row.daily_rate,
		total: row.total_price,
		state: stateOf(facts, today),
		payment: row.payment ?? null,
		createdAt: row.created_at,
	};
}

/** One booking as it is stored. Read it in the transaction that changes it. */
export const findRow = (reservationId: number): ReservationRow | undefined =>
	getDb().prepare('SELECT * FROM reservations WHERE reservation_id = ?').get(reservationId) as ReservationRow | undefined;

export type BookingResult =
	| { ok: true; reservation: Reservation }
	| { ok: false; reason: 'unknown-car' | 'unavailable' | DateProblem };

/** A booking that keeps its car: not cancelled, and the car is not back yet. */
const HOLDS_CAR = `status = 'confirmed' AND returned_at IS NULL`;

/** Bookings that hold this car on some day of [start, end). */
export function overlappingBookings(carSlug: string, start: string, end: string): BookedRange[] {
	return getDb()
		.prepare(
			`SELECT start_date AS start, end_date AS end FROM reservations
			 WHERE car_slug = ? AND ${HOLDS_CAR} AND start_date < ? AND end_date > ?
			 ORDER BY start_date`,
		)
		.all(carSlug, end, start) as unknown as BookedRange[];
}

/** The current and upcoming bookings of a car, for its calendar and the booking form. */
export function bookedRanges(carSlug: string, today = todayInAlmaty()): BookedRange[] {
	return getDb()
		.prepare(
			`SELECT start_date AS start, end_date AS end FROM reservations
			 WHERE car_slug = ? AND ${HOLDS_CAR} AND end_date > ? ORDER BY start_date`,
		)
		.all(carSlug, today) as unknown as BookedRange[];
}

export function createReservation(
	userId: number,
	input: { carSlug: string; startDate: string; endDate: string },
	today = todayInAlmaty(),
): BookingResult {
	const car = getCarBySlug(input.carSlug);
	if (!car) return { ok: false, reason: 'unknown-car' };
	const problem = checkDates(input.startDate, input.endDate, today);
	if (problem) return { ok: false, reason: problem };

	const days = rentalDays(input.startDate, input.endDate);
	const price = quote(car.price, days);
	const db = getDb();

	const row = transaction(db, () => {
		if (overlappingBookings(car.slug, input.startDate, input.endDate).length > 0) return null;
		return db
			.prepare(
				`INSERT INTO reservations (user_id, car_slug, start_date, end_date, days, daily_rate, total_price, status)
				 VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed') RETURNING *`,
			)
			.get(userId, car.slug, input.startDate, input.endDate, days, price.dailyRate, price.total) as unknown as ReservationRow;
	});
	if (!row) return { ok: false, reason: 'unavailable' };

	const reservation = toReservation(row, today);
	notify(userId, {
		title: `Booking confirmed: ${car.name}`,
		body: `${formatDisplayDate(reservation.startDate)} to ${formatDisplayDate(reservation.endDate)}, ${days} ${days === 1 ? 'day' : 'days'}, ${formatPrice(reservation.total)}. Pickup: ${OFFICE_ADDRESS}. Pay online or there.`,
		link: '/account/#bookings',
	});
	return { ok: true, reservation };
}

export function listReservations(userId: number, today = todayInAlmaty()): Reservation[] {
	const rows = getDb()
		.prepare(`SELECT *, ${PAYMENT_STATUS} AS payment FROM reservations WHERE user_id = ? ORDER BY start_date DESC, reservation_id DESC`)
		.all(userId) as unknown as ReservationRow[];
	return rows.map((row) => toReservation(row, today));
}

/**
 * Cancels a booking, tells the customer and sends back what was paid online.
 * Customers can cancel only their own bookings, and only while the booking's
 * state allows it. Returns null otherwise.
 */
export async function cancelReservation(
	reservationId: number,
	by: { customer: number } | 'staff',
	today = todayInAlmaty(),
): Promise<Reservation | null> {
	// First, so that a payment made a moment ago is sent back as well.
	await settleUnfinished({ booking: reservationId });

	const db = getDb();
	const result = transaction(db, () => {
		const row = findRow(reservationId);
		if (!row) return null;
		const { state } = toReservation(row, today);
		const allowed = by === 'staff' ? state.staffCanCancel : row.user_id === by.customer && state.customerCanCancel;
		if (!allowed) return null;
		db.prepare(`UPDATE reservations SET status = 'cancelled' WHERE reservation_id = ?`).run(reservationId);
		return { ...toReservation({ ...row, status: 'cancelled' }, today), userId: row.user_id, wasPaid: startRefund(reservationId) };
	});
	if (!result) return null;

	const dates = `${formatDisplayDate(result.startDate)} to ${formatDisplayDate(result.endDate)}`;
	const money = result.wasPaid ? 'Your money goes back to your card.' : 'Nothing was charged.';
	notify(result.userId, {
		title: `Booking cancelled: ${result.carName}`,
		body:
			by === 'staff'
				? `GetCar had to cancel your booking for ${dates}. ${money} Questions? Write to hello@getcar.kz.`
				: `Your booking for ${dates} is cancelled. ${money}`,
		link: '/account/#bookings',
	});
	if (!result.wasPaid) return result;
	await settleUnfinished({ booking: reservationId });
	const { payment } = db.prepare(`SELECT ${PAYMENT_STATUS} AS payment FROM reservations WHERE reservation_id = ?`).get(reservationId) as unknown as ReservationRow;
	return { ...result, payment: payment ?? null };
}
