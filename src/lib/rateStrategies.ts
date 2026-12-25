/**
 * rateStrategies — Strategy pattern (spec §4.3, FR-06, FR-07).
 *
 * Each trip length has its own pricing algorithm, picked by key:
 *   const rate = rateStrategies[trip](car.price);
 * Adding a tariff = adding a key here; the Trip type updates automatically.
 */

export interface Rate {
	/** Price per day shown on the card, in tenge. */
	readonly daily: number;
	readonly label: string;
}

export type RateStrategy = (daily: number) => Rate;

/** Weekly discount (FR-07): 10 %. */
export const WEEK_DISCOUNT = 0.1;

/** Prices are rounded to the nearest 100 tenge (FR-07). */
const roundTo100 = (amount: number): number => Math.round(amount / 100) * 100;

export const rateStrategies = {
	/** 1 day: base price. */
	day: (daily: number): Rate => ({ daily, label: 'per day' }),
	/** 7 days: average daily price with 10 % off, rounded to 100 ₸. 48 900 → 44 000. */
	week: (daily: number): Rate => ({
		daily: roundTo100(daily * (1 - WEEK_DISCOUNT)),
		label: 'avg. per day · 7 days',
	}),
} as const satisfies Record<string, RateStrategy>;

/** Trip lengths the UI can offer: 'day' | 'week'. */
export type Trip = keyof typeof rateStrategies;

/** Button labels and order for the trip toggle (FR-06). */
export const TRIP_OPTIONS: readonly { value: Trip; label: string }[] = [
	{ value: 'day', label: '1 day' },
	{ value: 'week', label: '7 days' },
];

/**
 * Is this text a trip length we offer? Used for values from links and controls.
 * Compares with the list: `value in rateStrategies` would also accept "toString".
 */
export const isTrip = (value: string): value is Trip =>
	TRIP_OPTIONS.some((option) => option.value === value);
