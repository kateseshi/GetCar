/**
 * Pure catalog operations used by ShopBrowser (FR-03, FR-04, FR-05).
 * They never change the input array (UC-1 postcondition) and are easy to unit-test.
 */
import type { Car } from '@/data/cars';
import type { CategoryFilter } from '@/lib/eventHub';

export type SortOrder = 'featured' | 'price-asc' | 'price-desc';

export const SORT_OPTIONS: readonly { value: SortOrder; label: string }[] = [
	{ value: 'featured', label: 'Featured' },
	{ value: 'price-asc', label: 'Price: low to high' },
	{ value: 'price-desc', label: 'Price: high to low' },
];

export const CATEGORY_OPTIONS: readonly { value: CategoryFilter; label: string }[] = [
	{ value: 'All', label: 'All cars' },
	{ value: 'Electric', label: 'Electric' },
	{ value: 'SUV', label: 'SUV' },
	{ value: 'Sedan', label: 'Sedan' },
	{ value: 'Compact', label: 'Compact' },
];

/** Category filter + case-insensitive search on name, category and subtitle. */
export function filterCars(cars: readonly Car[], category: CategoryFilter, query: string): Car[] {
	const needle = query.trim().toLocaleLowerCase('en');
	return cars.filter((car) => {
		if (category !== 'All' && car.category !== category) return false;
		if (!needle) return true;
		return [car.name, car.category, car.subtitle].some((field) =>
			field.toLocaleLowerCase('en').includes(needle),
		);
	});
}

/** Sorts a copy by base daily price; 'featured' keeps the original order (FR-05). */
export function sortCars(cars: readonly Car[], order: SortOrder): Car[] {
	const copy = [...cars];
	if (order === 'price-asc') copy.sort((a, b) => a.price - b.price);
	if (order === 'price-desc') copy.sort((a, b) => b.price - a.price);
	return copy;
}

export const isSortOrder = (value: string): value is SortOrder =>
	SORT_OPTIONS.some((option) => option.value === value);

export const isCategoryFilter = (value: string): value is CategoryFilter =>
	CATEGORY_OPTIONS.some((option) => option.value === value);
