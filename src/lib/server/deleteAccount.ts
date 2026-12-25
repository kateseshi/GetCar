/** Deleting an account with everything that belongs to it. Server-only. */
import { bookingStage, todayInAlmaty } from '@/lib/booking';
import { isPasswordOf } from '@/lib/server/auth';
import { getDb, transaction } from '@/lib/server/db';
import { hasOpenPayments, settleUnfinished } from '@/lib/server/payments';
import { cancelReservation, listReservations, type Reservation } from '@/lib/server/reservations';

/**
 * True from the pickup day until the car is back, or until the last day has
 * passed if it was never picked up. The account is needed until then.
 */
export function isUnderWay(booking: Reservation, today = todayInAlmaty()): boolean {
	const stage = bookingStage(booking, today);
	return stage === 'out' || (stage === 'upcoming' && booking.startDate <= today);
}

export type DeleteResult = 'deleted' | 'wrong-password' | 'rental-under-way' | 'payment-unfinished';

/**
 * Deletes the account. Upcoming bookings are cancelled first, so that what was
 * paid for them online goes back. The database then removes the account's
 * sessions, bookings, payments and notifications with it (ON DELETE CASCADE).
 */
export async function deleteAccount(userId: number, password: string, today = todayInAlmaty()): Promise<DeleteResult> {
	if (!isPasswordOf(userId, password)) return 'wrong-password';
	const current = () => listReservations(userId).filter((booking) => ['upcoming', 'out'].includes(bookingStage(booking, today)));
	if (current().some((booking) => isUnderWay(booking, today))) return 'rental-under-way';

	await settleUnfinished({ user: userId });
	if (hasOpenPayments(userId)) return 'payment-unfinished';
	for (const { id } of current()) await cancelReservation(id, { customer: userId }, today);

	return transaction(getDb(), () => {
		// Looked at again, because something may have changed while the bank was answering.
		if (current().length > 0) return 'rental-under-way';
		if (hasOpenPayments(userId)) return 'payment-unfinished';
		getDb().prepare('DELETE FROM users WHERE user_id = ?').run(userId);
		return 'deleted';
	});
}
