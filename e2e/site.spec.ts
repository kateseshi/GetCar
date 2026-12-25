import { expect, test, type Page, type Request } from '@playwright/test';

import { cars } from '../src/data/cars';
import { OFFICE_HOURS, OFFICE_LINKS } from '../src/data/office';
import { expectAccessible, expectFitsWidth } from './a11y';
import { SITE, expectNotInSearch, expectPreview } from './preview';

/** Fails the test on any console error or uncaught exception in the page. */
function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
	page.on('pageerror', (error) => errors.push(error.message));
	return errors;
}

// The map pictures come from OpenStreetMap, whose rules don't allow automatic loading: the tests bring their own.
const MAP_PICTURES = 'https://tile.openstreetmap.org/**';
const greyDot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGO4AgAA2ADXoOIUiQAAAABJRU5ErkJggg==', 'base64');
test.beforeEach(({ page }) => page.route(MAP_PICTURES, (route) => route.fulfill({ contentType: 'image/png', body: greyDot })));

const shot = (name: string, projectName: string) => `reports/screenshots/${projectName}-${name}.jpg`;

test('home page: hero, photos and no horizontal scroll', async ({ page }, info) => {
	const errors = watchErrors(page);
	await page.goto('/');

	await expect(page.getByRole('heading', { level: 1 })).toContainText('Almaty’s finest cars');
	await expect(page.getByRole('img', { name: /lined up in a lit showroom/ })).toBeVisible();
	await expectFitsWidth(page);

	// The hero intro plays once (about 4 s); photograph the finished scene.
	await page.waitForFunction(() => document.documentElement.classList.contains('hero-intro'));
	await page.waitForTimeout(4300);
	const opacity = await page.locator('.hero form[role=search]').evaluate((form) => getComputedStyle(form.parentElement!).opacity);
	expect(opacity).toBe('1');

	await page.screenshot({ path: shot('home', info.project.name), quality: 80 });
	await expectAccessible(page);
	await expectPreview(page);
	expect(errors).toEqual([]);
});

test('hero skips the intro for visitors who prefer reduced motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/');
	// Everything is in its final place at once: nothing hidden, nothing moving.
	const state = await page.evaluate(() => ({
		classes: document.documentElement.className,
		hidden: [...document.querySelectorAll('[data-intro=header], .hero .intro-item, .hero .search-wrap, .hero .car-intro, .hero .car-sharp')].filter(
			(el) => getComputedStyle(el).opacity !== '1' && getComputedStyle(el).display !== 'none',
		).length,
		running: document.getAnimations().length,
	}));
	expect(state.classes).not.toContain('hero-pending');
	expect(state.classes).not.toContain('hero-intro');
	expect(state.hidden).toBe(0);
	expect(state.running).toBe(0);
});

test('search bar opens the catalog pre-filtered', async ({ page }) => {
	await page.goto('/');
	const search = page.getByRole('search', { name: 'Find a car' });
	await search.getByLabel('Body type').selectOption('SUV');
	await search.getByLabel('Rental length').selectOption('week');
	await search.getByRole('button', { name: 'Search cars' }).click();

	await expect(page).toHaveURL(/\/cars\/\?.*category=SUV.*trip=week/);
	await expect(page.getByRole('article')).toHaveCount(3);
	await expect(page.getByText('avg. per day · 7 days').first()).toBeVisible();
});

test('catalog: filter, search, empty state and Clear filters', async ({ page }, info) => {
	const errors = watchErrors(page);
	await page.goto('/cars/');
	await expect(page.getByRole('article')).toHaveCount(12);
	await page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0);

	const sports = page.getByRole('radio', { name: 'Sports' });
	await sports.click();
	await expect(page.getByRole('article')).toHaveCount(3);

	// The filter stays in the link: after a refresh, and after opening a car and going back.
	await expect(page).toHaveURL(/\/cars\/\?category=Sports$/);
	await page.reload();
	await expect(page.getByRole('article')).toHaveCount(3);
	await page.getByRole('link', { name: /Explore this car.*Ferrari Roma/ }).click();
	await expect(page).toHaveURL(/\/cars\/ferrari-roma\/$/);
	await page.goBack();
	await expect(page.getByRole('article')).toHaveCount(3);
	await expect(sports).toBeChecked();

	await page.getByRole('searchbox', { name: 'Search' }).fill('zzz');
	await expect(page.getByRole('heading', { name: 'No cars found' })).toBeVisible();
	await page.getByRole('button', { name: 'Clear filters' }).click();
	await expect(page.getByRole('article')).toHaveCount(12);
	await expect(page).toHaveURL(/\/cars\/$/);

	await expect(page.getByText('Open a car to book it. You can pay online or at pickup.')).toBeVisible();
	// Photograph the filters with the first cars, once the photos in view have loaded.
	await page.getByRole('searchbox', { name: 'Search' }).evaluate((input) => input.scrollIntoView({ block: 'start', behavior: 'instant' }));
	await page.waitForFunction(() =>
		[...document.querySelectorAll<HTMLImageElement>('article img')].every((img) => img.getBoundingClientRect().top > innerHeight || (img.complete && img.naturalWidth > 0)),
	);
	await page.screenshot({ path: shot('catalog', info.project.name), quality: 80 });
	await expectAccessible(page);
	await expectPreview(page);
	expect(errors).toEqual([]);
});

