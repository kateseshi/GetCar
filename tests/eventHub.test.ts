import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_FILTER, GetCarEventHub, type FilterEvent } from '@/lib/eventHub';

const suvEvent: FilterEvent = { category: 'SUV', query: '', trip: 'day' };

describe('GetCarEventHub: Singleton (spec §4.1)', () => {
	it('TC-01: two shared() calls return the same instance', () => {
		expect(GetCarEventHub.shared()).toBe(GetCarEventHub.shared());
	});

	it('resetForTests() gives the next test a fresh instance', () => {
		const first = GetCarEventHub.shared();
		GetCarEventHub.resetForTests();
		expect(GetCarEventHub.shared()).not.toBe(first);
	});
});

describe('GetCarEventHub: Observer (spec §4.2)', () => {
	it('TC-02: a listener receives the event, and gets no more calls after unsubscribing', () => {
		const hub = GetCarEventHub.shared();
		const listener = vi.fn();

		const unsubscribe = hub.subscribe(listener);
		hub.publish(suvEvent);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(listener).toHaveBeenCalledWith(suvEvent);

		unsubscribe();
		hub.publish(DEFAULT_FILTER);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(hub.listenerCount).toBe(0);
	});

	it('sends each event to every subscriber', () => {
		const hub = GetCarEventHub.shared();
		const a = vi.fn();
		const b = vi.fn();
		hub.subscribe(a);
		hub.subscribe(b);

		hub.publish(suvEvent);

		expect(a).toHaveBeenCalledWith(suvEvent);
		expect(b).toHaveBeenCalledWith(suvEvent);
	});

	it('is safe when a listener unsubscribes during publish', () => {
		const hub = GetCarEventHub.shared();
		const later = vi.fn();
		const unsubscribeSelf = hub.subscribe(() => unsubscribeSelf());
		hub.subscribe(later);

		hub.publish(suvEvent);

		expect(later).toHaveBeenCalledTimes(1);
		expect(hub.listenerCount).toBe(1);
	});

	it('DEFAULT_FILTER is all cars, no search, 1 day, and cannot be changed', () => {
		expect(DEFAULT_FILTER).toEqual({ category: 'All', query: '', trip: 'day' });
		expect(Object.isFrozen(DEFAULT_FILTER)).toBe(true);
	});
});
