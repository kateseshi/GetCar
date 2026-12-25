/**
 * Site images. Server-side only (uses node:fs): call from .astro files, never
 * from React islands. Runs while the site builds, and per request on
 * /book/{slug}/, where the slug is always one from the catalog. Each image has a fixed path under /public; until the
 * file exists the page falls back (to a placeholder or a drawn background),
 * so generated photos can be dropped in later without code changes.
 * Prompts for every file are in docs/image-prompts.md.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { Car } from '@/data/cars';

/**
 * The project's public/ folder. Resolved from the working directory, not from
 * import.meta.url: after `astro build` this module runs from a bundled chunk in
 * another folder, so a path relative to the file would miss every image.
 */
const publicDir = join(process.cwd(), 'public');

/** Returns the URL if /public holds the file, otherwise undefined. */
export function imageIfExists(url: string): string | undefined {
	// eslint-disable-next-line security/detect-non-literal-fs-filename -- paths come from constants in this file and catalog slugs, never from a request
	return existsSync(join(publicDir, url)) ? url : undefined;
}

export const SITE_IMAGES = {
	hero: '/images/hero.jpg',
	/** Transparent PNG of several cars side by side, shown on the hero stage. */
	heroLineup: '/images/hero-lineup.webp',
	/** Reuses a fleet photo (not one of the featured cars shown above it). */
	included: '/cars/mercedes-amg-g-63.jpg',
	mountains: '/images/mountains.jpg',
	/** Picture for link previews (1200 × 630 is the size the apps expect). Car pages use the car's own photo. */
	preview: {
		src: '/images/preview.jpg',
		width: 1200,
		height: 630,
		alt: 'GetCar: five luxury cars side by side in a dark showroom, under the words “Almaty’s finest cars”',
	},
	why: '/images/why.jpg',
	category: {
		Electric: '/images/categories/electric.webp',
		SUV: '/images/categories/suv.webp',
		Sedan: '/images/categories/sedan.webp',
		Sports: '/images/categories/sports.webp',
	},
} as const;

/** Uses /cars/{slug}.jpg when it exists, else the car's current image. */
export function withPhoto(car: Car): Car {
	const photo = imageIfExists(`/cars/${car.slug}.jpg`);
	return photo ? { ...car, exterior: photo } : car;
}
