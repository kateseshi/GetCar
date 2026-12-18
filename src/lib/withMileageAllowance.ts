/**
 * withMileageAllowance — Decorator (spec §4.4, FR-08).
 *
 * A functional data decorator: returns a copy of the car with an extra
 * includedDistance field. The original Car is never changed.
 */
import type { Car } from '@/data/cars';

/** Kilometres included per rental day (FR-08). */
export const INCLUDED_KM_PER_DAY = 100;

export type WithMileage<T extends Car = Car> = T & {
	readonly includedDistance: string;
};

export function withMileageAllowance<T extends Car>(car: T): WithMileage<T> {
	return { ...car, includedDistance: `${INCLUDED_KM_PER_DAY} km included daily` };
}
