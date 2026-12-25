import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CarAvailability from '@/components/CarAvailability';
import { addMonths, isBooked, monthWeeks, nextFreeDay } from '@/lib/availability';

const TODAY = '2026-12-23';
const BOOKED = [
	{ start: '2026-12-21', end: '2026-12-26' },
	{ start: '2026-12-26', end: '2026-12-29' },
	{ start: '2027-01-04', end: '2027-01-11' },
];

describe('free and booked days', () => {
	it('counts the pickup day as booked and the return day as free', () => {
		const one = [{ start: '2026-12-24', end: '2026-12-26' }];
		expect(['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map((day) => isBooked(day, one))).toEqual([false, true, true, false]);
	});

	it('finds the next free day after back-to-back bookings', () => {
		expect(nextFreeDay(TODAY, BOOKED)).toBe('2026-12-29');
		expect(nextFreeDay('2026-12-30', BOOKED)).toBe('2026-12-30');
		expect(nextFreeDay(TODAY, [])).toBe(TODAY);
	});

	it('lays a month out in weeks that start on Monday', () => {
		const december = monthWeeks('2026-12');
		expect(december[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
		expect(december.at(-1)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null, null]);
		expect(december.every((week) => week.length === 7)).toBe(true);
		// A leap year, and a month that needs six weeks.
		expect(monthWeeks('2028-02').flat().filter(Boolean)).toHaveLength(29);
		expect(monthWeeks('2027-05')).toHaveLength(6);
		expect(() => monthWeeks('soon')).toThrow();
	});

	it('moves between months across the new year', () => {
		expect(addMonths('2026-12', 1)).toBe('2027-01');
		expect(addMonths('2027-01', -1)).toBe('2026-12');
	});
});

describe('CarAvailability', () => {
	const answer = vi.fn<typeof fetch>();
	const cell = (day: string) => document.querySelector(`time[datetime="${day}"]`);

	beforeEach(() => {
		vi.stubGlobal('fetch', answer);
		answer.mockImplementation(async () => Response.json({ today: TODAY, booked: BOOKED }));
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		answer.mockReset();
	});

	it('asks for this car and crosses out its booked days', async () => {
		render(<CarAvailability slug="porsche-911-turbo-s" />);
		expect(screen.getByRole('status')).toHaveTextContent('Checking the dates…');
		expect(await screen.findByText('Booked today. Free again from 29 Dec 2026.')).toBeInTheDocument();
		expect(answer.mock.calls[0][0]).toBe('/api/availability/porsche-911-turbo-s');

		expect(cell('2026-12-23')).toHaveTextContent('23 booked');
		expect(cell('2026-12-23')).toHaveAttribute('aria-current', 'date');
		expect(cell('2026-12-28')).toHaveTextContent('28 booked');
		expect(cell('2026-12-29')).toHaveTextContent(/^29$/);
		expect(cell('2027-01-04')).toHaveTextContent('4 booked');
		// Days that are over are simply past, booked or not.
		expect(cell('2026-12-22')).toHaveTextContent(/^22$/);
	});

	it('says when a free car is booked next, or that nothing is ahead', async () => {
		answer.mockImplementation(async () => Response.json({ today: '2026-12-30', booked: BOOKED.slice(2) }));
		const { unmount } = render(<CarAvailability slug="bmw-i7" />);
		expect(await screen.findByText('Free today. The next booking starts on 4 Jan 2027.')).toBeInTheDocument();
		unmount();

		answer.mockImplementation(async () => Response.json({ today: TODAY, booked: [] }));
		render(<CarAvailability slug="bmw-i7" />);
		expect(await screen.findByText('Free today, with no bookings ahead.')).toBeInTheDocument();
	});

	it('turns the months, from this one to the last that can be booked', async () => {
		const user = userEvent.setup();
		render(<CarAvailability slug="bmw-i7" />);
		const next = await screen.findByRole('button', { name: 'Next month' });
		const previous = screen.getByRole('button', { name: 'Previous month' });
		const months = () => screen.getAllByRole('table', { hidden: true }).map((table) => within(table).getByText(/20\d\d$/).textContent);

		expect(months()).toEqual(['December 2026', 'January 2027']);
		expect(previous).toBeDisabled();
		await user.click(next);
		expect(months()).toEqual(['January 2027', 'February 2027']);
		// 180 days after 23 December is 21 June.
		for (let i = 0; i < 12; i++) await user.click(next);
		expect(months()[0]).toBe('June 2027');
		expect(next).toBeDisabled();
		await user.click(previous);
		expect(months()[0]).toBe('May 2027');
	});

	it('says so when the dates cannot be loaded', async () => {
		answer.mockImplementation(async () => Response.json({}, { status: 500 }));
		render(<CarAvailability slug="bmw-i7" />);
		expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
		expect(screen.queryByRole('table')).not.toBeInTheDocument();
	});

	it('asks again when "Back" restores the page from memory', async () => {
		answer.mockImplementationOnce(async () => Response.json({ today: TODAY, booked: [] }));
		render(<CarAvailability slug="bmw-i7" />);
		await screen.findByText('Free today, with no bookings ahead.');
		window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
		expect(answer).toHaveBeenCalledTimes(1);
		window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
		expect(await screen.findByText('Booked today. Free again from 29 Dec 2026.')).toBeInTheDocument();
	});
});
