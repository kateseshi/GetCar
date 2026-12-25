/**
 * The map with the office on it: Leaflet, with map pictures from OpenStreetMap.
 * Browser only. components/OfficeMap.astro loads this when the map comes into view.
 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import { OFFICE, OFFICE_HOURS } from '@/data/office';

/** Street level: a few blocks around the office. */
const ZOOM = 16;

const PIN = `<svg viewBox="0 0 32 42" aria-hidden="true">
	<path d="M16 40.5C16 40.5 30 26 30 15.5a14 14 0 1 0-28 0C2 26 16 40.5 16 40.5Z" fill="var(--gold)" stroke="var(--void)" stroke-width="2"/>
	<circle cx="16" cy="15.5" r="5.5" fill="var(--void)"/>
</svg>`;
const TARGET = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
	<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>
</svg>`;

/** Draws the map. `onPictures` hears whether the map pictures arrive, because they come from another server. */
export function showOfficeMap(container: HTMLElement, onPictures: (arrived: boolean) => void = () => {}): L.Map {
	const office = L.latLng(OFFICE.latitude, OFFICE.longitude);
	const moves = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const map = L.map(container, {
		center: office,
		zoom: ZOOM,
		// On a phone, one finger scrolls the page past the map, and two fingers move the map.
		dragging: !window.matchMedia('(pointer: coarse)').matches,
		// The mouse wheel scrolls the page too, until someone clicks on the map.
		scrollWheelZoom: false,
		zoomAnimation: moves,
		fadeAnimation: moves,
		markerZoomAnimation: moves,
		inertia: moves,
	});
	map.on('focus', () => map.scrollWheelZoom.enable());
	map.on('blur', () => map.scrollWheelZoom.disable());
	map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');

	let arrived = false;
	L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
		maxZoom: 19,
		attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
	})
		.on('tileload', () => {
			arrived = true;
			onPictures(true);
		})
		// One missing picture is no problem; none at all is.
		.on('tileerror', () => !arrived && onPictures(false))
		.addTo(map);

	// A line for each part of the address. The city is clear from the map.
	const label = ['<strong>GetCar office</strong>', ...OFFICE.place.split(', '), OFFICE_HOURS].join('<br>');
	L.marker(office, {
		title: 'GetCar office',
		icon: L.divIcon({ className: 'office-pin', html: PIN, iconSize: [32, 42], iconAnchor: [16, 41], popupAnchor: [0, -36] }),
	})
		.addTo(map)
		// On a phone, a wider label would go under the buttons and push the office off the middle.
		.bindPopup(label, { maxWidth: Math.min(300, container.clientWidth - 130) })
		.openPopup();

	const back = new L.Control({ position: 'topleft' });
	back.onAdd = () => {
		const box = L.DomUtil.create('div', 'leaflet-bar');
		const button = L.DomUtil.create('button', '', box);
		button.type = 'button';
		button.title = 'Back to the office';
		button.setAttribute('aria-label', button.title);
		button.innerHTML = TARGET;
		L.DomEvent.disableClickPropagation(box);
		button.addEventListener('click', () => map.setView(office, ZOOM, moves ? {} : { animate: false }));
		return box;
	};
	back.addTo(map);
	return map;
}
