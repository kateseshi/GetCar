import { describe, expect, it } from 'vitest';

import {
	MAX_BOOKING_DAYS,
	MAX_DAYS_AHEAD,
	addDays,
	checkDates,
	formatDayOf,
	formatDisplayDate,
	parseDate,
	quote,
	rentalDays,
	todayInAlmaty,
} from '@/lib/booking';

const TODAY = '2026-12-18';

describe('booking dates', () => {
	it('parses only real YYYY-MM-DD dates', () => {
		expect(parseDate('2026-12-18')?.toISOString()).toBe('2026-12-18T00:00:00.000Z');
		expect(parseDate('2026-02-30')).toBeNull();
		expect(parseDate('18.12.2026')).toBeNull();
		expect(parseDate('')).toBeNull();
	});

	it('counts rental days from pickup to return, across month ends', () => {
		expect(rentalDays('2026-12-18', '2026-12-21')).toBe(3);
		expect(rentalDays('2026-12-30', '2027-01-02')).toBe(3);
		expect(rentalDays('bad', '2026-12-21')).toBe(0);
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(() => addDays('nope', 1)).toThrow();
	});

	it('uses the Almaty calendar day for "today"', () => {
		// 20:30 UTC on 17 Dec is already 18 Dec in Almaty (UTC+5).
		expect(todayInAlmaty(new Date('2026-12-17T20:30:00Z'))).toBe('2026-12-18');
		expect(formatDayOf('2026-12-17T20:30:00.000Z')).toBe('18 Dec 2026');
		expect(formatDayOf('2026-12-17T18:30:00.000Z')).toBe('17 Dec 2026');
	});

	it('accepts valid dates and names each problem', () => {
		expect(checkDates('2026-12-19', '2026-12-22', TODAY)).toBeNull();
		expect(checkDates(TODAY, addDays(TODAY, 1), TODAY)).toBeNull();
		expect(checkDates('x', '2026-12-22', TODAY)).toBe('invalid');
		expect(checkDates('2026-12-17', '2026-12-20', TODAY)).toBe('in-the-past');
		expect(checkDates(addDays(TODAY, MAX_DAYS_AHEAD + 1), addDays(TODAY, MAX_DAYS_AHEAD + 2), TODAY)).toBe('too-far-ahead');
		expect(checkDates('2026-12-20', '2026-12-20', TODAY)).toBe('return-before-pickup');
		expect(checkDates('2026-12-20', addDays('2026-12-20', MAX_BOOKING_DAYS + 1), TODAY)).toBe('too-long');
		expect(checkDates('2026-12-20', addDays('2026-12-20', MAX_BOOKING_DAYS), TODAY)).toBeNull();
	});

	it('formats dates for people', () => {
		expect(formatDisplayDate('2026-12-18')).toBe('18 Dec 2026');
		expect(formatDisplayDate('bad')).toBe('bad');
	});
});

describe('booking price (Strategy pattern)', () => {
	it('charges the day rate for 1–6 days', () => {
		expect(quote(389_900, 3)).toEqual({ days: 3, trip: 'day', dailyRate: 389_900, total: 1_169_700, saving: 0 });
	});

	it('charges the discounted week rate for every day from 7 days', () => {
		const price = quote(389_900, 7);
		expect(price.trip).toBe('week');
		expect(price.dailyRate).toBe(350_900);
		expect(price.total).toBe(350_900 * 7);
		expect(price.saving).toBe((389_900 - 350_900) * 7);
	});
});
