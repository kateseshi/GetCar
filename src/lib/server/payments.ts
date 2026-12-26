/**
 * Paying for a booking online. Server-only.
 *
 * A booking is confirmed whether it is paid online or not: a payment that fails
 * or is never finished only means that the customer pays at pickup.
 *
 * Nothing the browser says about a payment is believed. The server asks the
 * bank instead, and every step can be repeated without harm. When the bank
 * can't be reached, the payment stays unfinished and is looked at again the next
 * time the customer or staff open their page.
 */
import { randomInt } from 'node:crypto';

import { formatPrice, getCarBySlug } from '@/data/cars';
import { todayInAlmaty } from '@/lib/booking';
import { stateOf, type BookingFacts, type BookingState } from '@/lib/bookingStates';
import { bankFor, type BankPayment, type PayMethod } from '@/lib/server/banks';
import { getDb, transaction } from '@/lib/server/db';
import { notify } from '@/lib/server/notifications';

/**
 * pending   — the customer was sent to the bank
 * paid      — the bank has taken the money
 * failed    — the card was declined, or nobody paid in time
 * refunding — the money has to go back, but the bank hasn't confirmed it yet
 * refunded  — the bank has sent the money back
 */
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunding' | 'refunded';

interface Payment extends BankPayment {
	payment_id: number;
	reservation_id: number;
	method: PayMethod;
	status: PaymentStatus;
	created_at: string;
}

/** The bank closes its page after 20 minutes. This is a little longer, to be sure that nobody can still pay. */
const OPEN_FOR_MS = 30 * 60_000;
/** The most payments to ask the bank about at once. */
const MAX_AT_ONCE = 20;

/** SQL for the payment that counts for a booking: the paid one, else a refund, else the last try. */
export const PAYMENT_STATUS = `(
	SELECT payments.status FROM payments WHERE payments.reservation_id = reservations.reservation_id
	ORDER BY payments.status = 'paid' DESC, payments.status = 'refunding' DESC, payments.status = 'refunded' DESC, payment_id DESC
	LIMIT 1
)`;

/** 15 random digits: the bank wants a number it has never seen before. */
const newInvoice = () => String(randomInt(1, 10)) + String(randomInt(10 ** 14)).padStart(14, '0');

const openSince = (now: Date) => new Date(now.getTime() - OPEN_FOR_MS).toISOString();

function report({ method, invoice }: Payment, error: unknown): void {
	console.error(`Payment ${invoice} (${method}): ${error instanceof Error ? error.message : String(error)}`);
}

export type StartResult = { ok: true; url: string } | { ok: false; reason: 'not-payable' | 'bank-unreachable' };

/** Starts a payment for the customer's own booking. They pay at the returned address and come back to `returnUrl`. */
export async function startPayment(
	userId: number,
	reservationId: number,
	method: PayMethod,
	returnUrl: string,
	now = new Date(),
): Promise<StartResult> {
	const db = getDb();
	const payment = transaction(db, () => {
		const booking = db
			.prepare(
				`SELECT status, start_date AS startDate, end_date AS endDate, picked_up_at AS pickedUpAt, returned_at AS returnedAt
				 FROM reservations WHERE reservation_id = ? AND user_id = ?`,
			)
			.get(reservationId, userId) as BookingFacts | undefined;
		if (!booking || !stateOf(booking, todayInAlmaty(now)).canPay) return undefined;
		return db
			.prepare(
				`INSERT INTO payments (reservation_id, method, invoice, amount, status, created_at)
				 SELECT reservation_id, ?, ?, total_price, 'pending', ? FROM reservations
				 WHERE reservation_id = ?
				   AND NOT EXISTS (SELECT 1 FROM payments AS other WHERE other.reservation_id = reservations.reservation_id AND other.status = 'paid')
				 RETURNING *`,
			)
			.get(method, newInvoice(), now.toISOString(), reservationId) as Payment | undefined;
	});
	if (!payment) return { ok: false, reason: 'not-payable' };
	try {
		return { ok: true, url: await bankFor(method).payPage(payment, { description: 'GetCar: car rental', returnUrl }) };
	} catch (error) {
		report(payment, error);
		// The customer never got to see a page for this one.
		getDb().prepare('DELETE FROM payments WHERE payment_id = ?').run(payment.payment_id);
		return { ok: false, reason: 'bank-unreachable' };
	}
}

/** Changes the status, unless another request was faster. */
function move(payment: Payment, to: PaymentStatus): boolean {
	const { changes } = getDb()
		.prepare('UPDATE payments SET status = ? WHERE payment_id = ? AND status = ?')
		.run(to, payment.payment_id, payment.status);
	if (changes > 0) payment.status = to;
	return changes > 0;
}

