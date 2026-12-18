/**
 * Reservations. Server-only.
 *
 * A car can't be booked twice for overlapping dates. The check and the insert
 * run in one transaction, so two people booking at once can't both succeed.
 * The return day is free for the next pickup (same-day turnaround).
 */
import { formatPrice, getCarBySlug } from '@/data/cars';
import { checkDates, formatDisplayDate, quote, rentalDays, todayInAlmaty, type DateProblem } from '@/lib/booking';
import { getDb, transaction } from '@/lib/server/db';
import { notify } from '@/lib/server/notifications';

export type ReservationStatus = 'confirmed' | 'cancelled';

export interface Reservation {
	id: number;
	carSlug: string;
	carName: string;
	startDate: string;
	endDate: string;
	days: number;
	dailyRate: number;
	total: number;
	status: ReservationStatus;
	createdAt: string;
}

interface ReservationRow {
	reservation_id: number;
	car_slug: string;
	start_date: string;
	end_date: string;
	days: number;
	daily_rate: number;
	total_price: number;
	status: ReservationStatus;
	created_at: string;
}

const toReservation = (row: ReservationRow): Reservation => ({
	id: row.reservation_id,
	carSlug: row.car_slug,
	carName: getCarBySlug(row.car_slug)?.name ?? row.car_slug,
	startDate: row.start_date,
	endDate: row.end_date,
	days: row.days,
	dailyRate: row.daily_rate,
	total: row.total_price,
	status: row.status,
	createdAt: row.created_at,
});

export type BookingResult =
	| { ok: true; reservation: Reservation }
	| { ok: false; reason: 'unknown-car' | 'unavailable' | DateProblem };

/** Confirmed bookings of this car that overlap [start, end). */
export function overlappingBookings(carSlug: string, start: string, end: string): { start: string; end: string }[] {
	return getDb()
		.prepare(
			`SELECT start_date AS start, end_date AS end FROM reservations
			 WHERE car_slug = ? AND status = 'confirmed' AND start_date < ? AND end_date > ?
			 ORDER BY start_date`,
		)
		.all(carSlug, end, start) as { start: string; end: string }[];
}

/** Upcoming confirmed bookings of a car, so the form can show when it is taken. */
export function bookedRanges(carSlug: string, today = todayInAlmaty()): { start: string; end: string }[] {
	return getDb()
		.prepare(
			`SELECT start_date AS start, end_date AS end FROM reservations
			 WHERE car_slug = ? AND status = 'confirmed' AND end_date > ? ORDER BY start_date LIMIT 20`,
		)
		.all(carSlug, today) as { start: string; end: string }[];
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

	const reservation = toReservation(row);
	notify(userId, {
		title: `Booking confirmed: ${car.name}`,
		body: `${formatDisplayDate(reservation.startDate)} to ${formatDisplayDate(reservation.endDate)}, ${days} ${days === 1 ? 'day' : 'days'}, ${formatPrice(reservation.total)}. Pay at pickup in Almaty.`,
		link: '/account/#bookings',
	});
	return { ok: true, reservation };
}

export function listReservations(userId: number): Reservation[] {
	const rows = getDb()
		.prepare('SELECT * FROM reservations WHERE user_id = ? ORDER BY start_date DESC, reservation_id DESC')
		.all(userId) as unknown as ReservationRow[];
	return rows.map(toReservation);
}

/** Cancels the user's own upcoming booking. Returns false if it isn't theirs, already cancelled, or started. */
export function cancelReservation(userId: number, reservationId: number, today = todayInAlmaty()): boolean {
	const row = getDb()
		.prepare(
			`UPDATE reservations SET status = 'cancelled'
			 WHERE reservation_id = ? AND user_id = ? AND status = 'confirmed' AND start_date > ?
			 RETURNING *`,
		)
		.get(reservationId, userId, today) as ReservationRow | undefined;
	if (!row) return false;
	const reservation = toReservation(row);
	notify(userId, {
		title: `Booking cancelled: ${reservation.carName}`,
		body: `Your booking for ${formatDisplayDate(reservation.startDate)} to ${formatDisplayDate(reservation.endDate)} is cancelled. Nothing was charged.`,
		link: '/account/#bookings',
	});
	return true;
}
