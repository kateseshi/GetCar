/**
 * Booking rules shared by the server and the booking form (no server imports).
 *
 * Price: the Strategy pattern picks the rate. Bookings of 7 days or more use the
 * week strategy's discounted daily rate for every day; shorter ones the day rate.
 * The server always recomputes the price; it never trusts one sent by the browser.
 */
import { rateStrategies, type Trip } from '@/lib/rateStrategies';

export const MAX_BOOKING_DAYS = 30;
/** How far ahead a pickup can be booked. */
export const MAX_DAYS_AHEAD = 180;
export const TIME_ZONE = 'Asia/Almaty';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Parses a YYYY-MM-DD date as UTC midnight, or returns null if it is not a real date. */
export function parseDate(value: string): Date | null {
	if (!DATE_RE.test(value)) return null;
	const date = new Date(`${value}T00:00:00Z`);
	return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

export const formatDateValue = (date: Date): string => date.toISOString().slice(0, 10);

export const addDays = (value: string, days: number): string => {
	const date = parseDate(value);
	if (!date) throw new Error(`Invalid date: ${value}`);
	return formatDateValue(new Date(date.getTime() + days * DAY_MS));
};

/** Today's date in Almaty as YYYY-MM-DD. */
export function todayInAlmaty(now = new Date()): string {
	return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Number of rental days from pickup to return (the return day is not counted). */
export function rentalDays(start: string, end: string): number {
	const a = parseDate(start);
	const b = parseDate(end);
	if (!a || !b) return 0;
	return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

export interface Quote {
	days: number;
	trip: Trip;
	dailyRate: number;
	total: number;
	/** Saving compared with paying the day rate for every day. */
	saving: number;
}

export function quote(basePrice: number, days: number): Quote {
	const trip: Trip = days >= 7 ? 'week' : 'day';
	// eslint-disable-next-line security/detect-object-injection -- trip is 'day' | 'week', set just above
	const dailyRate = rateStrategies[trip](basePrice).daily;
	const total = dailyRate * days;
	return { days, trip, dailyRate, total, saving: basePrice * days - total };
}

/** When the customer pays. Paying online is always optional. */
export const PAY_CHOICES = ['pickup', 'online'] as const;
export type PayChoice = (typeof PAY_CHOICES)[number];

export type DateProblem =
	| 'invalid'
	| 'in-the-past'
	| 'too-far-ahead'
	| 'return-before-pickup'
	| 'too-long';

export const DATE_PROBLEM_TEXT: Record<DateProblem, string> = {
	invalid: 'Enter a valid pickup and return date.',
	'in-the-past': 'The pickup date cannot be in the past.',
	'too-far-ahead': `You can book up to ${MAX_DAYS_AHEAD} days ahead.`,
	'return-before-pickup': 'The return date must be after the pickup date.',
	'too-long': `A booking can be at most ${MAX_BOOKING_DAYS} days.`,
};

/** Checks the dates against today; returns the problem, or null if they are fine. */
export function checkDates(start: string, end: string, today: string): DateProblem | null {
	if (!parseDate(start) || !parseDate(end)) return 'invalid';
	if (start < today) return 'in-the-past';
	if (rentalDays(today, start) > MAX_DAYS_AHEAD) return 'too-far-ahead';
	if (end <= start) return 'return-before-pickup';
	if (rentalDays(start, end) > MAX_BOOKING_DAYS) return 'too-long';
	return null;
}

/** Where a booking is now. Staff record the handover and the return on /admin/. */
export type BookingStage = 'upcoming' | 'out' | 'returned' | 'ended' | 'cancelled';

export function bookingStage(
	booking: { status: 'confirmed' | 'cancelled'; endDate: string; pickedUpAt: string | null; returnedAt: string | null },
	today: string,
): BookingStage {
	if (booking.status === 'cancelled') return 'cancelled';
	if (booking.returnedAt) return 'returned';
	if (booking.pickedUpAt) return 'out';
	return booking.endDate > today ? 'upcoming' : 'ended';
}

/** "18 Dec 2026" */
export function formatDisplayDate(value: string): string {
	const date = parseDate(value);
	return date
		? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
		: value;
}

/** The day in Almaty on which something happened. After midnight there, it is still yesterday in UTC. */
export const formatDayOf = (moment: string): string => formatDisplayDate(todayInAlmaty(new Date(moment)));
