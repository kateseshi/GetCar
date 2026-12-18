import { describe, expect, it } from 'vitest';

import { CAR_CATEGORIES, cars, formatPrice, getCarBySlug } from '@/data/cars';
import { filterCars, isCategoryFilter, isSortOrder, sortCars } from '@/lib/catalog';

const prices = (list: readonly { price: number }[]) => list.map((car) => car.price);

describe('filterCars', () => {
	it('returns every car for All with no search', () => {
		expect(filterCars(cars, 'All', '')).toHaveLength(cars.length);
	});

	it('matches the search in the name, category or subtitle, ignoring case and spaces', () => {
		expect(filterCars(cars, 'All', '  cullinan ').map((car) => car.slug)).toEqual(['rolls-royce-cullinan']);
		// "sports" finds the 3 Sports cars plus any car with "sports" in its subtitle.
		const sports = filterCars(cars, 'All', 'SPORTS');
		expect(sports.filter((car) => car.category === 'Sports')).toHaveLength(3);
		sports.forEach((car) =>
			expect(`${car.name} ${car.category} ${car.subtitle}`.toLowerCase()).toContain('sports'),
		);
		expect(filterCars(cars, 'All', 'zzz')).toEqual([]);
	});

	it('combines the category and the search', () => {
		const result = filterCars(cars, 'SUV', 'rolls');
		expect(result.map((car) => car.slug)).toEqual(['rolls-royce-cullinan']);
	});

	it('never changes the input array (UC-1)', () => {
		const before = cars.map((car) => car.slug);
		filterCars(cars, 'Electric', 'porsche');
		sortCars(cars, 'price-desc');
		expect(cars.map((car) => car.slug)).toEqual(before);
	});
});

describe('sortCars', () => {
	it('keeps the Featured order', () => {
		expect(sortCars(cars, 'featured')).toEqual([...cars]);
	});

	it('sorts by price low to high and high to low', () => {
		const asc = prices(sortCars(cars, 'price-asc'));
		const desc = prices(sortCars(cars, 'price-desc'));
		expect(asc).toEqual([...asc].sort((a, b) => a - b));
		expect(desc).toEqual([...asc].reverse());
	});
});

describe('type guards and car data', () => {
	it('recognise valid sort orders and categories only', () => {
		expect(isSortOrder('price-asc')).toBe(true);
		expect(isSortOrder('cheapest')).toBe(false);
		expect(isCategoryFilter('Sports')).toBe(true);
		expect(isCategoryFilter('Compact')).toBe(false);
	});

	it('has 12 cars, three per category, with unique URL-safe slugs', () => {
		expect(cars).toHaveLength(12);
		for (const category of CAR_CATEGORIES) {
			expect(cars.filter((car) => car.category === category)).toHaveLength(3);
		}
		const slugs = cars.map((car) => car.slug);
		expect(new Set(slugs).size).toBe(slugs.length);
		slugs.forEach((slug) => {
			expect(slug).toMatch(/^[a-z0-9-]+$/);
			expect(slug).not.toMatch(/^-|-$|--/);
		});
	});

	it('finds a car by slug, or returns undefined', () => {
		expect(getCarBySlug('ferrari-roma')?.name).toBe('Ferrari Roma');
		expect(getCarBySlug('no-such-car')).toBeUndefined();
	});

	it('formats prices with non-breaking spaces and ₸', () => {
		expect(formatPrice(900)).toBe('900\u00a0₸');
		expect(formatPrice(1_234_567)).toBe('1\u00a0234\u00a0567\u00a0₸');
	});
});
