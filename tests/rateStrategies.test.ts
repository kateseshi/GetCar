import { describe, expect, it } from 'vitest';

import { formatPrice } from '@/data/cars';
import { TRIP_OPTIONS, WEEK_DISCOUNT, rateStrategies } from '@/lib/rateStrategies';

describe('rateStrategies: Strategy (spec §4.3)', () => {
	it('TC-06: the day rate of 48 900 ₸ is 48 900 ₸ per day', () => {
		const rate = rateStrategies.day(48_900);
		expect(rate.daily).toBe(48_900);
		expect(formatPrice(rate.daily)).toBe('48\u00a0900\u00a0₸');
		expect(rate.label).toBe('per day');
	});

	it('TC-07: the week rate of 48 900 ₸ is 44 000 ₸ average per day', () => {
		const rate = rateStrategies.week(48_900);
		expect(rate.daily).toBe(44_000);
		expect(formatPrice(rate.daily)).toBe('44\u00a0000\u00a0₸');
		expect(rate.label).toBe('avg. per day · 7 days');
	});

	it('applies a 10% weekly discount, rounded to the nearest 100 ₸', () => {
		expect(WEEK_DISCOUNT).toBe(0.1);
		expect(rateStrategies.week(389_900).daily).toBe(350_900); // 350 910 → 350 900
		expect(rateStrategies.week(229_950).daily).toBe(207_000); // 206 955 → 207 000
		expect(rateStrategies.week(890_000).daily).toBe(801_000);
	});

	it('offers a toggle option for every strategy, in day → week order', () => {
		expect(TRIP_OPTIONS.map((option) => option.value)).toEqual(['day', 'week']);
		expect(Object.keys(rateStrategies).sort()).toEqual(['day', 'week']);
	});
});
