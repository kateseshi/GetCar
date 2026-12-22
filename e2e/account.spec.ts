import { expect, test, type Page } from '@playwright/test';

import { expectAccessible } from './a11y';

/**
 * Sign-up → booking → notification → cancel → sign-out → sign-in.
 * Uses throwaway test accounts (example.test addresses, generated per run)
 * against the throwaway database set in playwright.config.ts.
 */
export const TEST_PASSWORD = 'getcar-e2e-test-pass';
const testEmail = (tag: string) => `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;

/**
 * Fails the test on any console error or uncaught exception in the page.
 * A form with invalid input is answered with 400/401/403, which the browser logs;
 * those are expected here.
 */
function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	const expected = /Failed to load resource: the server responded with a status of 40[0-3]/;
	page.on('console', (message) => message.type() === 'error' && !expected.test(message.text()) && errors.push(message.text()));
	page.on('pageerror', (error) => errors.push(error.message));
	return errors;
}

/** Waits until every React island on the page has loaded (Astro removes the ssr attribute). */
export const hydrated = (page: Page) => page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0);

/** A separate block of days per browser project (each block is 10+ days apart). */
const dayOffset = (project: string) => 10 + 40 * Math.max(0, ['chromium', 'firefox', 'webkit', 'mobile-webkit'].indexOf(project));

const isoDay = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test('a visitor signs up, books a car, gets notified, cancels and signs back in', async ({ page }, info) => {
	const errors = watchErrors(page);
	const email = testEmail(info.project.name);
	// Each browser books its own dates so parallel runs don't clash.
	const offset = dayOffset(info.project.name);

	// Booking while signed out leads to sign-in, then sign-up, and back to the car.
	await page.goto('/cars/ferrari-roma/');
	await page.getByRole('link', { name: 'Book this car' }).click();
	await expect(page).toHaveURL(/\/login\/\?next=%2Fbook%2Fferrari-roma%2F/);
	await expectAccessible(page);
	await page.getByRole('link', { name: 'Create an account' }).click();

	// Invalid input shows errors and keeps what was typed.
	await page.getByLabel('Full name').fill('E2E Driver');
	await page.getByLabel('Email').fill('not-an-email');
	await page.getByLabel('Password').fill('short');
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page.getByText('Enter a valid email address.')).toBeVisible();
	await expect(page.getByLabel('Full name')).toHaveValue('E2E Driver');
	await expectAccessible(page);

	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill(TEST_PASSWORD);
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).toHaveURL(/\/book\/ferrari-roma\/$/);
	await expect(page.getByRole('heading', { name: 'Book the Ferrari Roma' })).toBeVisible();
	await hydrated(page);

	// 7 days uses the week rate.
	await page.getByLabel('Pickup date').fill(isoDay(offset));
	await page.getByLabel('Return date').fill(isoDay(offset + 7));
	await expect(page.getByText('7+ days: 10% off')).toBeVisible();
	await expectAccessible(page);
	await page.getByRole('button', { name: 'Confirm booking' }).click();

	await expect(page).toHaveURL(/\/account\/\?booked=\d+/);
	await expect(page.getByText('Your booking is confirmed.')).toBeVisible();
	const booking = page.getByRole('listitem').filter({ hasText: 'Ferrari Roma' });
	await expect(booking).toContainText('7 days');
	await expect(booking).toContainText('Confirmed');

	// The bell shows the unread notifications (welcome + booking).
	const bell = page.getByRole('link', { name: 'Notifications, 2 unread' });
	await expect(bell).toBeVisible();
	await bell.click();
	await expect(page.getByText('Booking confirmed: Ferrari Roma')).toBeVisible();
	await expect(page.getByText('Welcome to GetCar')).toBeVisible();
	await expectAccessible(page);
	await page.screenshot({ path: `reports/screenshots/${info.project.name}-notifications.jpg`, quality: 80 });
	await page.reload();
	await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();

	// Cancelling takes two steps. Opening the question and keeping the booking changes nothing.
	await page.goto('/account/');
	const askToCancel = page.locator('summary').filter({ hasText: 'the Ferrari Roma booking' });
	const confirmCancel = page.getByRole('button', { name: 'Yes, cancel booking' });
	await expect(confirmCancel).toBeHidden();
	await askToCancel.click();
	await expect(confirmCancel).toBeVisible();
	await expect(page.getByText(/^Cancel the Ferrari Roma from .+ to .+\? This can’t be undone\.$/)).toBeVisible();
	await expectAccessible(page);
	const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
	expect(widths[0]).toBeLessThanOrEqual(widths[1]);
	await askToCancel.click();
	await expect(confirmCancel).toBeHidden();
	await page.reload();
	await expect(page.getByRole('listitem').filter({ hasText: 'Ferrari Roma' })).toContainText('Confirmed');

	await askToCancel.click();
	await confirmCancel.click();
	await expect(page.getByText('The booking is cancelled.')).toBeVisible();
	await expect(page.getByRole('listitem').filter({ hasText: 'Ferrari Roma' })).toContainText('Cancelled');
	await page.screenshot({ path: `reports/screenshots/${info.project.name}-account.jpg`, quality: 80, fullPage: true });

	// Sign out, then account pages need sign-in again.
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL(/\/$/);
	await page.goto('/account/');
	await expect(page).toHaveURL(/\/login\//);

	// Wrong password, then the right one.
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill('wrong-password');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByText('The email or password is wrong.')).toBeVisible();
	await page.getByLabel('Password').fill(TEST_PASSWORD);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/account\/$/);
	await expect(page.getByRole('heading', { name: 'Hello, E2E' })).toBeVisible();

	expect(errors).toEqual([]);
});

test('a car cannot be booked twice for the same days', async ({ browser }, info) => {
	const offset = dayOffset(info.project.name) + 20;
	const bookAs = async (tag: string) => {
		const context = await browser.newContext();
		const page = await context.newPage();
		await page.goto('/signup/?next=%2Fbook%2Fbmw-i7%2F');
		await page.getByLabel('Full name').fill(`Driver ${tag}`);
		await page.getByLabel('Email').fill(testEmail(`${info.project.name}-${tag}`));
		await page.getByLabel('Password').fill(TEST_PASSWORD);
		await page.getByRole('button', { name: 'Create account' }).click();
		await expect(page).toHaveURL(/\/book\/bmw-i7\/$/);
		await hydrated(page);
		await page.getByLabel('Pickup date').fill(isoDay(offset));
		await page.getByLabel('Return date').fill(isoDay(offset + 2));
		return { context, page };
	};

	const first = await bookAs('a');
	const second = await bookAs('b');
	await first.page.getByRole('button', { name: 'Confirm booking' }).click();
	await expect(first.page).toHaveURL(/\/account\/\?booked=/);

	// The second visitor's page was loaded before the first booking: the server still refuses.
	await second.page.getByRole('button', { name: 'Confirm booking' }).click();
	await expect(second.page.getByRole('alert')).toContainText('already booked');

	await first.context.close();
	await second.context.close();
});
