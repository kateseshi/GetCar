import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { VehicleCard, carHref, createVehicleCard } from '@/components/createVehicleCard';
import { cars } from '@/data/cars';

import { priceText } from './price';

describe('createVehicleCard: Factory (spec §4.5)', () => {
	it('returns a component', () => {
		expect(typeof createVehicleCard()).toBe('function');
	});

	it('TC-09: renders one <article> card for every car', () => {
		const { container } = render(
			<ul>
				{cars.map((car) => (
					<li key={car.slug}>
						<VehicleCard car={car} trip="day" />
					</li>
				))}
			</ul>,
		);

		const articles = container.querySelectorAll('article');
		expect(articles).toHaveLength(cars.length);
		cars.forEach((car) => {
			expect(screen.getByRole('article', { name: car.name })).toBeInTheDocument();
		});
	});

	it('TC-12: the card links contain /cars/{slug}/', () => {
		const car = cars[1];
		render(<VehicleCard car={car} trip="day" />);

		const card = screen.getByRole('article', { name: car.name });
		const links = within(card).getAllByRole('link');
		expect(links.length).toBeGreaterThan(0);
		links.forEach((link) => expect(link).toHaveAttribute('href', `/cars/${car.slug}/`));
		expect(carHref(car.slug)).toBe(`/cars/${car.slug}/`);
	});

	it('shows the day or week price from the Strategy and the Decorator mileage line', () => {
		const car = cars[1]; // Porsche 911 Turbo S, 389 900 ₸
		const { rerender } = render(<VehicleCard car={car} trip="day" />);
		expect(screen.getByText(priceText(389_900))).toBeInTheDocument();
		expect(screen.getByText('per day')).toBeInTheDocument();
		expect(screen.getByText('100 km included daily')).toBeInTheDocument();

		rerender(<VehicleCard car={car} trip="week" />);
		expect(screen.getByText(priceText(350_900))).toBeInTheDocument();
		expect(screen.getByText('avg. per day · 7 days')).toBeInTheDocument();
	});

	it('describes the photo for screen readers', () => {
		const car = cars[0];
		render(<VehicleCard car={car} trip="day" />);
		expect(screen.getByRole('img')).toHaveAttribute('alt', `${car.name}, ${car.subtitle}`);
	});
});
