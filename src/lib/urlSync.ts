/**
 * urlSync — the second listener on GetCarEventHub (Observer, spec §4.2).
 *
 * ShopBrowser re-renders the cards on every FilterEvent; this listener writes the
 * same event into the address, so a filtered list survives a refresh, the Back
 * button and being shared:  /cars/?category=SUV&trip=week&q=cullinan
 *
 * The two never call each other. The /cars/ page and the catalog are separate
 * scripts that meet only at the one shared hub (Singleton, spec §4.1).
 */
import { isCategoryFilter } from '@/lib/catalog';
import { DEFAULT_FILTER, type FilterEvent, type GetCarEventHub } from '@/lib/eventHub';
import { isTrip } from '@/lib/rateStrategies';

/** Search text as it is kept in a link: no outer spaces, at most 100 characters. */
const linkText = (query: string): string => query.trim().slice(0, 100);

/** Reads the filters from the part of an address after "?". Unknown values are ignored. */
export function readFilter(search: string): Partial<FilterEvent> {
	const params = new URLSearchParams(search);
	const category = params.get('category') ?? '';
	const trip = params.get('trip') ?? '';
	const query = linkText(params.get('q') ?? '');
	return {
		...(isCategoryFilter(category) && { category }),
		...(isTrip(trip) && { trip }),
		...(query && { query }),
	};
}

/** Returns the address with these filters in it. Default values are left out, other parts stay. */
export function withFilter(address: string, filter: FilterEvent): string {
	const url = new URL(address);
	for (const [name, value, usual] of [
		['category', filter.category, DEFAULT_FILTER.category],
		['trip', filter.trip, DEFAULT_FILTER.trip],
		['q', linkText(filter.query), DEFAULT_FILTER.query],
	]) {
		url.searchParams.delete(name);
		if (value !== usual) url.searchParams.append(name, value);
	}
	return url.href;
}

function writeAddress(filter: FilterEvent): void {
	const address = withFilter(window.location.href, filter);
	if (address === window.location.href) return;
	try {
		// Replace, not push: Back should leave the catalog, not undo the search letter by letter.
		window.history.replaceState(window.history.state, '', address);
	} catch {
		// Browsers refuse when the address changes too often (Safari: 100 times in 10 s, e.g. a
		// key held down). The catalog has to keep working; the next change writes the address again.
	}
}

/** Keeps the address in step with the hub. Returns a function that stops it. */
export function syncUrl(hub: GetCarEventHub): () => void {
	const unsubscribe = hub.subscribe(writeAddress);

	// After "Back to top" (#top), Back returns to the same page with an older filter: follow it.
	const followAddress = () => hub.publish({ ...DEFAULT_FILTER, ...readFilter(window.location.search) });
	window.addEventListener('popstate', followAddress);

	return () => {
		unsubscribe();
		window.removeEventListener('popstate', followAddress);
	};
}