test('every catalog card opens its own car page with a loaded photo', async ({ page }) => {
	await page.goto('/cars/');
	const hrefs = await page
		.getByRole('link', { name: /Explore this car/ })
		.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
	expect(hrefs).toHaveLength(12);

	for (const href of hrefs) {
		const response = await page.goto(href!);
		expect(response?.status()).toBe(200);
		const photo = page.locator('main img').first();
		await expect(photo).toBeVisible();
		// The real photo, not the "coming soon" placeholder.
		await expect(photo).toHaveAttribute('src', /^\/cars\/[a-z0-9-]+\.jpg$/);
		expect(await photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
		// A shared link shows this car, not the general picture.
		await expectPreview(page, (await photo.getAttribute('src'))!);
	}
	// All car pages share one template, so one scan covers them, once the calendar has its dates.
	await expect(page.getByText(/^(Free|Booked) today/)).toBeVisible();
	await expectAccessible(page);
});

test('contact page: the office on a map that moves, zooms and finds its way back', async ({ page }) => {
	const errors = watchErrors(page);
	const asked: Request[] = [];
	page.on('request', (request) => request.url().includes('tile.openstreetmap.org') && asked.push(request));

	// The way a visitor gets there.
	await page.goto('/faq/');
	await page.getByText('Where do I pick up the car?').click();
	await page.getByRole('link', { name: 'See it on the map' }).click();
	await expect(page).toHaveURL(/\/contact\/#office$/);
	// It opens at the map at once. Safari can drop a smooth scroll while the page is still loading.
	await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contact');
	await expectPreview(page);

	const map = page.getByRole('region', { name: /^Map with the GetCar office/ });
	const pin = map.getByRole('button', { name: 'GetCar office' });
	await expect(pin).toBeInViewport();
	await expect(map.getByText(OFFICE_HOURS)).toBeVisible();
	await expect(page.locator('[data-map-note]')).toBeHidden();
	await expect(map.getByRole('link', { name: 'OpenStreetMap' })).toBeVisible();
	await expectFitsWidth(page);
	await expect(map.locator('.leaflet-popup')).toHaveCSS('opacity', '1'); // it has faded in
	await expectAccessible(page);

	// The label fits on the map. A wider one would push the office off the middle.
	const middle = async (part: typeof pin) => {
		const box = (await part.boundingBox())!;
		return box.x + box.width / 2;
	};
	expect(Math.abs((await middle(pin)) - (await middle(map)))).toBeLessThan(2);

	// Zoom with the button, move with the arrow keys, then go back.
	const pinX = async () => Math.round((await pin.boundingBox())!.x);
	const start = await pinX();
	await map.getByRole('button', { name: 'Zoom in' }).click();
	await expect.poll(() => asked.at(-1)!.url()).toContain('.org/17/');
	await expect(map.locator('.leaflet-zoom-anim')).toHaveCount(0); // it has stopped moving
	await map.focus();
	await page.keyboard.press('ArrowRight');
	await expect.poll(pinX).toBeLessThan(start - 50);
	await map.getByRole('button', { name: 'Back to the office' }).click();
	await expect.poll(pinX).toBe(start);

	// OpenStreetMap asks to be told which site loads its pictures.
	const from = await Promise.all(asked.map(async (request) => (await request.allHeaders()).referer));
	expect(new Set(from)).toEqual(new Set([`${new URL(page.url()).origin}/`]));
	for (const [app, href] of Object.entries(OFFICE_LINKS)) {
		await expect(page.getByRole('link', { name: `Open in ${app}` })).toHaveAttribute('href', href);
	}
	expect(errors).toEqual([]);

	// If the map can't load, the page says so, and the links still lead to the office.
	await page.route(MAP_PICTURES, (route) => route.abort());
	await page.reload();
	await expect(page.getByText('The map can’t be loaded right now.')).toBeVisible();
});

test('content pages and the 404 page load', async ({ page }) => {
	for (const [path, heading] of [
		['/about/', /About/],
		['/faq/', 'Questions'],
		['/privacy/', 'Privacy'],
	] as const) {
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
		await expectAccessible(page);
		await expectPreview(page);
	}
	const missing = await page.goto('/no-such-page/');
	expect(missing?.status()).toBe(404);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
	await expectNotInSearch(page);
	expect((await page.goto('/book/no-such-car/'))?.status()).toBe(404);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');

	// Search engines: robots.txt leads to the sitemap, which lists the public pages and nothing else.
	const linksIn = async (address: string, pattern: RegExp) => {
		expect(address.startsWith(`${SITE}/`)).toBe(true);
		const response = await page.request.get(address.slice(SITE.length));
		expect(response.status()).toBe(200);
		return [...(await response.text()).matchAll(pattern)].map((match) => match[1]);
	};
	const [index] = await linksIn(`${SITE}/robots.txt`, /^Sitemap: (.+)$/gm);
	const [sitemap] = await linksIn(index, /<loc>(.+?)<\/loc>/g);
	const publicPages = ['/', '/about/', '/cars/', '/contact/', '/faq/', '/privacy/', ...cars.map((car) => `/cars/${car.slug}/`)];
	expect((await linksIn(sitemap, /<loc>(.+?)<\/loc>/g)).sort()).toEqual(publicPages.map((path) => SITE + path).sort());
});
