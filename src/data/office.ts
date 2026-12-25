/**
 * Where the office is and when it is open. Change it here, and the map, the
 * links and the texts on the site follow. The latitude and longitude place the
 * pin: right-click a spot in Google Maps to see both. This address is a whole
 * campus, so the pin is on its main building.
 */
export const OFFICE = {
	place: '71 Al-Farabi Avenue',
	city: 'Almaty',
	latitude: 43.2252,
	longitude: 76.9217,
	opens: '9:00',
	closes: '21:00',
};

const { place, city, latitude, longitude, opens, closes } = OFFICE;

export const OFFICE_ADDRESS = `${place}, ${city}`;
export const OFFICE_HOURS = `Every day, ${opens}–${closes}`;
/** The same hours inside a sentence. */
export const OFFICE_OPEN = `every day from ${opens} to ${closes}`;
/** The map on the Contact page. */
export const OFFICE_MAP = '/contact/#office';

/** The same spot in the map apps that people have on their phones. 2GIS wants the longitude first. */
export const OFFICE_LINKS = {
	'2GIS': `https://2gis.kz/almaty/geo/${longitude}%2C${latitude}?m=${longitude}%2C${latitude}%2F17`,
	'Google Maps': `https://www.google.com/maps/search/?api=1&query=${latitude}%2C${longitude}`,
};
