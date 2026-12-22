/**
 * GetCar catalog data (spec §5.1–5.2).
 *
 * The catalog is a typed, read-only array that pages pass to
 * <ShopBrowser cars={cars} /> through props. Accounts and bookings live in the
 * SQLite database (src/lib/server/db.ts), which refers to cars by slug.
 * A luxury-only fleet. Prices are illustrative daily rates in tenge (KZT).
 */

/** Filterable car categories (FR-03). "All cars" is a UI option, not a category.
 * Luxury fleet: "Sports" replaces the spec's original "Compact". */
export const CAR_CATEGORIES = ['Electric', 'SUV', 'Sedan', 'Sports'] as const;
export type CarCategory = (typeof CAR_CATEGORIES)[number];

export type Transmission = 'Automatic' | 'Manual';
export type Fuel = 'Electric' | 'Petrol' | 'Hybrid' | 'Diesel';

export interface Car {
	/** URL-safe identifier, used in /cars/{slug}/ (FR-09) and as the React key. */
	readonly slug: string;
	readonly name: string;
	readonly category: CarCategory;
	readonly subtitle: string;
	/** Base daily price in tenge (whole number, ≥ 0). */
	readonly price: number;
	/** Image URL, relative to /public. */
	readonly exterior: string;
	readonly badge: string;
	readonly seats: number;
	readonly transmission: Transmission;
	readonly fuel: Fuel;
}

/** Shown until real photos are added to /public/cars/{slug}.jpg. */
const PLACEHOLDER_IMAGE = '/cars/placeholder.svg';

type CarInput = Omit<Car, 'exterior'>;

/** Luxury fleet in "Featured" order: FR-05 keeps this order when no sort is selected. */
const fleet: readonly CarInput[] = [
	{ slug: 'rolls-royce-cullinan', name: 'Rolls-Royce Cullinan', category: 'SUV', subtitle: 'The quietest way into the mountains', price: 890_000, badge: 'Flagship', seats: 5, transmission: 'Automatic', fuel: 'Petrol' },
	{ slug: 'porsche-911-turbo-s', name: 'Porsche 911 Turbo S', category: 'Sports', subtitle: '650 hp, all-wheel drive, everyday usable', price: 389_900, badge: 'Driver’s pick', seats: 4, transmission: 'Automatic', fuel: 'Petrol' },
	{ slug: 'mercedes-maybach-s-680', name: 'Mercedes-Maybach S 680', category: 'Sedan', subtitle: 'Rear-seat comfort for business days', price: 590_000, badge: 'Chauffeur ready', seats: 4, transmission: 'Automatic', fuel: 'Petrol' },
	{ slug: 'porsche-taycan-turbo', name: 'Porsche Taycan Turbo', category: 'Electric', subtitle: 'Electric sports saloon, 0–100 in 2.9 s', price: 299_900, badge: 'Electric', seats: 4, transmission: 'Automatic', fuel: 'Electric' },
	{ slug: 'lamborghini-urus', name: 'Lamborghini Urus', category: 'SUV', subtitle: 'Super SUV with room for luggage', price: 649_900, badge: 'Most requested', seats: 5, transmission: 'Automatic', fuel: 'Petrol' },
	{ slug: 'ferrari-roma', name: 'Ferrari Roma', category: 'Sports', subtitle: 'Front-engined grand tourer, 2+2', price: 690_000, badge: 'Grand tourer', seats: 4, transmission: 'Automatic', fuel: 'Petrol' },
	{ slug: 'bentley-flying-spur', name: 'Bentley Flying Spur', category: 'Sedan', subtitle: 'Hand-finished cabin, effortless pace', price: 519_900, badge: 'Handcrafted', seats: 5, transmission: 'Automatic', fuel: 'Petrol' },
	{ slug: 'mercedes-amg-g-63', name: 'Mercedes-AMG G 63', category: 'SUV', subtitle: 'Iconic shape, V8 power', price: 449_900, badge: 'Icon', seats: 5, transmission: 'Automatic', fuel: 'Petrol' },
	{ slug: 'bmw-i7', name: 'BMW i7 xDrive60', category: 'Electric', subtitle: 'Electric limousine with a theatre screen', price: 249_900, badge: 'New', seats: 5, transmission: 'Automatic', fuel: 'Electric' },
	{ slug: 'rolls-royce-ghost', name: 'Rolls-Royce Ghost', category: 'Sedan', subtitle: 'For weddings and occasions that matter', price: 790_000, badge: 'Occasions', seats: 5, transmission: 'Automatic', fuel: 'Petrol' },
	{ slug: 'mclaren-artura', name: 'McLaren Artura', category: 'Sports', subtitle: 'Plug-in hybrid supercar, two seats', price: 620_000, badge: 'Supercar', seats: 2, transmission: 'Automatic', fuel: 'Hybrid' },
	{ slug: 'mercedes-eqs-580', name: 'Mercedes-Benz EQS 580', category: 'Electric', subtitle: 'Long-range electric flagship', price: 229_900, badge: 'Long range', seats: 5, transmission: 'Automatic', fuel: 'Electric' },
];

export const cars: readonly Car[] = fleet.map((car) => ({ ...car, exterior: PLACEHOLDER_IMAGE }));

/** Finds a car by slug for the detail page /cars/{slug}/. */
export function getCarBySlug(slug: string): Car | undefined {
	return cars.find((car) => car.slug === slug);
}

/**
 * Formats a tenge amount with space-separated thousands: 48900 → "48 900 ₸".
 * Uses non-breaking spaces (U+00A0) so the price never wraps across lines.
 */
export function formatPrice(amount: number): string {
	const NBSP = '\u00a0';
	const digits = Math.round(amount).toString();
	const groups: string[] = [];
	for (let end = digits.length; end > 0; end -= 3) {
		groups.unshift(digits.slice(Math.max(0, end - 3), end));
	}
	return `${groups.join(NBSP)}${NBSP}₸`;
}
