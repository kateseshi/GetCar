import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import ShopBrowser from '@/components/ShopBrowser';
import { cars } from '@/data/cars';

import { priceText } from './price';
import { GetCarEventHub } from '@/lib/eventHub';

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

	it('TC-11: Reserve online is disabled and explains why', () => {
		renderCatalog();
		const reserve = screen.getByRole('button', { name: 'Reserve online' });
		expect(reserve).toBeDisabled();
		expect(reserve).toHaveAccessibleDescription('Online booking and payment are not available yet.');
	});
});

describe('ShopBrowser: Observer wiring', () => {
	it('updates when any publisher sends a filter event through the shared hub', () => {
		renderCatalog();

		act(() => GetCarEventHub.shared().publish({ category: 'Sports', query: '', trip: 'day' }));

		expect(cardNames()).toEqual(['Porsche 911 Turbo S', 'Ferrari Roma', 'McLaren Artura']);
	});

	it('unsubscribes from the hub when it unmounts', () => {
		const { unmount } = render(<ShopBrowser cars={cars} />);
		expect(GetCarEventHub.shared().listenerCount).toBe(1);
		unmount();
		expect(GetCarEventHub.shared().listenerCount).toBe(0);
	});

	it('opens pre-filtered from the URL, e.g. /cars/?category=SUV&trip=week&q=g 63', () => {
		window.history.replaceState(null, '', '/cars/?category=SUV&trip=week&q=g%2063');
		renderCatalog();

		expect(cardNames()).toEqual(['Mercedes-AMG G 63']);
		expect(screen.getByRole('radio', { name: '7 days' })).toHaveAttribute('aria-checked', 'true');
		expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('g 63');
	});

	it('ignores unknown URL values', () => {
		window.history.replaceState(null, '', '/cars/?category=Compact&trip=month');
		renderCatalog();
		expect(cardNames()).toHaveLength(cars.length);
	});
});
