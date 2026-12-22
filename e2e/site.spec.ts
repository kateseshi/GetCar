import { expect, test, type Page } from '@playwright/test';

import { expectAccessible } from './a11y';

/** Fails the test on any console error or uncaught exception in the page. */
function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
	page.on('pageerror', (error) => errors.push(error.message));
	return errors;
}

const shot = (name: string, projectName: string) => `reports/screenshots/${projectName}-${name}.jpg`;

test('home page: hero, photos and no horizontal scroll', async ({ page }, info) => {
	const errors = watchErrors(page);
	await page.goto('/');

	await expect(page.getByRole('heading', { level: 1 })).toContainText('Almaty’s finest cars');
	await expect(page.getByRole('img', { name: /lined up in a lit showroom/ })).toBeVisible();
	const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
	expect(widths[0]).toBeLessThanOrEqual(widths[1]);

	// The hero intro plays once (about 4 s); photograph the finished scene.
	await page.waitForFunction(() => document.documentElement.classList.contains('hero-intro'));
	await page.waitForTimeout(4300);
	const opacity = await page.locator('.hero form[role=search]').evaluate((form) => getComputedStyle(form.parentElement!).opacity);
	expect(opacity).toBe('1');

	await page.screenshot({ path: shot('home', info.project.name), quality: 80 });
	await expectAccessible(page);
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

	await page.getByRole('radio', { name: 'Sports' }).click();
	await expect(page.getByRole('article')).toHaveCount(3);

	await page.getByRole('searchbox', { name: 'Search' }).fill('zzz');
	await expect(page.getByRole('heading', { name: 'No cars found' })).toBeVisible();
	await page.getByRole('button', { name: 'Clear filters' }).click();
	await expect(page.getByRole('article')).toHaveCount(12);

	await expect(page.getByText('Open a car to book it online. You pay at pickup.')).toBeVisible();
	await page.screenshot({ path: shot('catalog', info.project.name), quality: 80 });
	await expectAccessible(page);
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
	}
	// All car pages share one template, so one scan covers them.
	await expectAccessible(page);
});

test('content pages and the 404 page load', async ({ page }) => {
	for (const [path, heading] of [
		['/about/', /About/],
		['/faq/', 'Questions'],
		['/contact/', 'Contact'],
	] as const) {
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
		await expectAccessible(page);
	}
	const missing = await page.goto('/no-such-page/');
	expect(missing?.status()).toBe(404);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});