/** Is the booking still on, and not paid with another payment? */
function isWanted({ reservation_id }: Payment): boolean {
	const row = getDb()
		.prepare(
			`SELECT 1 FROM reservations WHERE reservation_id = ? AND status = 'confirmed'
			 AND NOT EXISTS (SELECT 1 FROM payments WHERE payments.reservation_id = reservations.reservation_id AND payments.status = 'paid')`,
		)
		.get(reservation_id);
	return row !== undefined;
}

function tell({ reservation_id }: Payment, title: string, body: string): void {
	const booking = getDb().prepare('SELECT user_id, car_slug FROM reservations WHERE reservation_id = ?').get(reservation_id) as
		| { user_id: number; car_slug: string }
		| undefined;
	if (!booking) return;
	notify(booking.user_id, { title: `${title}: ${getCarBySlug(booking.car_slug)?.name ?? booking.car_slug}`, body, link: '/account/#bookings' });
}

/** Asks the bank about one payment, and takes the money or sends it back. */
async function settle(payment: Payment, now: Date): Promise<void> {
	const bank = bankFor(payment.method);
	try {
		if (payment.status !== 'refunding') {
			const state = await bank.check(payment);
			if (state === 'waiting' && payment.created_at > openSince(now)) return;
			if (state !== 'reserved' && state !== 'collected') {
				move(payment, 'failed');
				return;
			}
			if (isWanted(payment)) {
				if (state === 'reserved') await bank.collect(payment);
				// Checked again: the booking may have been cancelled while the bank was working.
				if (transaction(getDb(), () => isWanted(payment) && move(payment, 'paid'))) {
					tell(payment, 'Payment received', `You paid ${formatPrice(payment.amount)} online. There is nothing left to pay at pickup.`);
					return;
				}
			}
			if (!move(payment, 'refunding')) return;
		}
		await bank.giveBack(payment);
		if (move(payment, 'refunded')) tell(payment, 'Money sent back', `${formatPrice(payment.amount)} is on its way back to your card.`);
	} catch (error) {
		report(payment, error);
	}
}

/**
 * Settles the payments that aren't finished yet: of one booking, of one
 * customer, or of everybody. A declined card counts as unfinished for as long as
 * the bank's page is open, because the customer can try another card there.
 */
export async function settleUnfinished(of: { booking?: number; user?: number } = {}, now = new Date()): Promise<void> {
	const unfinished = getDb()
		.prepare(
			`SELECT payments.* FROM payments JOIN reservations USING (reservation_id)
			 WHERE (payments.status IN ('pending', 'refunding') OR (payments.status = 'failed' AND payments.created_at > :open))
			   AND (:booking IS NULL OR reservation_id = :booking) AND (:user IS NULL OR user_id = :user)
			 ORDER BY payment_id LIMIT ${MAX_AT_ONCE}`,
		)
		.all({ open: openSince(now), booking: of.booking ?? null, user: of.user ?? null }) as unknown as Payment[];
	await Promise.all(unfinished.map((payment) => settle(payment, now)));
}

/** Marks what was paid for a booking to be sent back. Run it together with the cancellation, then settle. */
export function startRefund(reservationId: number): boolean {
	return getDb().prepare(`UPDATE payments SET status = 'refunding' WHERE reservation_id = ? AND status = 'paid'`).run(reservationId).changes > 0;
}

/** True while money is on its way to or from this customer. */
export function hasOpenPayments(userId: number): boolean {
	const row = getDb()
		.prepare(
			`SELECT 1 FROM payments JOIN reservations USING (reservation_id)
			 WHERE user_id = ? AND payments.status IN ('pending', 'refunding') LIMIT 1`,
		)
		.get(userId);
	return row !== undefined;
}

/** How a booking is paid, in words. Nothing for one that is over and was never paid online. */
export function paymentText(payment: PaymentStatus | null, state: BookingState): string | undefined {
	if (payment === 'paid') return 'Paid online';
	if (payment === 'refunding') return 'Refund on its way';
	if (payment === 'refunded') return 'Refunded';
	if (!state.canPay) return undefined;
	return payment === 'pending' ? 'Online payment not finished' : 'Pay at pickup';
}

/** What happened to the money of a booking that was just cancelled. */
export function refundText(payment: PaymentStatus | null): string {
	if (payment === 'refunded') return 'The money was sent back to the card.';
	if (payment === 'refunding') return 'The bank isn’t answering, so the money goes back to the card a little later.';
	return 'Nothing was charged.';
}
