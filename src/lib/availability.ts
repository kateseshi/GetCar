/**
 * When a car is free: the rules behind the calendar on every car page
 * (no server imports). A booking covers its pickup day up to, but not
 * including, its return day, so the return day is free for the next pickup.
 */
import { parseDate } from '@/lib/booking';

/** The days of one booking, as YYYY-MM-DD: `start` is the pickup day, `end` the return day. */
export interface BookedRange {
	start: string;
	end: string;
}

const covers = (range: BookedRange, day: string) => range.start <= day && day < range.end;

export const isBooked = (day: string, booked: readonly BookedRange[]): boolean => booked.some((range) => covers(range, day));

/** The first day, starting at `from`, on which the car can be picked up. */
export function nextFreeDay(from: string, booked: readonly BookedRange[]): string {
	let day = from;
	for (;;) {
		const taken = booked.find((range) => covers(range, day));
		if (!taken) return day;
		day = taken.end;
	}
}

/** The month `count` months after "2026-12" (before it when negative), as "2027-01". */
export function addMonths(month: string, count: number): string {
	const [year, number] = month.split('-').map(Number);
	return new Date(Date.UTC(year, number - 1 + count, 1)).toISOString().slice(0, 7);
}

/** The weeks of a month ("2026-12"), Monday first. Places outside the month are null. */
export function monthWeeks(month: string): (string | null)[][] {
	const first = parseDate(`${month}-01`);
	const last = parseDate(`${addMonths(month, 1)}-01`);
	if (!first || !last) throw new Error(`Invalid month: ${month}`);
	// getUTCDay() counts from Sunday; weeks here start on Monday.
	const blanks = (first.getUTCDay() + 6) % 7;
	const length = Math.round((last.getTime() - first.getTime()) / 86_400_000);
	const cells: (string | null)[] = [
		...Array<null>(blanks).fill(null),
		...Array.from({ length }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`),
	];
	while (cells.length % 7 > 0) cells.push(null);
	return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}
