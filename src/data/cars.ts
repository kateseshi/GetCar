/**
 * GetCar catalog data (spec §5.1–5.2).
 *
 * There is no database in this version: the catalog is a typed, read-only
 * array that pages pass to <ShopBrowser cars={cars} /> through props.
 * Prices are illustrative daily rates in Kazakhstani tenge (KZT).
 */

/** Filterable car categories (FR-03). "All cars" is a UI option, not a category. */
export const CAR_CATEGORIES = ['Electric', 'SUV', 'Sedan', 'Compact'] as const;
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

/** Catalog in "Featured" order: FR-05 keeps this order when no sort is selected. */
export const cars: readonly Car[] = [
	{
		slug: 'polestar-2',
		name: 'Polestar 2',
		category: 'Electric',
		subtitle: 'Long Range Dual Motor',
		price: 48_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'Featured',
		seats: 5,
		transmission: 'Automatic',
		fuel: 'Electric',
	},
	{
		slug: 'toyota-yaris-cross',
		name: 'Toyota Yaris Cross',
		category: 'Compact',
		subtitle: 'Hybrid crossover for the city',
		price: 24_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'Best value',
		seats: 5,
		transmission: 'Automatic',
		fuel: 'Hybrid',
	},
	{
		slug: 'range-rover-velar',
		name: 'Range Rover Velar',
		category: 'SUV',
		subtitle: 'Luxury SUV for mountain roads',
		price: 89_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'Premium',
		seats: 5,
		transmission: 'Automatic',
		fuel: 'Diesel',
	},
	{
		slug: 'hyundai-ioniq-5',
		name: 'Hyundai Ioniq 5',
		category: 'Electric',
		subtitle: 'Fast-charging electric crossover',
		price: 42_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'New',
		seats: 5,
		transmission: 'Automatic',
		fuel: 'Electric',
	},
	{
		slug: 'toyota-camry',
		name: 'Toyota Camry',
		category: 'Sedan',
		subtitle: 'Comfortable business sedan',
		price: 32_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'Popular',
		seats: 5,
		transmission: 'Automatic',
		fuel: 'Petrol',
	},
	{
		slug: 'toyota-land-cruiser-prado',
		name: 'Toyota Land Cruiser Prado',
		category: 'SUV',
		subtitle: 'Seven seats, ready for Kok-Zhailau',
		price: 64_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'Family',
		seats: 7,
		transmission: 'Automatic',
		fuel: 'Petrol',
	},
	{
		slug: 'kia-k5',
		name: 'Kia K5',
		category: 'Sedan',
		subtitle: 'Sporty mid-size sedan',
		price: 29_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'Popular',
		seats: 5,
		transmission: 'Automatic',
		fuel: 'Petrol',
	},
	{
		slug: 'hyundai-tucson',
		name: 'Hyundai Tucson',
		category: 'SUV',
		subtitle: 'All-wheel-drive family SUV',
		price: 36_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'All-wheel drive',
		seats: 5,
		transmission: 'Automatic',
		fuel: 'Petrol',
	},
	{
		slug: 'mercedes-benz-e-class',
		name: 'Mercedes-Benz E-Class',
		category: 'Sedan',
		subtitle: 'Executive sedan for business trips',
		price: 69_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'Premium',
		seats: 5,
		transmission: 'Automatic',
		fuel: 'Petrol',
	},
	{
		slug: 'kia-rio',
		name: 'Kia Rio',
		category: 'Compact',
		subtitle: 'Easy to park, easy on fuel',
		price: 17_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'Budget',
		seats: 5,
		transmission: 'Automatic',
		fuel: 'Petrol',
	},
	{
		slug: 'chevrolet-cobalt',
		name: 'Chevrolet Cobalt',
		category: 'Compact',
		subtitle: 'Simple manual sedan for everyday trips',
		price: 14_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'Lowest price',
		seats: 5,
		transmission: 'Manual',
		fuel: 'Petrol',
	},
	{
		slug: 'byd-seal',
		name: 'BYD Seal',
		category: 'Electric',
		subtitle: 'Electric sport sedan',
		price: 45_900,
		exterior: PLACEHOLDER_IMAGE,
		badge: 'New',
		seats: 5,
		transmission: 'Automatic',
		fuel: 'Electric',
	},
];

/** Finds a car by slug for the detail page /cars/{slug}/. */
export function getCarBySlug(slug: string): Car | undefined {
	return cars.find((car) => car.slug === slug);
}

/**
 * Formats a tenge amount with space-separated thousands: 48900 → "48 900 ₸".
 * Uses non-breaking spaces (U+00A0) so the price never wraps across lines.
 */
export function formatPrice(amount: number): string {
	const grouped = Math.round(amount)
		.toString()
		.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
	return `${grouped} ₸`;
}
