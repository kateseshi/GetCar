import { describe, expect, it } from 'vitest';

import { cars } from '@/data/cars';
import { INCLUDED_KM_PER_DAY, withMileageAllowance } from '@/lib/withMileageAllowance';

describe('withMileageAllowance: Decorator (spec §4.4)', () => {
	it('TC-08: adds 100 km included daily and leaves the original Car unchanged', () => {
		const original = cars[0];
		const before = structuredClone(original);

		const decorated = withMileageAllowance(original);

		expect(INCLUDED_KM_PER_DAY).toBe(100);
		expect(decorated.includedDistance).toBe('100 km included daily');
		expect(decorated).not.toBe(original);
		expect(original).toEqual(before);
		expect('includedDistance' in original).toBe(false);
	});

	it('keeps every field of the car', () => {
		const original = cars[3];
		const { includedDistance, ...rest } = withMileageAllowance(original);
		expect(includedDistance).toBeTruthy();
		expect(rest).toEqual(original);
	});
});
