import { expect, type Page } from '@playwright/test';

/** The address the pages are built for (`site` in astro.config.mjs). The test server itself runs on another port. */
export const SITE = process.env.SITE_URL || 'http://localhost:4321';

const meta = (page: Page, name: string) => page.locator(`head meta[name="${name}"], head meta[property="${name}"]`);

/** Checks what preview apps and search engines read from the open page, and that the picture really loads. */
export async function expectPreview(page: Page, picture = '/images/preview.jpg'): Promise<void> {
	const description = await meta(page, 'description').getAttribute('content');
	expect(description?.length).toBeGreaterThan(20);
	await expect(meta(page, 'og:title')).toHaveAttribute('content', await page.title());
	await expect(meta(page, 'og:description')).toHaveAttribute('content', description!);
	await expect(meta(page, 'og:image')).toHaveAttribute('content', SITE + picture);

	// One address per page: filters in the link (/cars/?category=SUV) don't count as another page.
	const address = SITE + new URL(page.url()).pathname;
	await expect(meta(page, 'og:url')).toHaveAttribute('content', address);
	await expect(page.locator('head link[rel=canonical]')).toHaveAttribute('href', address);
	await expect(meta(page, 'robots')).toHaveCount(0);

	// A JPG of the stated size, light enough for every app (some skip heavy pictures).
	const file = await page.request.get(picture);
	expect(file.headers()['content-type']).toBe('image/jpeg');
	expect((await file.body()).length).toBeLessThan(300_000);
	const size = await page.evaluate(async (src) => {
		const image = new Image();
		image.src = src;
		await image.decode();
		return { width: String(image.naturalWidth), height: String(image.naturalHeight) };
	}, picture);
	await expect(meta(page, 'og:image:width')).toHaveAttribute('content', size.width);
	await expect(meta(page, 'og:image:height')).toHaveAttribute('content', size.height);
}

/** Checks that the open page asks search engines to leave it out. */
export async function expectNotInSearch(page: Page): Promise<void> {
	await expect(meta(page, 'robots')).toHaveAttribute('content', 'noindex');
	await expect(page.locator('head link[rel=canonical]')).toHaveCount(0);
}
