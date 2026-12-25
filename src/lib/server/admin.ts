/**
 * What staff see and do on /admin/. Server-only. Nothing here checks who is
 * asking: src/middleware.ts guards the pages, and requireAdmin the actions.
 */
import { bookingStage, todayInAlmaty, type BookingStage } from '@/lib/booking';
import { normalizeEmail, type Role } from '@/lib/server/auth';
import { getDb, transaction } from '@/lib/server/db';
import { PAYMENT_STATUS } from '@/lib/server/payments';
import { overlappingBookings, toReservation, type Reservation, type ReservationRow } from '@/lib/server/reservations';

/** Longest list on one page; the search narrows it down. */
export const MAX_ROWS = 100;

// ---------- Lists ----------

/** The lists on the bookings page. */
export const BOOKING_VIEWS = ['upcoming', 'out', 'finished', 'cancelled', 'all'] as const;
export type BookingView = (typeof BOOKING_VIEWS)[number];

export interface AdminBooking extends Reservation {
	stage: BookingStage;
	customer: { name: string; email: string; phone: string };
}

export interface Customer {
	id: number;
	name: string;
	email: string;
	phone: string;
	role: Role;
	createdAt: string;
	bookings: number;
}

const digits = (text: string) => text.replace(/\D/g, '');

const isInView = (view: BookingView, { stage }: AdminBooking): boolean =>
	view === 'all' || view === (stage === 'returned' || stage === 'ended' ? 'finished' : stage);

/** True when any of the texts contains the search. A phone number matches however it is spaced. */
function matches(search: string, phone: string, texts: string[]): boolean {
	const wanted = normalizeEmail(search);
	if (texts.some((text) => text.toLowerCase().includes(wanted))) return true;
	return /^[+\d\s()-]{4,}$/.test(wanted) && digits(phone).includes(digits(wanted));
}

/** One list of bookings, the most urgent first, and how many each list has. */
export function listBookings(
	view: BookingView,
	search = '',
	today = todayInAlmaty(),
): { bookings: AdminBooking[]; counts: Map<BookingView, number> } {
	const rows = getDb()
		.prepare(
			`SELECT reservations.*, ${PAYMENT_STATUS} AS payment, users.name, users.email, users.phone FROM reservations JOIN users USING (user_id)
			 ORDER BY start_date, reservation_id`,
		)
		.all() as unknown as (ReservationRow & AdminBooking['customer'])[];
	const found = rows
		.map((row): AdminBooking => {
			const booking = toReservation(row);
			return { ...booking, stage: bookingStage(booking, today), customer: { name: row.name, email: row.email, phone: row.phone } };
		})
		.filter(({ id, carName, customer }) => matches(search, customer.phone, [customer.name, customer.email, carName, `#${id}`]));

	const pick = (name: BookingView) => found.filter((booking) => isInView(name, booking));
	const bookings = pick(view);
	// Next pickup first, next return first; everything that is over starts with the latest.
	if (view === 'out') bookings.sort((a, b) => a.endDate.localeCompare(b.endDate));
	else if (view !== 'upcoming') bookings.reverse();

	return { bookings, counts: new Map(BOOKING_VIEWS.map((name) => [name, pick(name).length])) };
}

/** Every account, newest first, with its number of bookings that weren't cancelled. */
export function listCustomers(search = ''): Customer[] {
	const rows = getDb()
		.prepare(
			`SELECT user_id AS id, name, email, phone, role, created_at AS createdAt,
			        (SELECT COUNT(*) FROM reservations WHERE user_id = users.user_id AND status = 'confirmed') AS bookings
			 FROM users ORDER BY created_at DESC, user_id DESC`,
		)
		.all() as unknown as Customer[];
	return rows.filter((row) => matches(search, row.phone, [row.name, row.email]));
}

// ---------- Actions ----------

export const HANDOVER_STEPS = ['picked-up', 'returned', 'undo'] as const;
export type HandoverStep = (typeof HANDOVER_STEPS)[number];

/**
 * Records that a car was picked up or came back, or takes the last of these
 * steps back. Returns false when the step doesn't fit the booking (any more).
 */
export function recordHandover(reservationId: number, step: HandoverStep, now = new Date()): boolean {
	const db = getDb();
	const change = (sql: string, ...values: (string | number)[]) => db.prepare(sql).run(...values).changes > 0;

	if (step === 'picked-up') {
		return change(
			`UPDATE reservations SET picked_up_at = ?
			 WHERE reservation_id = ? AND status = 'confirmed' AND picked_up_at IS NULL AND start_date <= ?`,
			now.toISOString(),
			reservationId,
			todayInAlmaty(now),
		);
	}
	if (step === 'returned') {
		return change(
			'UPDATE reservations SET returned_at = ? WHERE reservation_id = ? AND picked_up_at IS NOT NULL AND returned_at IS NULL',
			now.toISOString(),
			reservationId,
		);
	}
	return transaction(db, () => {
		const row = db.prepare('SELECT * FROM reservations WHERE reservation_id = ?').get(reservationId) as ReservationRow | undefined;
		if (!row?.returned_at) {
			return change('UPDATE reservations SET picked_up_at = NULL WHERE reservation_id = ? AND picked_up_at IS NOT NULL', reservationId);
		}
		// The car's remaining days became free when it came back: someone may have booked them.
		if (overlappingBookings(row.car_slug, row.start_date, row.end_date).length > 0) return false;
		return change('UPDATE reservations SET returned_at = NULL WHERE reservation_id = ?', reservationId);
	});
}
