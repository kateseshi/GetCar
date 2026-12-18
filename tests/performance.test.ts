import { describe, expect, it } from 'vitest';

import { cars, type Car } from '@/data/cars';
import { filterCars, sortCars } from '@/lib/catalog';

/** 1000 cars built from the real fleet, with varied names and prices. */
const bigFleet: Car[] = Array.from({ length: 1000 }, (_, i) => {
	const base = cars[i % cars.length];
	return { ...base, slug: `${base.slug}-${i}`, name: `${base.name} ${i}`, price: base.price + ((i * 7919) % 50_000) };
});

describe('Performance (NFR: filtering under 200 ms)', () => {
	it('filters and sorts 1000 cars in under 200 ms', () => {
		const start = performance.now();
		for (const order of ['featured', 'price-asc', 'price-desc'] as const) {
			sortCars(filterCars(bigFleet, 'All', ''), order);
			sortCars(filterCars(bigFleet, 'SUV', 'rolls'), order);
			sortCars(filterCars(bigFleet, 'All', 'porsche 9'), order);
		}
		// Nine filter + sort passes; the requirement is for one.
		const perPass = (performance.now() - start) / 9;

		expect(filterCars(bigFleet, 'All', '')).toHaveLength(1000);
		expect(perPass).toBeLessThan(200);
	});
});
