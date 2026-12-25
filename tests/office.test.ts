import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OFFICE, OFFICE_HOURS, OFFICE_LINKS } from '@/data/office';
import { showOfficeMap } from '@/lib/officeMap';

describe('the office', () => {
	const { latitude, longitude } = OFFICE;

	it('is in Almaty, so the two numbers are not swapped', () => {
		expect(latitude).toBeGreaterThan(43);
		expect(latitude).toBeLessThan(43.5);
		expect(longitude).toBeGreaterThan(76.6);
		expect(longitude).toBeLessThan(77.2);
	});

	it('opens in both map apps, each with the numbers in its own order', () => {
		expect(decodeURIComponent(OFFICE_LINKS['2GIS'])).toBe(`https://2gis.kz/almaty/geo/${longitude},${latitude}?m=${longitude},${latitude}/17`);
		expect(new URL(OFFICE_LINKS['Google Maps']).searchParams.get('query')).toBe(`${latitude},${longitude}`);
	});
});

describe('the map', () => {
	let container: HTMLElement;
	/** The visitor's device: which of these questions it answers with yes. */
	const device = (...yes: string[]) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: yes.includes(query) }));

	beforeEach(() => {
		device();
		container = document.body.appendChild(document.createElement('div'));
		// jsdom has no layout, so the map needs a size.
		Object.defineProperties(container, { clientWidth: { value: 600 }, clientHeight: { value: 400 } });
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		container.remove();
	});

	it('shows the pin with the address and opening hours, and credits OpenStreetMap', () => {
		showOfficeMap(container);
		expect(container.querySelector('.office-pin')).toHaveAttribute('title', 'GetCar office');
		// Each part of the address has a line of its own.
		const lines = container.querySelector('.leaflet-popup-content')!.innerHTML.split('<br>');
		expect(lines).toEqual(['<strong>GetCar office</strong>', ...OFFICE.place.split(', '), OFFICE_HOURS]);
		expect(container.querySelector('.leaflet-control-attribution')).toHaveTextContent('© OpenStreetMap contributors');
	});

	it('reports when no map picture arrives, but not when only one is missing', () => {
		const heard: boolean[] = [];
		showOfficeMap(container, (arrived) => heard.push(arrived));
		const [first, second, third] = container.querySelectorAll('img.leaflet-tile');
		first.dispatchEvent(new Event('error'));
		expect(heard).toEqual([false]);
		second.dispatchEvent(new Event('load'));
		third.dispatchEvent(new Event('error'));
		expect(heard).toEqual([false, true]);
	});

	it('leaves the mouse wheel to the page until someone clicks on the map', () => {
		const map = showOfficeMap(container);
		expect(map.scrollWheelZoom.enabled()).toBe(false);
		container.dispatchEvent(new Event('focus'));
		expect(map.scrollWheelZoom.enabled()).toBe(true);
		container.dispatchEvent(new Event('blur'));
		expect(map.scrollWheelZoom.enabled()).toBe(false);
	});

	it('leaves one finger to the page on a touch screen, and two fingers move the map', () => {
		expect(showOfficeMap(container).dragging.enabled()).toBe(true);
		container.replaceWith((container = container.cloneNode() as HTMLElement));
		device('(pointer: coarse)');
		expect(showOfficeMap(container).dragging.enabled()).toBe(false);
	});

	it('does not animate for visitors who prefer reduced motion', () => {
		device('(prefers-reduced-motion: reduce)');
		expect(showOfficeMap(container).options).toMatchObject({ zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false, inertia: false });
	});

	it('goes back to the office at the press of a button, at once for visitors who prefer reduced motion', () => {
		device('(prefers-reduced-motion: reduce)');
		const map = showOfficeMap(container);
		// From the edge of the city, and from the next street.
		for (const [away, zoom] of [[0.06, 12], [0.002, 16]]) {
			map.setView([OFFICE.latitude + away, OFFICE.longitude + away], zoom, { animate: false });
			container.querySelector<HTMLButtonElement>('button[aria-label="Back to the office"]')!.click();
			expect(map.getZoom()).toBe(16);
			expect(map.getCenter().lat).toBeCloseTo(OFFICE.latitude, 4);
			expect(map.getCenter().lng).toBeCloseTo(OFFICE.longitude, 4);
		}
	});
});
