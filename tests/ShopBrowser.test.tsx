import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import ShopBrowser from '@/components/ShopBrowser';
import { cars } from '@/data/cars';

import { priceText } from './price';
import { DEFAULT_FILTER, GetCarEventHub } from '@/lib/eventHub';
import { syncUrl } from '@/lib/urlSync';

const renderCatalog = () => {
	const user = userEvent.setup();
	render(<ShopBrowser cars={cars} />);
	return { user, search: screen.getByRole('searchbox', { name: 'Search' }) };
};

/** Names of the cards on screen, in display order. */
const cardNames = () =>
	screen.queryAllByRole('article').map((card) => within(card).getByRole('heading').textContent);

/** Base daily prices of the cards on screen, in display order. */
const cardPrices = () => cardNames().map((name) => cars.find((car) => car.name === name)!.price);

const count = () => screen.getByText(/^\d+ cars?$/).textContent;

const openLink = (link: string) => window.history.replaceState(null, '', link);
const address = () => window.location.href.slice(window.location.origin.length);

describe('ShopBrowser: search and filters', () => {
	it('shows all 12 cars in Featured order at first', () => {
		renderCatalog();
		expect(cardNames()).toEqual(cars.map((car) => car.name));
		expect(count()).toBe('12 cars');
	});

	it('TC-03: "cullinan" and "CULLINAN" give the same results', async () => {
		const { user, search } = renderCatalog();

		await user.type(search, 'cullinan');
		const lower = cardNames();

		await user.clear(search);
		await user.type(search, 'CULLINAN');
		const upper = cardNames();

		expect(lower).toEqual(['Rolls-Royce Cullinan']);
		expect(upper).toEqual(lower);
		expect(count()).toBe('1 car');
	});

	it('TC-04: the SUV category shows only SUVs', async () => {
		const { user } = renderCatalog();

		await user.click(screen.getByRole('radio', { name: 'SUV' }));

		const shown = cardNames();
		expect(shown).toHaveLength(3);
		shown.forEach((name) => expect(cars.find((car) => car.name === name)?.category).toBe('SUV'));
		expect(screen.getByRole('radio', { name: 'SUV' })).toHaveAttribute('aria-checked', 'true');
	});

	it('TC-05: sorting puts prices in ascending, then descending order', async () => {
		const { user } = renderCatalog();
		const sortBy = screen.getByRole('combobox', { name: 'Sort by' });

		await user.click(sortBy);
		await user.click(await screen.findByRole('option', { name: 'Price: low to high' }));
		const asc = cardPrices();
		expect(asc).toEqual([...asc].sort((a, b) => a - b));

		await user.click(sortBy);
		await user.click(await screen.findByRole('option', { name: 'Price: high to low' }));
		const desc = cardPrices();
		expect(desc).toEqual([...asc].reverse());
	});

	it('switches every card to the 7-day rate', async () => {
		const { user } = renderCatalog();

		await user.click(screen.getByRole('radio', { name: '7 days' }));

		expect(screen.getAllByText('avg. per day · 7 days')).toHaveLength(cars.length);
		expect(screen.getByText(priceText(801_000))).toBeInTheDocument(); // Cullinan 890 000 → 801 000
	});

	it('TC-10: no matches shows "No cars found", and Clear filters resets the search and category', async () => {
		const { user, search } = renderCatalog();

		await user.click(screen.getByRole('radio', { name: 'Electric' }));
		await user.type(search, 'zzz');

		expect(screen.getByRole('heading', { name: 'No cars found' })).toBeInTheDocument();
		expect(screen.queryAllByRole('article')).toHaveLength(0);
		expect(count()).toBe('0 cars');

		await user.click(screen.getByRole('button', { name: 'Clear filters' }));

		expect(search).toHaveValue('');
		expect(screen.getByRole('radio', { name: 'All cars' })).toHaveAttribute('aria-checked', 'true');
		expect(screen.queryAllByRole('article')).toHaveLength(cars.length);
	});

	it('TC-11: booking is per car; the catalog explains how to book', () => {
		renderCatalog();
		expect(screen.queryByRole('button', { name: /reserve online/i })).not.toBeInTheDocument();
		expect(screen.getByText('Open a car to book it. You can pay online or at pickup.')).toBeInTheDocument();
	});
});

describe('ShopBrowser: Observer wiring', () => {
	it('one published event reaches both listeners: the catalog and the address', async () => {
		openLink('/cars/?from=ad#top');
		const hub = GetCarEventHub.shared();
		syncUrl(hub); // added by the /cars/ page; the catalog adds its own listener
		const { user, search } = renderCatalog();
		expect(hub.listenerCount).toBe(2);

		act(() => hub.publish({ category: 'Sports', query: '', trip: 'day' }));

		expect(cardNames()).toEqual(['Porsche 911 Turbo S', 'Ferrari Roma', 'McLaren Artura']);
		expect(address()).toBe('/cars/?from=ad&category=Sports#top'); // the rest of the link stays

		// When the browser refuses to change the address, the catalog still works.
		const refuse = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {
			throw new DOMException('Too many calls', 'SecurityError');
		});
		await user.type(search, 'roma');
		expect(refuse).toHaveBeenCalled();
		expect(cardNames()).toEqual(['Ferrari Roma']);
		refuse.mockRestore();
	});

	it('both listeners stop when they unsubscribe', () => {
		const hub = GetCarEventHub.shared();
		const stopUrl = syncUrl(hub);
		const { unmount } = render(<ShopBrowser cars={cars} />);
		expect(hub.listenerCount).toBe(2);

		unmount();
		expect(hub.listenerCount).toBe(1);
		stopUrl();
		expect(hub.listenerCount).toBe(0);

		const publish = vi.spyOn(hub, 'publish');
		window.dispatchEvent(new PopStateEvent('popstate'));
		expect(publish).not.toHaveBeenCalled();
	});

	it('keeps the filters in the link: open it, change them by hand, refresh, go back', async () => {
		openLink('/cars/?category=SUV&trip=week&q=g%2063');
		syncUrl(GetCarEventHub.shared());
		const { user, search } = renderCatalog();
		expect(cardNames()).toEqual(['Mercedes-AMG G 63']);
		expect(screen.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true');
		expect(search).toHaveValue('g 63');

		await user.clear(search);
		await user.click(screen.getByRole('radio', { name: 'Sedan' }));
		await user.type(search, ' rolls ');
		expect(address()).toBe('/cars/?category=Sedan&trip=week&q=rolls');

		cleanup(); // a refresh: the page starts again from its address
		renderCatalog();
		expect(cardNames()).toEqual(['Rolls-Royce Ghost']);
		expect(screen.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true');

		openLink('/cars/?category=SUV'); // Back after "Back to top": same page, older address
		act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
		expect(cardNames()).toEqual(cars.filter((car) => car.category === 'SUV').map((car) => car.name));

		act(() => GetCarEventHub.shared().publish(DEFAULT_FILTER));
		expect(address()).toBe('/cars/');
	});

	it('ignores unknown values in the link', () => {
		for (const link of ['/cars/?category=Compact&trip=month', '/cars/?trip=toString']) {
			openLink(link);
			renderCatalog();
			expect(cardNames()).toHaveLength(cars.length);
			expect(screen.getByText(priceText(890_000))).toBeInTheDocument(); // Cullinan at the 1-day rate
			cleanup();
		}
	});
});
