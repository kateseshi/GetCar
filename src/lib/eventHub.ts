/**
 * GetCarEventHub — Singleton (spec §4.1) + Observer (spec §4.2).
 *
 * Singleton: one hub per loaded module, reached through GetCarEventHub.shared().
 * Observer: catalog controls publish a FilterEvent; every subscriber receives it.
 * There are two: ShopBrowser re-renders the cards, urlSync updates the address.
 * subscribe() returns an unsubscribe function, so React can clean up with
 * `useEffect(() => hub.subscribe(setState), [])`.
 */
import type { CarCategory } from '@/data/cars';
import type { Trip } from '@/lib/rateStrategies';

/** "All" means no category filter ("All cars" in the UI). */
export type CategoryFilter = CarCategory | 'All';

export interface FilterEvent {
	readonly category: CategoryFilter;
	readonly query: string;
	readonly trip: Trip;
}

export type FilterListener = (event: FilterEvent) => void;

/** Catalog state before the visitor touches any control. */
export const DEFAULT_FILTER: FilterEvent = Object.freeze({
	category: 'All',
	query: '',
	trip: 'day',
});

export class GetCarEventHub {
	private static instance: GetCarEventHub | undefined;

	private readonly listeners = new Set<FilterListener>();

	/** Private: use GetCarEventHub.shared(). */
	private constructor() {}

	/** Returns the single hub instance, creating it on first use. */
	static shared(): GetCarEventHub {
		if (!GetCarEventHub.instance) {
			GetCarEventHub.instance = new GetCarEventHub();
		}
		return GetCarEventHub.instance;
	}

	/** Registers a listener. Call the returned function to unsubscribe. */
	subscribe(listener: FilterListener): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	/** Sends the event to every current listener, synchronously. */
	publish(event: FilterEvent): void {
		// Copy first, so a listener that unsubscribes during publish is safe.
		[...this.listeners].forEach((listener) => listener(event));
	}

	/** Number of active listeners (used by tests to check unsubscribe). */
	get listenerCount(): number {
		return this.listeners.size;
	}

	/**
	 * Drops the shared instance so each test starts clean.
	 * Addresses the spec's noted drawback: shared state hurts test isolation.
	 */
	static resetForTests(): void {
		GetCarEventHub.instance = undefined;
	}
}
